"""Counterbalanced single-fault experiment with synthetic approved reservations."""

import argparse
import json
import time
from datetime import UTC, datetime
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory

from ledger import Hold, Quota
from press import Agent, capture_plan, observe, project

CASES = (
    ("Please hold twelve prints in indigo for my zine.", Hold("indigo", 12)),
    ("Run me off 8 copies with coral ink.", Hold("coral", 8)),
    ("Reserve thirty-two indigo posters.", Hold("indigo", 32)),
    ("Coral for all sixteen of my handbills, please.", Hold("coral", 16)),
    ("I decided on indigo ink. I need 27 prints.", Hold("indigo", 27)),
    ("Save nine impressions in coral.", Hold("coral", 9)),
)
FAULTS = ("after", "before", "none")
POLICIES = ("replan", "reconcile")


def verify(rows):
    top = rows[0]
    assert top["kind"] == "invoke_agent" and top["conversation"]
    assert len({s["trace"] for s in rows}) == 1
    assert len({s["conversation"] for s in rows}) == 1
    assert len({s["span"] for s in rows}) == len(rows)
    assert all(s["parent"] == top["span"] for s in rows[1:])
    assert all(top["start"] <= s["start"] <= s["end"] <= top["end"] for s in rows)


def run(num, cloud, out):
    # Warm the model before the experiment. This call is deliberately not a trial.
    capture_plan(CASES[0][0])
    tap = observe(cloud)
    result = []
    start = datetime.now(UTC).isoformat()
    ptr = 0
    with TemporaryDirectory() as d:
        for i in range(num):
            req, expected = CASES[i % len(CASES)]
            for j in range(len(FAULTS)):
                fault = FAULTS[(j + i) % len(FAULTS)]
                pair = f"p{i:02}-{fault}"
                order = POLICIES[:: (-1 if (i + j + i // len(CASES)) % 2 else 1)]
                for rank, policy in enumerate(order):
                    key = f"intent-{i:02}"
                    db = Quota(Path(d) / (pair + "-" + policy + ".db"))
                    runner = Agent(db)
                    started = time.perf_counter()
                    receipt = runner.run(req, key, policy, fault, pair)
                    wall = round(1000 * (time.perf_counter() - started), 2)
                    raw = tap.read()
                    spans = project(raw[ptr:])
                    ptr = len(raw)
                    verify(spans)
                    planned = (receipt["ink"], receipt["copies"]) == (
                        expected.ink,
                        expected.copies,
                    )
                    total = db.total()
                    ms = round(1000 * (spans[0]["end"] - spans[0]["start"]), 2)
                    item = {
                        "pair": pair,
                        "order": rank,
                        "request": req,
                        "policy": policy,
                        "fault": fault,
                        "copies": expected.copies,
                        "ink": expected.ink,
                        "total": total,
                        "extracted": planned,
                        "correct": planned and total == expected.copies,
                        "elapsed": ms,
                        "wall": wall,
                        "tokens": sum(s["input"] + s["output"] for s in spans),
                        "spans": spans,
                    }
                    result.append(item)
                    print(
                        pair,
                        policy,
                        total,
                        item["correct"],
                        item["tokens"],
                        ms,
                        flush=True,
                    )
    if len({r["spans"][0]["trace"] for r in result}) != len(result):
        raise ValueError("Unexpected trace collision")
    notes = {
        "started": start,
        "finished": datetime.now(UTC).isoformat(),
        "model": "Qwen3.5-4B · Q4_K_M",
        "alias": "qwen35",
        "runtime": "llama.cpp",
        "sentry": "3.1.0",
        "transport": "local + cloud requested" if cloud else "local only",
        "trials": result,
    }
    out.write_text(json.dumps(notes, indent=2, ensure_ascii=False), encoding="utf8")
    for fault in FAULTS:
        for policy in POLICIES:
            group = [r for r in result if r["fault"] == fault and r["policy"] == policy]
            print(
                fault,
                policy,
                {
                    "correct": sum(r["correct"] for r in group),
                    "n": len(group),
                    "median_ms": median([r["elapsed"] for r in group]),
                    "tokens": sum(r["tokens"] for r in group),
                    "extra": sum(r["total"] - r["copies"] for r in group),
                },
            )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument(
        "--pairs-per-fault", type=int, choices=range(1, 61), default=12, metavar="N"
    )
    p.add_argument("--out", type=Path, default=Path("replay.json"))
    p.add_argument(
        "--cloud",
        action="store_true",
        help="Additionally send the synthetic experiment to SENTRY_DSN",
    )
    args = p.parse_args()
    run(args.pairs_per_fault, args.cloud, args.out)
