"""Separate the identity of a debit, the cost of planning, and access to receipts.

Only synthetic orders. No physical printer. The busy window is a deliberately
held SQLite writer reservation on a separate connection, never a simulated
database exception. The lock is released before measuring the durable ledger.
"""

import argparse
import json
import sqlite3
import time
from contextlib import closing
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

import sentry_sdk

from experiment import CASES as ORIGINAL
from experiment import verify
from ledger import Hold, KeyConflict, Quota
from press import Agent, capture_plan, observe, project

CASES = ORIGINAL + (
    ("Seventeen coral postcards, please.", Hold("coral", 17)),
    ("Please set aside 35 copies. Use indigo ink.", Hold("indigo", 35)),
    ("I need twenty-one prints, all coral.", Hold("coral", 21)),
    ("One run of 14 indigo flyers.", Hold("indigo", 14)),
)
POLICIES = Agent.policies
CONDITIONS = ("after", "before", "none", "after-busy", "before-busy")


def order(i, condition):
    # Williams design for five treatments using the cyclic permutations and reverses.
    j = CONDITIONS.index(condition)
    v = (0, 1, 4, 2, 3)
    return tuple(POLICIES[(k + i + j) % 5] for k in (v if i < 5 else reversed(v)))


def require(ok, label):
    if not ok:
        raise ValueError(label)


class TrialQuota(Quota):
    def _connect(self):
        db = super()._connect()
        db.execute("PRAGMA busy_timeout=0")
        return db

    def snapshot(self):
        with closing(self._connect()) as db:
            return [
                dict(r)
                for r in db.execute(
                    "SELECT intent, ink, copies FROM holds ORDER BY intent"
                )
            ]


class LabAgent(Agent):
    def __init__(self, db, model, busy):
        super().__init__(db, model)
        self.busy = busy
        self.plans = []
        self.held = False

    def plan(self, request):
        v = super().plan(request)
        self.plans.append(asdict(v))
        return v

    def recover(self, request, key, hold, policy):
        if not self.busy:
            return super().recover(request, key, hold, policy)
        with closing(self.db._connect()) as other:
            # RESERVED lock permits readers. It prevents a second writer starting.
            other.execute("BEGIN IMMEDIATE")
            self.held = True
            try:
                return super().recover(request, key, hold, policy)
            finally:
                other.rollback()


def validate_events(r):
    require(
        (r["returnedItem"] in r["items"])
        if r["receipt"]
        else r["returnedItem"] is None,
        "receipt outside ledger",
    )
    v = r["spans"]
    verify(v)
    key = f"intent-{r['case']:02}"
    p = r["policy"]
    fault = r["condition"].removesuffix("-busy")
    retry = fault != "none"
    seq = ["chat", "reserve"]
    if retry:
        if p in ("replan", "ask_same"):
            seq.append("chat")
        if p == "reconcile":
            seq.append("lookup")
        if p != "reconcile" or fault == "before":
            seq.append("reserve")
    require(
        ["chat" if s["kind"] == "chat" else s["name"] for s in v[1:]] == seq,
        "call path",
    )
    require(r["tokens"] == sum(s["input"] + s["output"] for s in v), "token accounting")
    require(
        r["writes"] == seq.count("reserve") and len(r["plans"]) == seq.count("chat"),
        "attempts",
    )
    for k, s in enumerate(v[1:], 1):
        if s["kind"] == "chat":
            require(
                s["input"] > 0 and s["output"] > 0 and not s["failed"],
                "unexpected model call",
            )
            continue
        require(s["kind"] == "execute_tool", "tool span")
        fresh = k > 2 and p in ("replan", "cache_new")
        require(s["key"] == key + ("-retry" if fresh else ""), "retry key")
        if k == 2 and retry:
            err = "UnknownOutcome"
        elif k == len(v) - 1 and r["outcome"] == "busy":
            err = "OperationalError"
        elif k == len(v) - 1 and r["outcome"] == "conflict":
            err = "KeyConflict"
        else:
            err = None
        require(s["error"] == err and s["failed"] == bool(err), "tool errors")
    require(v[0]["failed"] == (r["outcome"] != "returned"), "agent outcome")
    require(
        v[0]["error"]
        == {"returned": None, "busy": "OperationalError", "conflict": "KeyConflict"}[
            r["outcome"]
        ],
        "root error",
    )
    require(r["locked"] == r["condition"].endswith("-busy"), "lock status")
    require(
        sum(t["copies"] for t in r["items"]) == r["total"]
        and r["tickets"] == len(r["items"]),
        "ledger projection",
    )


