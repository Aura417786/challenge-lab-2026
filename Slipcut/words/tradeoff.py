"""Learn a review threshold on development readers and score sealed decisions.

Only numeric diagnostics leave the replay worker. The statistical unit is a
reader, with fixed recordings per reader. Unassessed lines stay in the
denominator of every line-level rate.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from reeldata import document
from speech_assets import hashsum

COLS = [
    "original",
    "noise",
    "swap",
    "noiseSwap",
    "splice",
    "word",
    "mixed",
    "orphan",
    "noiseOrphan",
    "fragment",
    "noiseFragment",
]
NEG = ("original", "noise")
TRAIN = {
    "original": (0, 1.0),
    "noise": (0, 0.65),
    "swap": (1, 1.0),
    "noiseSwap": (1, 0.65),
}
B = 10000
SEED = 41307


def cutoff(scores, alpha):
    x = np.asarray(scores, dtype=float)
    if x.ndim != 1 or len(x) == 0 or not np.isfinite(x).all() or not 0 <= alpha < 1:
        raise ValueError("Expected finite scores and tail fraction")
    k = len(x) - int(len(x) * alpha) - 1
    ordered = np.sort(x)
    if k + 1 < len(x) and ordered[k + 1] > ordered[k]:
        return float(0.5 * (ordered[k] + ordered[k + 1]))
    return float(np.nextafter(ordered[k], np.inf))


def fit(x, y, weight):
    from sklearn.linear_model import LogisticRegression

    if len(x) != len(y) or set(y) != {0, 1} or not np.isfinite(x).all():
        raise ValueError("Both classes are needed")
    center = np.mean(x, axis=0)
    broad = np.maximum(0.0001, np.std(x, axis=0))
    scale = (
        {"alpha": 1 / 0.42}
        if "alpha" in LogisticRegression().get_params()
        else {"C": 0.42}
    )
    model = LogisticRegression(**scale, solver="lbfgs", max_iter=1000, tol=1.0e-9)
    model.fit((x - center) / broad, y, sample_weight=weight)
    return model.coef_[0] / broad, float(model.intercept_[0]), center


def baseline(x, rate):
    s = x["samples"] / 16000
    return [abs(math.log(x[k] / (s * rate))) for k in ("letters", "other")]


def data(groups):
    x = []
    y = []
    w = []
    for g in groups:
        for case, (label, weight) in TRAIN.items():
            for sample in g["result"][case]:
                if "features" in sample:
                    x.append(sample["features"])
                    y.append(label)
                    w.append(weight)
    return np.array(x), np.array(y), np.array(w)


def develop(raw):
    if (
        raw.get("split") != "measure"
        or raw.get("rule") is not None
        or raw.get("count") != 24
    ):
        raise ValueError(
            "Expected development-only features from the 24 measurement readers"
        )
    groups = raw["results"]
    names = groups[0]["names"]
    if len(groups) != 24 or any(
        g["names"] != names or len(g["base"]) != 16 for g in groups
    ):
        raise ValueError("Measurement grid changed")
    # The order is fixed by the reeldata reader hash. Do not randomize by line.
    train = groups[:16]
    control = groups[16:]
    w, b, center = fit(*data(train))
    rate = float(
        np.median(
            [x["letters"] * 16000 / x["samples"] for g in train for x in g["base"]]
        )
    )
    duration = cutoff([baseline(x, rate)[0] for g in control for x in g["base"]], 0.03)

    def ratings(items, name):
        rows = [x for g in items for x in g["result"][name] if "features" in x]
        if not rows:
            raise ValueError("No usable development evidence")
        return (np.asarray([x["features"] for x in rows]) - center) @ w + b

    normal = ratings(control, "original")
    dirty = ratings(control, "noise")
    threshold = max(cutoff(normal, 0.0235), cutoff(dirty, 0.0391))
    # Clean-only fit was too narrow for realignment under hiss. Require
    # candidate fit within the central 90% ceiling for noisy unchanged lines,
    # and a guard band entirely below the warning threshold.
    better = min(threshold - 1.5, float(np.quantile(dirty, 0.90)))
    policy = dict(
        revision=1,
        names=names,
        center=center.tolist(),
        weights=w.tolist(),
        bias=b,
        threshold=threshold,
        margin=2.0,
        better=better,
    )
    record = dict(
        model=raw["model"],
        engine=raw["engine"],
        partition="16 fit / 8 threshold, readers in hash order",
        rate=rate,
        threshold=duration,
        benchmark={},
    )
    for case in COLS:
        if case == "mixed":
            continue
        a = ratings(control, case)
        record["benchmark"][case] = dict(
            n=sum(len(g["base"]) for g in control),
            usable=len(a),
            flag=int(np.sum(a >= threshold)),
            score=np.quantile(a, [0.01, 0.05, 0.5, 0.95, 0.99]).tolist(),
        )
    return policy, record


def reader_stats(rows, include=None):
    out = dict(n=0, flag=0, skip=0, proposed=0, correct=0, possible=0)
    for i, d in enumerate(rows):
        first = d["partner"]
        actual = d["expected"]
        if d["state"] not in ["clear", "skip", "flag"]:
            raise ValueError("Unknown decision")
        if first is not None and not (
            d["state"] == "flag"
            and 0 <= first < len(rows)
            and first != i
            and rows[first]["partner"] == i
        ):
            raise ValueError("Proposals must be reciprocal")
        if actual is not None and not (
            0 <= actual < len(rows) and actual != i and rows[actual]["expected"] == i
        ):
            raise ValueError("Bad intervention")
        if include is not None and not include[i]:
            continue
        out["n"] += 1
        out["flag"] += int(d["state"] == "flag")
        out["skip"] += int(d["state"] == "skip")
        out["proposed"] += int(first is not None)
        out["correct"] += int(first is not None and first == actual)
        out["possible"] += int(actual is not None)
    return out


def ratio(a, b):
    return round(a / b, 6) if b else None


def ci(a, b):
    rng = np.random.default_rng(SEED)
    rows = rng.integers(0, len(a), size=(B, len(a)))
    num = np.asarray(a, dtype=np.int64)[rows].sum(axis=1)
    den = np.asarray(b, dtype=np.int64)[rows].sum(axis=1)
    valid = den > 0
    if not valid.any():
        return None
    return np.quantile(num[valid] / den[valid], [0.025, 0.975]).round(6).tolist()


def summarize(reader):
    if not reader or sum(r["n"] for r in reader) == 0:
        return None
    total = {k: sum(r[k] for r in reader) for k in reader[0]}
    values = {k: [r[k] for r in reader] for k in reader[0]}
    return dict(
        **total,
        flag_rate=ratio(total["flag"], total["n"]),
        ci95=ci(values["flag"], values["n"]),
        pair_precision=ratio(total["correct"], total["proposed"]),
        pair_recall=ratio(total["correct"], total["possible"]),
        pair_ci95=ci(values["correct"], values["possible"]),
    )


PINS = [a + "-" + b for a in ("clean", "noise") for b in ("text", "word", "uniform")]


def validate_pin(row, condition):
    if (
        not isinstance(row, list)
        or len(row) != 4
        or any(type(v) is not int for v in row)
    ):
        raise ValueError("Expected four integer fields")
    truth, prediction, count, state = row
    if not (
        1 <= count <= 600
        and state in range(3)
        and -1 <= truth < count
        and -1 <= prediction < count
        and (truth == -1) == condition.endswith("-text")
        and (prediction == -1 or state == 0)
    ):
        raise ValueError("Invalid pin")
    return row.copy()


def pin_summary(groups):
    if not any(g.get("pins") for g in groups):
        return {}
    stats = {}
    for condition in PINS:
        counts = []
        for g in groups:
            if set(g.get("pins", {})) != set(PINS):
                raise ValueError("Missing pointer grid")
            pins = g["pins"][condition]
            if len(pins) != len(g["base"]):
                raise ValueError("Missing observations")
            values = [validate_pin(row, condition) for row in pins]
            counts.append(
                dict(
                    n=len(values),
                    pins=sum(p >= 0 for _, p, _, _ in values),
                    located=sum(gold == p and p >= 0 for gold, p, _, _ in values),
                    flag=sum(s == 1 for *_, s in values),
                    skip=sum(s == 2 for *_, s in values),
                )
            )
        totals = {k: sum(r[k] for r in counts) for k in counts[0]}
        vec = {k: [r[k] for r in counts] for k in counts[0]}
        changed = not condition.endswith("-text")
        stats[condition] = dict(
            **totals,
            pin_rate=ratio(totals["pins"], totals["n"]),
            pin_ci95=ci(vec["pins"], vec["n"]),
            localization_rate=ratio(totals["located"], totals["n"])
            if changed
            else None,
            localization_ci95=ci(vec["located"], vec["n"]) if changed else None,
            among_pins=ratio(totals["located"], totals["pins"]) if changed else None,
            any_warning=ratio(totals["pins"] + totals["flag"], totals["n"]),
        )
    return stats


def evaluate(raw, reference):
    if raw.get("split") not in ("measure", "test-clean") or not raw.get("rule"):
        raise ValueError("Expect decisions from a fixed policy")
    if raw["model"] != reference["model"] or raw["engine"] != reference["engine"]:
        raise ValueError("Deployment changed")
    groups = raw["results"]
    if not len(groups) == raw["count"] == len(raw["used"]) or raw["count"] < 1:
        raise ValueError("Incomplete experiment")
    base = [x for g in groups for x in g["base"]]
    n = len(base)
    stats = {}
    for key in COLS:
        rows = [reader_stats(g["result"][key]) for g in groups]
        stats[key] = summarize(rows)
        if stats[key]["n"] != n:
            raise ValueError("Unpaired conditions")
    for case in ["original", "swap"]:
        for name in ["short", "equal"]:
            sample = []
            for g in groups:
                use = [
                    r["samples"] < 4 * 16000
                    if name == "short"
                    else abs(r["letters"] - r["other"]) <= 2
                    for r in g["base"]
                ]
                sample.append(reader_stats(g["result"][case], use))
            stats[case + "_" + name] = summarize(sample)
    for name in ("unchanged", "changed"):
        target = name == "changed"
        bits = []
        for g in groups:
            rows = g["result"]["mixed"]
            bits.append(
                reader_stats(
                    rows, [(x["expected"] is not None) == target for x in rows]
                )
            )
        stats["mixed_" + name] = summarize(bits)
    simple = (
        np.asarray([baseline(x, reference["rate"]) for x in base])
        >= reference["threshold"]
    )
    latent = np.array([x for g in groups for x in g["latencies"]]) * 0.001
    duration = sum(x["samples"] for x in base) / 16000
    same = [abs(x["letters"] - x["other"]) for x in base]
    runtime = dict(
        engines=sorted({g["mode"] for g in groups}),
        node_inference_ms=np.quantile(latent, [0.5, 0.95]).round(3).tolist(),
        inference_rtf=round(latent.sum() / 1000 / duration / 2, 6),
    )
    return dict(
        split=raw["split"],
        count=raw["count"],
        clips=n,
        model=raw["model"],
        rule=raw["rule"],
        seconds=round(duration, 3),
        letters=sum(x["letters"] for x in base),
        edits=sum(x["edits"] for x in base),
        median_delta=float(np.median(same)),
        timing_baseline=dict(
            rate=reference["rate"],
            cutoff=reference["threshold"],
            original=int(simple[:, 0].sum()),
            swap=int(simple[:, 1].sum()),
        ),
        runtime=runtime,
        stats=stats,
        pointers=pin_summary(groups),
        resampling=dict(n=B, seed=SEED, unit="reader", level=0.95),
        readers=dict(
            training=len(raw["train"]),
            development=len(raw["dev"]),
            evaluation=len(raw["used"]),
        ),
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=["fit", "score"])
    p.add_argument("input", type=Path)
    p.add_argument("--policy", type=Path, required=True)
    p.add_argument("--reference", type=Path, required=True)
    p.add_argument("--out", type=Path)
    p.add_argument("--pointer", type=Path)
    a = p.parse_args()
    raw = json.loads(a.input.read_bytes())
    if a.mode == "fit":
        policy, ref = develop(raw)
        if a.pointer:
            trained = json.loads(a.pointer.read_bytes())
            if (
                trained["model"] != raw["model"]
                or trained["parity"]["max_difference"] > 1.0e-11
                or not trained["parity"]["tokens"]
            ):
                raise ValueError("Pointer not paired with the acoustic model")
            policy["pointer"] = trained["policy"]
            ref["pointer"] = {k: v for k, v in trained.items() if k != "policy"}
        for path in [a.policy, a.reference]:
            if path.exists():
                raise FileExistsError(path)
        document(a.policy, policy)
        ref["rule"] = hashsum(a.policy)
        document(a.reference, ref)
        print("Threshold", policy["threshold"], "partner", policy["better"], flush=True)
        for k, d in ref["benchmark"].items():
            print(k, d["flag"], d["usable"], d["n"])
        return
    ref = json.loads(a.reference.read_bytes())
    if ref["rule"] != hashsum(a.policy) or ref["rule"] != raw["rule"]:
        raise ValueError("Policy drift")
    if raw.get("split") == "test-clean":
        from seal import match

        match(a.policy, a.reference)
    scores = evaluate(raw, ref)
    if ("pointer" in ref) != bool(scores["pointers"]):
        raise ValueError("Missing pointer scores")
    if not a.out or a.out.exists():
        raise FileExistsError("Choose a new output file")
    document(a.out, scores)
    print("Per line", scores["clips"], scores["runtime"], scores["timing_baseline"])
    for k, d in scores["pointers"].items():
        print(k, d["n"], d["pins"], d["located"], d["skip"], d["flag"])
    for k, x in scores["stats"].items():
        if x:
            print(
                k,
                x["n"],
                x["flag"],
                x["skip"],
                x["ci95"],
                x["correct"],
                x["proposed"],
                x["possible"],
            )


if __name__ == "__main__":
    with threadpool_limits(1):
        main()
