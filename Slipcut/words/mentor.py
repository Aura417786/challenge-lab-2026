"""Compute local, training-only Wav2Vec2 letter targets; never bundle a teacher."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from alphabet import ALPHABET, STAGES, decode, standard
from reeldata import OUT, document, load_block
from speech_assets import LOCK, ROOT, get, hashsum


def check_teacher(vocab):
    if (
        vocab.get("<pad>") != 0
        or len(vocab) != 32
        or [vocab.get(k) for k in ALPHABET[1:]] != STAGES[1:]
    ):
        raise ValueError("different teacher vocabulary")


def windows(lengths, budget=4400, count=12):
    n = np.asarray(lengths)
    if n.ndim != 1 or not len(n) or n.min() < 1 or n.max() > budget or count < 1:
        raise ValueError("teacher budget")
    groups = []
    now = []
    for i in n.argsort(kind="stable"):
        if now and (
            (len(now) + 1) * n[i] > budget
            or len(now) == count
            or n[i] > 1.05 * n[now[0]]
        ):
            groups.append(now)
            now = []
        now.append(int(i))
    return groups + [now]


def compare(expected, actual):
    # Levenshtein on a supplied sequence of letters or words.
    if len(actual) > len(expected):
        expected, actual = actual, expected
    prev = list(range(len(actual) + 1))
    for i, a in enumerate(expected, 1):
        cur = [i]
        for j, b in enumerate(actual, 1):
            cur.append(min(prev[j - 1] + (a != b), prev[j] + 1, cur[-1] + 1))
        prev = cur
    return prev[-1]


def clamp_logits(x):
    if x.ndim != 2 or x.shape[1] != 32 or not len(x) or not np.isfinite(x).all():
        raise ValueError("teacher output")
    y = x[:, STAGES].astype(np.float32)
    y -= y.max(1, keepdims=True)
    return y.clip(-48.0, 0.0).astype("f2")


def validate_output(values, n):
    if (
        values.shape != (n, len(ALPHABET))
        or not np.isfinite(values).all()
        or values.dtype != np.float16
        or values.max(1).any()
    ):
        raise ValueError("unexpected distillation array")


def model(folder, device):
    import torch
    from transformers import Wav2Vec2ForCTC

    get(folder, "teacher", False)
    src = folder / "echo" / "teacher"
    check_teacher(json.loads((src / "vocab.json").read_bytes()))
    pre = json.loads((src / "preprocessor_config.json").read_bytes())
    if pre["sampling_rate"] != 16000 or not pre["do_normalize"]:
        raise ValueError("unexpected normalization")
    torch.set_num_threads(3)
    net, report = Wav2Vec2ForCTC.from_pretrained(
        str(src),
        local_files_only=True,
        use_safetensors=True,
        output_loading_info=True,
        # This checkpoint omits the training-only masked span vector. Do not
        # instantiate it. Retain the strict missing-parameter check.
        apply_spec_augment=False,
        mask_time_prob=0.0,
        mask_feature_prob=0.0,
    )
    if (
        report.get("missing_keys")
        or report.get("unexpected_keys")
        or report.get("mismatched_keys")
        or report.get("error_msgs")
    ):
        raise ValueError(str(report)[:600])
    return net.eval().to(device)


def teach(net, items, device, budget):
    import torch

    height = [len(x.x) for x in items]
    ret = [None] * len(items)
    with torch.inference_mode():
        for group in windows(height, budget):
            raw = [standard(items[i].audio) for i in group]
            samples = np.zeros((len(group), max(map(len, raw))), dtype=np.float32)
            for j, v in enumerate(raw):
                samples[j, : len(v)] = v
            tensor = torch.from_numpy(samples).to(device)
            with torch.autocast(
                device_type=device, dtype=torch.float16, enabled=(device == "cuda")
            ):
                values = net(tensor).logits
            if values.shape[1] != max(height[i] for i in group):
                raise ValueError("frame clock changed")
            raw_scores = values.float().cpu().numpy()
            for j, i in enumerate(group):
                ret[i] = clamp_logits(raw_scores[j, : height[i]])
    return ret


def grade(items, targets):
    totals = np.zeros(4, np.int64)
    for item, t in zip(items, targets, strict=True):
        ref = item.text
        got = decode(t.argmax(1))
        totals += [
            compare(ref, got),
            len(ref),
            compare(ref.split(), got.split()),
            len(ref.split()),
        ]
    return totals


def replay(net, stage, home, device, budget):
    import torch

    base = home / stage
    info = base / "manifest.json"
    data = json.loads(info.read_bytes())
    if set(data["readers"].values()) != {"training"}:
        raise ValueError("only training recordings")
    target = home / "targets" / stage
    target.mkdir(parents=True, exist_ok=True)
    identity = dict(
        input=hashsum(info),
        code=hashsum(Path(__file__)),
        model=LOCK["teacher"]["files"]["model.safetensors"]["sha256"],
        device=device,
        torch=str(torch.__version__),
        budget=budget,
    )
    p = target / "manifest.json"
    doc = dict(settings=identity, blocks={})
    if p.exists():
        doc = json.loads(p.read_bytes())
        if doc["settings"] != identity:
            raise ValueError("training protocol changed")
    start = time.perf_counter()
    total = 0
    for k, (filename, sig) in enumerate(sorted(data["pieces"].items())):
        out = target / Path(filename).with_suffix(".npy")
        if filename in doc["blocks"]:
            if hashsum(out) != doc["blocks"][filename]["output"]:
                raise ValueError("modified target")
            continue
        if hashsum(base / filename) != sig:
            raise ValueError("features changed")
        batch = load_block(base / filename)
        if any(i.usage != "training" for i in batch):
            raise ValueError("labeled training only")
        result = teach(net, batch, device, budget)
        stats = grade(batch, result)
        all_rows = np.concatenate(result, axis=0)
        validate_output(all_rows, sum(len(o.x) for o in batch))
        temp = out.with_suffix(".writing")
        with temp.open("wb") as f:
            np.save(f, all_rows, allow_pickle=False)
        temp.replace(out)
        total += len(all_rows)
        doc["blocks"][filename] = dict(
            output=hashsum(out), frames=len(all_rows), errors=stats.tolist()
        )
        document(p, doc)
        if k == 0 or (k + 1) % 4 == 0:
            print(
                stage,
                k + 1,
                total,
                round(time.perf_counter() - start, 1),
                round(stats[0] / stats[1], 4),
                flush=True,
            )
    counts = np.sum([r["errors"] for r in doc["blocks"].values()], axis=0)
    doc.update(
        cer=float(counts[0] / counts[1]),
        wer=float(counts[2] / counts[3]),
        count=data["size"],
        recorded_seconds=data["seconds"],
    )
    if device == "cuda":
        doc["peak_mib"] = round(torch.cuda.max_memory_allocated() / 2**20, 2)
    document(p, doc)
    print(
        "teacher",
        stage,
        doc["count"],
        round(doc["cer"], 4),
        round(doc["wer"], 4),
        doc.get("peak_mib"),
        flush=True,
    )


def run(a):
    import torch

    torch.manual_seed(706)
    net = model(a.root, a.device)
    if a.pilot:
        items = load_block(a.out / "validation" / "block-000.npz")[: a.pilot]
        start = time.perf_counter()
        targets = teach(net, items, a.device, a.budget)
        stats = grade(items, targets)
        print(
            "dev check",
            len(items),
            stats.tolist(),
            "CER",
            round(stats[0] / stats[1], 4),
            "elapsed",
            round(time.perf_counter() - start, 1),
        )
        return
    for key in a.parts or [Path(k).stem for k in LOCK["readers"]["files"]]:
        replay(net, key, a.out, a.device, a.budget)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    p.add_argument("--budget", type=int, default=4200)
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--pilot", type=int, default=0)
    p.add_argument(
        "--parts", nargs="+", choices=[Path(k).stem for k in LOCK["readers"]["files"]]
    )
    with threadpool_limits(2):
        run(p.parse_args())
