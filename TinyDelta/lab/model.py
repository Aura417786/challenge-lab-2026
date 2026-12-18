"""Train locally, then export portable decision trees. No text, IDs or file metadata in X."""

import os

for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(k, "2")
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from sklearn import __version__ as sklearn_version
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score

root = Path(__file__).resolve().parents[1]
fields = [
    "residual",
    "correlation",
    "affinity",
    "texture",
    "textureRatio",
    "contrast",
    "densityRatio",
    "sharpRatio",
    "sharpness",
    "boundary",
    "shift",
    "distortion",
    "areaLost",
    "lostInk",
    "strictPeak",
    "strictTotal",
    "strictFocus",
    "colorPeak",
    "colorTotal",
    "colorFocus",
    "count",
    "tail",
    "strong",
    "gap",
    "greatest",
    "peak",
    "total",
    "active",
    "focus",
    "edgeRatio",
    "peakInk",
    "cluster",
    "runner",
    "seventh",
    "localDominance",
    "decisive",
]
oldfields = fields.copy()
mass_fields = [
    k + str(r)
    for r in (4, 8)
    for k in (
        "mass",
        "massRaw",
        "massShare",
        "massPeak",
        "massEvents",
        "massRms",
        "massAbs",
        "massExcess",
    )
]


def read(tag, sample=0, prefix="v2-"):
    path = root / "scratch" / (prefix + tag + ".jsonl")
    out = [
        json.loads(line)
        for line in path.read_text("utf8").splitlines()
        if line.endswith("}")
    ]
    if sample:
        assert len(out) >= sample * 2
        out = out[: sample * 2]
    return out


def data(rows):
    a = np.asarray([[r["features"][f] for f in fields] for r in rows], np.float64)
    b = np.asarray([int(r["different"]) for r in rows])
    assert np.isfinite(a).all()
    return a, b


def dimension(matrix, name):
    return matrix[:, fields.index(name)]


def pack(fit):
    trees = []
    for (tree,) in fit._predictors:
        rows = []
        for n in tree.nodes:
            if n["is_leaf"]:
                rows.append([float(n["value"])])
            else:
                rows.append(
                    [
                        int(n["feature_idx"]),
                        float(n["num_threshold"]),
                        int(n["left"]),
                        int(n["right"]),
                    ]
                )
        trees.append(rows)
    return {
        "backend": "sklearn " + sklearn_version,
        "fields": fields,
        "offset": float(fit._baseline_prediction[0, 0]),
        "trees": trees,
    }


def estimate(model, x):
    out = np.zeros(len(x), dtype=float) + model["offset"]
    for tree in model["trees"]:
        for i, row in enumerate(x):
            node = tree[0]
            while len(node) > 1:
                j, t, lo, hi = node
                node = tree[lo if row[j] <= t else hi]
            out[i] += node[0]
    return 1 / (1 + np.exp(-out))


def gate(x):
    return (
        (dimension(x, "texture") >= 0.003)
        & (dimension(x, "contrast") >= 38)
        & (dimension(x, "correlation") >= 0.76)
        & (dimension(x, "lostInk") < 0.009)
        & (dimension(x, "areaLost") <= 0.057)
        & (dimension(x, "sharpRatio") > 0.19)
        & (dimension(x, "distortion") < 25)
        & (dimension(x, "shift") < 33)
    )


def cuts(risk, x, y):
    good = gate(x)
    limits = []
    for limit in [0, 1, 2, 4, 8, 16]:
        bad = np.sort(risk[(y == 1) & good])
        v = min(0.17, float(bad[limit]) * 0.96) if limit < len(bad) else 0.17
        selected = (risk <= v) & good
        limits.append(
            {
                "allowed": limit,
                "thr": round(v, 9),
                "correct": int(np.sum(selected & (y == 0))),
                "unsafe": int(np.sum(selected & (y == 1))),
            }
        )
    return limits


def metrics(rows, x, y, p, lim):
    eligible = gate(x)
    changes = y.astype(bool)
    repeats = ~changes
    selected = (p <= lim) & eligible
    held = (p >= 0.68) & (dimension(x, "correlation") > 0.53)
    base = np.array([r["baseRepeat"] for r in rows])
    loc = np.asarray([r.get("distance", 1e9) <= 30 for r in rows])
    count = lambda mask: int(np.sum(mask))
    return {
        "n": len(y),
        "edits": sum(map(int, y)),
        "baselineCorrect": count(base != changes),
        "baselineFalseRepeat": count(base & changes),
        "auc": round(roc_auc_score(y, p), 5),
        "binaryCorrect": count((p >= 0.5) == changes),
        "binaryFalseRepeat": count((p < 0.5) & changes),
        "advice": {
            "repeatCorrect": count(selected & repeats),
            "repeatWrong": count(selected & changes),
            "keepChanged": count(held & changes),
            "keepRepeat": count(held & repeats),
            "review": count(~selected & ~held),
        },
        "gated": count(eligible),
        "deltaLocalized": count(loc & changes),
    }


def write_json(file, output):
    raw = (json.dumps(output, separators=(",", ":"), allow_nan=False) + "\n").encode()
    file.parent.mkdir(exist_ok=True, parents=True)
    file.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


def train(args):
    fields[:] = oldfields + mass_fields if args.prefix == "v3-" else oldfields.copy()
    train = read("train", args.sample, args.prefix)
    if args.sample:
        count = len(train) * 4 // 10 * 2
        train, val = train[:count], train[count:]
    else:
        val = read("validation", 0, args.prefix)
        assert len(train) == 3960 and len(val) == 900
    assert not {r["seed"] for r in train} & {r["seed"] for r in val}
    A, Y = data(train)
    B, Z = data(val)
    h = HistGradientBoostingClassifier(
        learning_rate=0.075,
        max_iter=125,
        max_leaf_nodes=11,
        min_samples_leaf=19,
        l2_regularization=1.25,
        early_stopping=False,
        random_state=732,
    )
    h.fit(A, Y)
    model = pack(h)
    p = h.predict_proba(B)[:, 1]
    assert np.max(np.abs(estimate(model, B) - p)) < 1e-9
    curve = cuts(p, B, Z)
    target = curve[0]["thr"]
    model.update(threshold=target, train=len(train), development=len(val))
    stats = metrics(val, B, Z, p, target)
    print("Model", sklearn_version, len(A), len(B), stats)
    print("Zero-miss validation threshold", curve[0], "next point", curve[1])
    for kind in sorted({r["kind"] for r in val}):
        which = np.array([r["kind"] == kind for r in val]) & (Z == 1)
        print(
            kind,
            int(sum(which)),
            int(sum(which & (p < 0.5))),
            int(sum(which & gate(B) & (p <= target))),
        )
    if args.sample:
        return
    if args.prefix != "v3-":
        print("Development ablation only. No files written.")
        return
    sha = write_json(root / "src/model.json", model)
    write_json(
        root / "evidence/validation.json",
        {"modelSha": sha, "threshold": target, "curve": curve, "validation": stats},
    )
    print("Export", sha)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", type=int, default=0)
    parser.add_argument("--prefix", choices=("", "v2-", "v3-"), default="v3-")
    train(parser.parse_args())
