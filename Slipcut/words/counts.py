"""Publish only numeric decisions and replay the score from anonymous groups.

No audio, transcript tokens, absolute paths or corpus identifiers. Group order
has no numerical significance. It is retained for the paired bootstrap.
"""

import argparse
import json
from pathlib import Path

from speech_assets import hashsum
from tradeoff import COLS, PINS, evaluate, validate_pin

HERE = Path(__file__).resolve().parent
DECISIONS = HERE / "word-decisions.json"
METRIC = HERE / "word-results.json"


def project(raw):
    expected = {"test-clean": (40, 12), "measure": (24, 16)}
    split = raw["split"]
    if split not in expected or not raw.get("rule"):
        raise ValueError("Fixed predictions required")
    groups, n = expected[split]
    if (
        groups != raw["count"]
        or len(raw["results"]) != groups
        or len(raw["used"]) != groups
    ):
        raise ValueError("Missing reader blocks")

    def numeric(v, lo=0, hi=10**10):
        if type(v) is not int or not lo <= v <= hi:
            raise ValueError("Expected integer")
        return v

    def pointer(v):
        return None if v is None else numeric(v, 0, n - 1)

    rows = []
    with_spots = any(g.get("pins") for g in raw["results"])
    for g in raw["results"]:
        if len(g["base"]) != n or len(g["latencies"]) != 2 * n:
            raise ValueError("Grid changed")
        if g["mode"] not in ("simd", "js"):
            raise ValueError("Expected a known execution backend")
        cond = []
        for k in COLS:
            if len(g["result"][k]) != n:
                raise ValueError("Clip count")
            pairs = []
            for x in g["result"][k]:
                state = ["clear", "flag", "skip"].index(x["state"])
                pairs.append([state, pointer(x["expected"]), pointer(x["partner"])])
            cond.append(pairs)
        spots = []
        if with_spots:
            if any(len(g.get("pins", {}).get(k, [])) != n for k in PINS):
                raise ValueError("Incomplete pointer data")
            spots = [[validate_pin(value, k) for value in g["pins"][k]] for k in PINS]
        rows.append(
            [
                g["mode"],
                [numeric(x) for x in g["latencies"]],
                [
                    [numeric(b[k]) for k in ("samples", "letters", "other", "edits")]
                    for b in g["base"]
                ],
                spots,
                cond,
            ]
        )
    return {
        "schema": "slipcut-decisions/2",
        "split": split,
        "model": raw["model"],
        "rule": raw["rule"],
        "engine": raw["engine"],
        "counts": [len(raw[k]) for k in ("train", "dev", "used")],
        "order": COLS,
        "spots": PINS,
        "rows": rows,
    }


def expand(packet):
    if (
        packet["schema"] != "slipcut-decisions/2"
        or packet["order"] != COLS
        or packet.get("spots") != PINS
    ):
        raise ValueError("Schema changed")
    n_train, n_dev, n = packet["counts"]
    if (n_train, n_dev) != (73, 40) or n not in (24, 40):
        raise ValueError("Reader counts")
    groups = []
    for mode, latencies, base, spots, cond in packet["rows"]:
        result = {}
        for field, cells in zip(COLS, cond, strict=True):
            result[field] = [
                {
                    "state": ["clear", "flag", "skip"][y],
                    "expected": truth,
                    "partner": pred,
                }
                for y, truth, pred in cells
            ]
        groups.append(
            {
                "base": [
                    dict(zip(("samples", "letters", "other", "edits"), a, strict=True))
                    for a in base
                ],
                "result": result,
                "pins": dict(zip(PINS, spots, strict=True)) if spots else {},
                "mode": mode,
                "latencies": latencies,
            }
        )
    return {
        **{k: packet[k] for k in ("split", "model", "rule", "engine")},
        "train": range(n_train),
        "dev": range(n_dev),
        "used": range(n),
        "count": n,
        "results": groups,
    }


def verify(packet, report, ref):
    rebuilt = expand(packet)
    if packet != project(rebuilt):
        raise ValueError("Round trip")
    if packet["rule"] != ref["rule"] or evaluate(rebuilt, ref) != report:
        raise ValueError("Recorded result changed")


def check():
    import seal

    lock = seal.validate()
    for name, key in [
        ("letters.slp", "weights"),
        ("policy.json", "policy"),
        ("learn.json", "training"),
        ("reference.json", "reference"),
    ]:
        if hashsum(HERE / name) != lock[key]:
            raise ValueError("Fingerprint mismatch")
    report = json.loads(METRIC.read_bytes())
    if report["split"] != "test-clean":
        raise ValueError("Expected test-clean")
    packet = json.loads(DECISIONS.read_bytes())
    if packet["model"] != lock["weights"] or packet["rule"] != lock["policy"]:
        raise ValueError("Wrong model")
    verify(packet, report, json.loads((HERE / "reference.json").read_bytes()))
    print(
        "Verified numeric decisions, baseline, time summary and reader-level intervals for",
        report["clips"],
        "clips.",
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--pack", type=Path, help="One private raw test output, during publication only"
    )
    options = p.parse_args()
    if options.pack:
        if DECISIONS.exists():
            raise FileExistsError(DECISIONS)
        raw_data = json.loads(options.pack.read_bytes())
        if raw_data["split"] != "test-clean":
            raise ValueError("Expected frozen result")
        compact = project(raw_data)
        verify(
            compact,
            json.loads(METRIC.read_bytes()),
            json.loads((HERE / "reference.json").read_bytes()),
        )
        DECISIONS.write_text(
            json.dumps(compact, separators=(",", ":")) + "\n",
            encoding="utf-8",
            newline="\n",
        )
    check()
