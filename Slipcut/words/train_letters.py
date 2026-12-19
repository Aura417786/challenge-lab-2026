"""Train a fully local CTC listener on public speech and frozen teacher targets.

The optimizer sees only clean training shards. Character error rate on entire
development speakers determines checkpoint selection. Independent test speech
and studio recordings are deliberately not loaded here.
"""

from __future__ import annotations

import argparse
import json
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np
import torch
from threadpoolctl import threadpool_limits

from alphabet import decode, frames, symbols
from mentor import compare, validate_output
from reeldata import OUT, document, load_block, pack_groups
from speech_assets import LOCK, hashsum
from student import (
    D,
    LetterNet,
    Settings,
    V,
    build_pack,
    decode_pack,
    objective,
    save_model,
    targets,
)

TRAIN = list(Path(k).stem for k in LOCK["readers"]["files"])


def batches(lengths, budget, seed):
    lens = np.array(lengths, dtype=int)
    rng = np.random.default_rng(seed)
    order = np.argsort(lens * (1.0 + rng.uniform(-0.069, 0.069, len(lens))))
    groups = []
    cur = []
    top = 0
    for q in order:
        n = int(lens[q])
        if n > budget or n <= 0:
            raise ValueError("length")
        if cur and (max(n, top) * (len(cur) + 1) > budget or len(cur) >= 64):
            groups.append(cur)
            cur = []
            top = 0
        cur.append(int(q))
        top = max(top, n)
    if cur:
        groups.append(cur)
    rng.shuffle(groups)
    return groups


class Stack:
    def __init__(self, n, device, teacher=True):
        self.corpus = torch.empty(
            (n, D + (V if teacher else 0)), device=device, dtype=torch.float16
        )
        self.offsets = []
        self.references = []
        self.used = 0
        self.dim = []
        self.speakers = set()
        self.keys = set()
        self.has_teacher = teacher

    def push(self, terms, features, teacher, readers, ids):
        if self.has_teacher != (teacher is not None):
            raise ValueError("wrong targets")
        sizes = [len(v) for v in features]
        n = sum(sizes)
        if len(set(ids)) != len(ids) or self.keys.intersection(ids):
            raise ValueError("duplicate audio")
        self.keys.update(ids)
        if self.used + n > len(self.corpus):
            raise ValueError("capacity")
        if not all(len(symbols(t)) < k for k, t in zip(sizes, terms, strict=True)):
            raise ValueError("impossible CTC alignment")
        x = np.concatenate(features, axis=0)
        if x.shape != (n, D) or x.dtype != np.float16 or not np.isfinite(x).all():
            raise ValueError("invalid features")
        if self.has_teacher:
            validate_output(teacher, n)
            x = np.concatenate([x, teacher], axis=1)
        self.corpus[self.used : self.used + n].copy_(torch.from_numpy(x))
        self.offsets.extend((np.cumsum([self.used, *sizes[:-1]])).tolist())
        self.dim.extend(sizes)
        self.references.extend(terms)
        self.speakers.update(readers)
        self.used += n

    def fetch(self, ids):
        n = torch.tensor([self.dim[i] for i in ids], dtype=torch.long)
        v = self.corpus.device
        offsets = torch.tensor(
            [self.offsets[i] for i in ids], dtype=torch.long, device=v
        )
        time = torch.arange(int(n.max()), device=v)
        valid = time[None, :] < n.to(v)[:, None]
        idx = (time[None, :] + offsets[:, None]).masked_fill(~valid, 0)
        batch = self.corpus[idx].float()
        x = batch[:, :, :D] * valid[:, :, None]
        y = batch[:, :, D:] if self.has_teacher else None
        return x, y, n, [self.references[i] for i in ids]


def load_training(root, keys, device, *, quick=None):
    entries = []
    total = 0
    traces = {}
    for tag in keys:
        folder = root / tag
        targets = root / "targets" / tag
        support = folder / "manifest.json"
        learned = targets / "manifest.json"
        m = json.loads(support.read_bytes())
        a = json.loads(learned.read_bytes())
        if (
            set(m["readers"].values()) != {"training"}
            or set(a["blocks"]) != set(m["pieces"])
            or a["settings"]["input"] != hashsum(support)
            or "wer" not in a
            or a["settings"]["model"]
            != LOCK["teacher"]["files"]["model.safetensors"]["sha256"]
        ):
            raise ValueError("incomplete supervision")
        traces[tag] = [hashsum(support), hashsum(learned)]
        for filename, sig in m["pieces"].items():
            block = a["blocks"][filename]
            entries.append(
                (
                    folder / filename,
                    sig,
                    targets / Path(filename).with_suffix(".npy"),
                    block["output"],
                )
            )
            total += block["frames"]
            if quick and len(entries) >= quick:
                break
        if quick and len(entries) >= quick:
            break
    ds = Stack(total, device)
    for src, sig, labels, sha in entries:
        if hashsum(src) != sig or hashsum(labels) != sha:
            raise ValueError("training files changed")
        with np.load(src, allow_pickle=False) as f:
            if set(f["usage"]) != {"training"}:
                raise ValueError("disallowed input")
            text = f["text"].tolist()
            keys = f["key"].tolist()
            x = np.split(f["x"], np.cumsum([frames(n) for n in f["size"][:-1]]))
        ds.push(
            text,
            x,
            np.load(labels, allow_pickle=False),
            [k.split("-")[0] for k in keys],
            keys,
        )
    if ds.used != total:
        raise ValueError("feature count")
    return ds, traces