def trial(directory, tap, ptr, i, condition, p, slot, model=capture_plan):
    fault = condition.removesuffix("-busy")
    busy = condition.endswith("-busy")
    require(order(i, condition)[slot] == p, "schedule")
    pair = f"d{i:02}-{condition}"
    request, expected = CASES[i]
    key = f"intent-{i:02}"
    path = directory / (pair + "-" + p + ".db")
    if path.exists():
        raise FileExistsError(path)
    db = TrialQuota(path)
    a = LabAgent(db, model, busy)
    outcome = "returned"
    item = None
    begin = time.perf_counter_ns()
    try:
        item = a.run(request, key, p, fault, pair)
    except sqlite3.OperationalError as exc:
        if not a.held or getattr(exc, "sqlite_errorcode", None) != sqlite3.SQLITE_BUSY:
            raise
        outcome = "busy"
    except KeyConflict:
        outcome = "conflict"
    wall = round((time.perf_counter_ns() - begin) * 1e-6, 3)
    events = project(tap.read()[ptr:])
    total = db.total()
    snapshot = db.snapshot()
    with closing(db._connect()) as watcher:
        require(
            watcher.execute("PRAGMA journal_mode").fetchone()[0].lower() == "delete",
            "requires DELETE journal",
        )
        require(
            watcher.execute("PRAGMA busy_timeout").fetchone()[0] == 0,
            "requires immediate busy report",
        )
    target = asdict(expected)
    receipt = bool(item)
    matches = receipt and (item["ink"], item["copies"]) == (
        expected.ink,
        expected.copies,
    )
    intent_ok = matches and item["intent"] == key
    valid = bool(intent_ok and snapshot == [dict(intent=key, **target)])
    r = dict(
        pair=pair,
        case=i,
        request=request,
        expected=target,
        condition=condition,
        policy=p,
        slot=slot,
        outcome=outcome,
        plans=a.plans,
        receipt=receipt,
        returnedItem={k: item[k] for k in ("intent", "ink", "copies")}
        if item
        else None,
        receiptMatches=matches,
        intentMatches=bool(intent_ok),
        correct=valid,
        items=snapshot,
        tickets=len(snapshot),
        total=total,
        over=max(0, total - expected.copies),
        short=max(0, expected.copies - total),
        writes=sum(s["name"] == "reserve" for s in events),
        locked=a.held,
        wallMs=wall,
        tokens=sum(s["input"] + s["output"] for s in events),
        spans=events,
    )
    validate_events(r)
    return r


def analyse(rows):
    require(
        len(rows) == len(POLICIES) * len(CASES) * len(CONDITIONS),
        "incomplete experiment",
    )
    require(
        len({(r["policy"], r["case"], r["condition"]) for r in rows}) == len(rows),
        "duplicate",
    )
    for field in ("trace", "conversation"):
        require(
            len({r["spans"][0][field] for r in rows}) == len(rows), "trace collision"
        )
    result = {}
    for r in rows:
        validate_events(r)
        require(
            order(r["case"], r["condition"])[r["slot"]] == r["policy"],
            "unbalanced schedule",
        )
    for name in CONDITIONS:
        result[name] = {}
        for p in POLICIES:
            xs = [r for r in rows if (r["condition"], r["policy"]) == (name, p)]
            require(len(xs) == 10, "wrong cell size")
            result[name][p] = dict(
                n=len(xs),
                returned=sum(r["receipt"] for r in xs),
                correct=sum(r["correct"] for r in xs),
                fulfilled=sum(
                    r["receiptMatches"]
                    and len(r["items"]) == 1
                    and r["total"] == r["expected"]["copies"]
                    for r in xs
                ),
                busy=sum(r["outcome"] == "busy" for r in xs),
                plans=sum(len(r["plans"]) for r in xs),
                matchingPlans=sum(q == r["expected"] for r in xs for q in r["plans"]),
                tokens=sum(r["tokens"] for r in xs),
                over=sum(r["over"] for r in xs),
                short=sum(r["short"] for r in xs),
                writes=sum(r["writes"] for r in xs),
                tickets=sum(r["tickets"] for r in xs),
            )
    return result


def run(out, cloud=False):
    if out.exists():
        raise FileExistsError("Choose a fresh output path")
    if not __debug__:
        raise ValueError("Run without -O")
    capture_plan(CASES[0][0])
    tap = observe(cloud)
    rows = []
    start = datetime.now(UTC).isoformat()
    ptr = 0
    with TemporaryDirectory() as d:
        for i in range(len(CASES)):
            for j in range(len(CONDITIONS)):
                condition = CONDITIONS[(j + i) % len(CONDITIONS)]
                for slot, policy in enumerate(order(i, condition)):
                    r = trial(Path(d), tap, ptr, i, condition, policy, slot)
                    ptr += len(r["spans"])
                    rows.append(r)
                print("trials", len(rows), condition, "sdk spans", ptr, flush=True)
    summary = analyse(rows)
    report = dict(
        format=1,
        sqlite=sqlite3.sqlite_version,
        started=start,
        ended=datetime.now(UTC).isoformat(),
        model="Qwen3.5-4B · Q4_K_M",
        alias="qwen35",
        runtime="llama.cpp",
        sentry=sentry_sdk.VERSION,
        transport="local + cloud requested" if cloud else "local only",
        journal="SQLite default DELETE, no busy wait. An independent BEGIN IMMEDIATE spans recovery in both busy conditions.",
        trials=rows,
        summary=summary,
    )
    with out.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=1, ensure_ascii=False, allow_nan=False)
        f.write("\n")
    print(
        "complete",
        len(rows),
        ptr,
        sum(x["plans"] for block in summary.values() for x in block.values()),
        flush=True,
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument(
        "--cloud",
        action="store_true",
        help="Forward the full synthetic study to an authorized project",
    )
    a = p.parse_args()
    run(a.out, a.cloud)
