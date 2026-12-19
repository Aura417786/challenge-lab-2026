"""Read only the 24 development speakers not used in checkpoint selection."""

import argparse
import itertools
import json
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from challenge import HERE, alter, assign, noisy, validation
from reeldata import OUT, document
from speech_assets import hashsum
from spot_variants import swapped

LOCK = [
    "spot.mjs",
    "compare.mjs",
    "reader.mjs",
    "review.mjs",
    "phonetics.mjs",
    "dot.mjs",
    "spot_cases.mjs",
    "spot_variants.py",
    "spot_data.py",
]


def collect(rows, weights):
    partner = assign(rows)
    meta = []
    audio = []
    wet = []
    for row, j in zip(rows, partner, strict=True):
        other = rows[j].text
        example, _ = alter(row.text, other)
        variants = [(-1, row.text), (len(row.text.split()) // 2, example)]
        for version in range(8):
            variants.append(swapped(row.text, other, row.key, version))
        meta.append(dict(n=len(row.audio), variants=variants))
        audio.append(row.audio)
        wet.append(noisy(row.audio, row.key))
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        document(tmp / "meta.json", meta)
        np.concatenate(audio + wet).astype("<f4").tofile(tmp / "pcm.f32")
        response = subprocess.run(
            ["node", str(HERE / "spot_cases.mjs"), str(tmp), str(weights)],
            capture_output=True,
            check=True,
            timeout=150,
        )
        return json.loads(response.stdout)


def signature(weights):
    return dict(
        engine={k: hashsum(HERE / k) for k in LOCK},
        model=hashsum(weights),
        source="dev-clean only",
    )


def run(home, weights, target):
    target.mkdir(parents=True, exist_ok=True)
    meta = signature(weights)
    converted = []
    then = time.monotonic()
    for group, (_, items) in enumerate(
        itertools.groupby(validation(home), key=lambda r: r.reader)
    ):
        rows = list(items)
        assert len(rows) == 16 and all(r.usage == "measure" for r in rows)
        out = target / ("block" + str(group) + ".npz")
        if out.exists():
            raise FileExistsError(out)
        raw = collect(rows, weights)
        if group == 0:
            meta["names"] = raw["names"]
        if raw["names"] != meta["names"]:
            raise ValueError("Feature schema")
        x = []
        example = []
        start = [0]
        for row in raw["data"]:
            x.extend(row["values"])
            example.append([row["i"], row["noise"], row["sample"], row["gold"]])
            start.append(len(x))
        X = np.asarray(x, dtype="<f4")
        if not np.isfinite(X).all() or X.shape != (len(x), len(meta["names"])):
            raise ValueError("Nonfinite")
        assert len(example) == 320
        np.savez_compressed(
            out,
            features=X,
            examples=np.asarray(example, np.int32),
            begin=np.asarray(start, np.int32),
        )
        converted.append(hashsum(out))
        print(group + 1, len(X), round(time.monotonic() - then, 1), flush=True)
    if len(converted) != 24:
        raise ValueError("24 readers required")
    meta["blocks"] = converted
    document(target / "series.json", meta)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--home", type=Path, default=OUT)
    cli.add_argument("--weights", type=Path, required=True)
    cli.add_argument("--target", type=Path, required=True)
    options = cli.parse_args()
    with threadpool_limits(1):
        run(options.home, options.weights, options.target)