def development(root, device, *, short=False):
    folder = root / "validation"
    m = json.loads((folder / "manifest.json").read_bytes())
    if set(m["readers"].values()) != {"tune", "measure"}:
        raise ValueError("development speakers missing")
    cases = []
    all_speakers = set()
    for f, s in m["pieces"].items():
        if hashsum(folder / f) != s:
            raise ValueError("different validation")
        for item in load_block(folder / f):
            all_speakers.add(item.reader)
            if item.usage != "tune":
                continue
            if not short or len(cases) < 34:
                cases.append((item.text, item.x, item.key, item.reader))
    ds = Stack(sum(len(v[1]) for v in cases), device, False)
    t, x, keys, readers = zip(*cases, strict=True)
    ds.push(t, x, None, readers, keys)
    return ds, all_speakers


def augment(x, n):
    # Additive feature noise, one short band mask at both half frames and
    # two short temporal dropouts. Keep padded positions identically zero.
    b, t, _ = x.shape
    where = x.device
    live = torch.arange(t, device=where)[None, :] < n.to(where)[:, None]

    def rand(*shape):
        return torch.rand(*shape, device=where)

    gate = (rand(b, 1, 1) > 0.18).float()
    noise = 0.085 * torch.randn_like(x) * gate
    level = rand(b, 1, 1) * 0.3 + 0.85
    drift = torch.randn(b, 1, 64, device=where) * 0.073
    show = x * level + noise + drift.repeat(1, 1, 2)
    pos = torch.arange(64, device=where).reshape(1, 1, -1)
    start = rand(b, 1, 1) * 63
    hit = (pos >= start) & (pos < start + rand(b, 1, 1) * 7) & gate.bool()
    show = show.masked_fill(hit.repeat(1, 1, 2), 0.0)
    axis = torch.arange(t, device=where).reshape(1, 1, -1)
    start = rand(b, 2, 1) * n.to(where).reshape(-1, 1, 1)
    silent = ((axis >= start) & (axis < start + rand(b, 2, 1) * 6)).any(1)
    return show.masked_fill((~live | silent)[:, :, None], 0.0)


def accuracy(raw, y, n):
    lab = y.detach().argmax(2).cpu().numpy()
    errors = letters = bad = words = 0
    for s, seq, length in zip(raw, lab, n, strict=True):
        pred = decode(seq[: int(length)])
        errors += compare(s, pred)
        letters += len(s)
        bad += compare(s.split(), pred.split())
        words += len(s.split())
    return dict(
        chars=letters,
        words=words,
        character_edits=errors,
        word_edits=bad,
        cer=errors / letters,
        wer=bad / words,
    )


def validate(module, ds, budget):
    parts = []
    with torch.inference_mode():
        for ids in pack_groups(ds.dim, budget, 40):
            x, _, n, t = ds.fetch(ids)
            parts.append(accuracy(t, module(x, n), n))
    stats = {
        k: sum(row[k] for row in parts)
        for k in ("chars", "words", "character_edits", "word_edits")
    }
    return dict(
        **stats,
        cer=stats["character_edits"] / stats["chars"],
        wer=stats["word_edits"] / stats["words"],
    )


def choose(candidates):
    if not candidates:
        raise ValueError("no model")
    return min(candidates, key=lambda p: (p["cer"], p["wer"], p["epoch"]))


