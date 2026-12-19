"""Build paired comparisons without exporting source recordings or text."""

from __future__ import annotations

import argparse
import itertools
import json
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from reeldata import OUT, ROOT, document, draw, load_block, read_clean
from speech_assets import LOCK, hashsum
from spot_variants import swapped

HERE = Path(__file__).resolve().parent
TEST_COUNT = 12


def check_sources(train, dev, test):
    if not all((train, dev, test)) or train & dev or train & test or dev & test:
        raise ValueError("Reader overlap or empty partition")


def assign(rows, one=False):
    if len(rows) < 2 or len(rows) % 2 or len({x.reader for x in rows}) != 1:
        raise ValueError("Expected an even-sized, single-reader block")
    # Adjacent pairs minimize the sum of absolute differences on this line.
    order = sorted(
        range(len(rows)),
        key=lambda i: (sum(c.isalpha() for c in rows[i].text), draw(rows[i].key)),
    )
    links = list(range(len(order)))
    for k in range(0, len(order), 2):
        i, j = order[k : k + 2]
        if one and k != 2 * (len(order) // 4):
            continue
        if rows[i].text == rows[j].text:
            raise ValueError("Duplicate text is not an intervention")
        links[i], links[j] = j, i
    return links


def alter(left, right):
    a, b = left.split(), right.split()
    center = len(a) // 2
    target = a[center]
    options = [x for x in b if x != target]
    if not options:
        raise ValueError("No substitution")
    new = min(options, key=lambda x: abs(len(x) - len(target)))
    middle = a[:center] + [new] + a[center + 1 :]
    end = a[:center] + b[len(b) // 2 :]
    if end == a:
        end = a[:center] + b
    return " ".join(middle), " ".join(end)


def noisy(audio, key):
    rng = np.random.default_rng(int(draw("hiss/" + key)[:16], 16))
    noise = rng.standard_normal(len(audio))
    power = (np.var(audio, dtype=float) / np.mean(noise * noise) / 10**1.2) ** 0.5
    return np.clip(audio + noise * power, -1, 1).astype("f4")


def split_fragment(s):
    words = s.text.split()
    n = len(words)
    lo = max(1, n // 4)
    hi = min(n - 1, n - lo)
    j = lo + int(draw("fragment/" + s.key)[:8], 16) % (hi - lo + 1)
    return words[:j], words[j:]


def arrange(rows):
    link = assign(rows)
    single = assign(rows, one=True)
    meta = []
    clean = []
    dirty = []
    for i, (s, j) in enumerate(zip(rows, link, strict=True)):
        replacement, splice = alter(s.text, rows[j].text)
        index, uniform = swapped(s.text, rows[j].text, s.key)
        clean.append(s.audio)
        dirty.append(noisy(s.audio, s.key))
        meta.append(
            dict(
                text=s.text,
                n=len(s.audio),
                swap=j,
                mixed=single[i],
                word=replacement,
                uniform=uniform,
                index=index,
                splice=splice,
                fragment=" ".join(split_fragment(s)[0] + split_fragment(rows[j])[1]),
            )
        )
    return meta, np.stack([np.concatenate(clean), np.concatenate(dirty)])


def support(home):
    speakers = set()
    evidence = {}
    for name, spec in LOCK["readers"]["files"].items():
        p = home / Path(name).stem / "manifest.json"
        manifest = json.loads(p.read_bytes())
        if manifest["version"]["inputs"] != {name: spec["sha256"]} or set(
            manifest["readers"].values()
        ) != {"training"}:
            raise ValueError("Unexpected training provenance")
        speakers.update(manifest["readers"])
        evidence[p.parent.name] = dict(
            recordings=manifest["size"],
            seconds=manifest["seconds"],
            readers=sorted(manifest["readers"]),
        )
    dev = json.loads((home / "validation" / "manifest.json").read_bytes())
    if set(dev["readers"].values()) != {"tune", "measure"}:
        raise ValueError("Invalid validation set")
    return speakers, set(dev["readers"]), evidence


def validation(home):
    folder = home / "validation"
    manifest = json.loads((folder / "manifest.json").read_bytes())
    for file, digest in sorted(manifest["pieces"].items()):
        p = folder / file
        if hashsum(p) != digest:
            raise ValueError("Altered development file")
        for row in load_block(p):
            if row.usage == "measure":
                yield row


def trial(rows, weights, policy):
    meta, pcm = arrange(rows)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)
        document(path / "lines.json", meta)
        pcm.astype("<f4", copy=False).tofile(path / "pcm.raw")
        cmd = ["node", str(HERE / "reels.mjs"), str(path), str(weights)]
        if policy:
            cmd.append(str(policy))
        result = subprocess.run(cmd, check=True, stdout=subprocess.PIPE, timeout=180)
        return json.loads(result.stdout)


def run(home, root, weights, destination, policy=None, *, test=False, limit=None):
    if destination.exists():
        raise FileExistsError(destination)
    if test:
        if not policy or limit is not None:
            raise ValueError("Frozen experiment required")
        from seal import verify

        verify(weights, policy)
    training, dev, provenance = support(home)
    data = (
        read_clean(root, "test-clean", TEST_COUNT, test=True)
        if test
        else validation(home)
    )
    started = time.monotonic()
    used = set()
    scores = []
    for speaker, group in itertools.groupby(data, key=lambda r: r.reader):
        if speaker in used:
            raise ValueError("Repeated block")
        used.add(speaker)
        if test:
            check_sources(training, dev, used)
        elif speaker not in dev or training & dev:
            raise ValueError("Overlapping or unexpected reader")
        batch = list(group)
        if len(batch) != (TEST_COUNT if test else 16):
            raise ValueError("Missing recordings")
        response = trial(batch, weights, policy)
        scores.append(response)
        print(len(scores), len(batch), round(time.monotonic() - started, 1), flush=True)
        if limit and len(scores) >= limit:
            break
    if not scores:
        raise ValueError("No observations")
    result = dict(
        split="test-clean" if test else "measure",
        count=len(scores),
        model=hashsum(weights),
        rule=hashsum(policy) if policy else None,
        engine={
            f: hashsum(HERE / f)
            for f in [
                "challenge.py",
                "reels.mjs",
                "review.mjs",
                "reader.mjs",
                "phonetics.mjs",
                "compare.mjs",
                "dot.mjs",
                "spot.mjs",
                "spot_variants.py",
                "evidence.mjs",
            ]
        },
        provenance=provenance,
        dev=sorted(dev),
        train=sorted(training),
        used=sorted(used),
        results=scores,
    )
    destination.parent.mkdir(parents=True, exist_ok=True)
    document(destination, result)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--weights", required=True, type=Path)
    p.add_argument("--policy", type=Path)
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--root", type=Path, default=ROOT)
    p.add_argument("--home", type=Path, default=OUT)
    p.add_argument("--limit", type=int)
    p.add_argument("--frozen-test", action="store_true")
    a = p.parse_args()
    with threadpool_limits(1):
        run(
            a.home,
            a.root,
            a.weights,
            a.out,
            a.policy,
            test=a.frozen_test,
            limit=a.limit,
        )