def train(a):
    base = a.home / "learn" / a.name
    if not a.name.isalnum() or not 1 <= a.epochs <= 48 or not 0 <= a.pause < 1.0:
        raise ValueError("run configuration")
    if base.exists():
        raise FileExistsError("choose a fresh run tag")
    started = time.perf_counter()
    device = a.device
    if device == "cuda":
        torch.cuda.reset_peak_memory_stats()
    source, files = load_training(a.home, a.parts, device, quick=a.quick)
    test, excluded = development(a.home, device, short=bool(a.quick))
    if not source.speakers.isdisjoint(excluded):
        raise ValueError("training reader in development")
    torch.manual_seed(a.seed)
    torch.set_num_threads(2)
    cfg = Settings(a.width, a.depth, a.dropout)
    net = LetterNet(cfg).to(device)
    opt = torch.optim.AdamW(
        net.parameters(),
        lr=a.lr,
        betas=(0.9, 0.975),
        weight_decay=0.015,
        fused=(device == "cuda"),
    )
    schedules = [
        batches(source.dim, a.budget, a.seed + i) for i in range(1, a.epochs + 1)
    ]
    total = sum(map(len, schedules))
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt,
        a.lr,
        total_steps=total,
        pct_start=0.10 if total > 50 else 0.26,
        div_factor=12.0,
        final_div_factor=28.0,
        cycle_momentum=False,
    )
    settings = {k: v for k, v in vars(a).items() if k != "home"}
    meta = dict(
        model=asdict(cfg),
        config=settings,
        steps=total,
        train_frames=source.used,
        train_examples=len(source.dim),
        training_readers=len(source.speakers),
        development_readers=len(test.speakers),
        development_examples=len(test.dim),
        traces=files,
        validation=hashsum(a.home / "validation" / "manifest.json"),
        code={
            k: hashsum(Path(__file__).with_name(k + ".py"))
            for k in ["student", "train_letters", "alphabet", "reeldata", "mentor"]
        },
        params=sum(p.numel() for p in net.parameters()),
        torch=str(torch.__version__),
        epochs=[],
    )
    if device == "cuda":
        meta["accelerator"] = torch.cuda.get_device_name()
    base.mkdir(exist_ok=False, parents=True)

    def note(**kv):
        kv.update(seconds=round(time.perf_counter() - started, 2))
        if device == "cuda":
            kv["gpu_mib"] = round(torch.cuda.max_memory_allocated() / 2**20, 1)
        with (base / "trace.jsonl").open("a", encoding="utf8") as f:
            f.write(json.dumps(kv, allow_nan=False) + "\n")
        if kv.get("step", 0) % 160 == 0 or kv.get("step") == 1 or "cer" in kv:
            print(a.name, kv, flush=True)

    note(params=meta["params"], frames=source.used, steps=total)
    path = base / "learn.json"
    document(path, meta)
    step = 0
    for ep, batches_in_epoch in enumerate(schedules, 1):
        net.train()
        samples = 0
        moving = 0.0
        for indexes in batches_in_epoch:
            begun = time.perf_counter()
            opt.zero_grad(set_to_none=True)
            x, w, lengths, texts = source.fetch(indexes)
            if ep > 1 or step > 20:
                x = augment(x, lengths)
            with torch.autocast(
                device_type=device, dtype=torch.bfloat16, enabled=a.amp
            ):
                z = net(x, lengths)
            loss = objective(
                z, w, lengths, targets(texts), mix=a.mix, temp=a.temperature
            )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(
                net.parameters(), max_norm=3.2, error_if_nonfinite=True
            )
            opt.step()
            sched.step()
            moving += float(loss.detach()) * len(indexes)
            samples += len(indexes)
            step += 1
            if step == 1 or not step % 40:
                note(
                    epoch=ep,
                    step=step,
                    samples=samples,
                    loss=round(moving / samples, 5),
                )
            if a.pause:
                time.sleep(min(0.1, a.pause * (time.perf_counter() - begun)))
        weight = base / f"e{ep}.safetensors"
        sig = save_model(net, weight)
        pack = build_pack(net)
        import hashlib

        # Evaluation uses the same int8 matrices as the client.
        shipped = decode_pack(pack).eval().to(device)
        rec = dict(
            epoch=ep,
            loss=round(moving / samples, 6),
            sig=sig,
            bytes=len(pack),
            pack=hashlib.sha256(pack).hexdigest(),
            **validate(shipped, test, a.budget),
        )
        del shipped
        meta["epochs"].append(rec)
        best = choose(meta["epochs"])
        if best["epoch"] == ep:
            (base / "best.slp").write_bytes(pack)
        meta["selected"] = best["epoch"]
        note(
            epoch=ep,
            loss=rec["loss"],
            cer=round(rec["cer"], 5),
            wer=round(rec["wer"], 5),
            best=best["epoch"],
        )
        document(path, meta)
    if hashsum(base / "best.slp") != choose(meta["epochs"])["pack"]:
        raise ValueError("wrong exported checkpoint")
    print(
        "ready",
        a.name,
        meta["selected"],
        round(time.perf_counter() - started, 2),
        flush=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--home", type=Path, default=OUT)
    p.add_argument("--parts", nargs="+", choices=TRAIN, default=TRAIN)
    p.add_argument("--name", required=True)
    p.add_argument("--seed", type=int, default=92862)
    p.add_argument("--budget", type=int, default=16640)
    p.add_argument("--width", type=int, default=160)
    p.add_argument("--depth", type=int, default=3)
    p.add_argument("--dropout", type=float, default=0.19)
    p.add_argument("--epochs", type=int, default=18)
    p.add_argument("--mix", type=float, default=0.34)
    p.add_argument("--temperature", type=float, default=1.72)
    p.add_argument("--lr", type=float, default=0.0028)
    p.add_argument("--pause", type=float, default=0.08)
    p.add_argument("--amp", action="store_true")
    p.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    p.add_argument(
        "--quick",
        type=int,
        help="limit training to this many blocks and validate on 34 development clips",
    )
    with threadpool_limits(2):
        train(p.parse_args())
