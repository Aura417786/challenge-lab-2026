"""Run a fresh paired incident with the local model, SQLite and the real Sentry SDK.

This CLI presents one contrast in a fixed order. It never reads a replay file.
The optional tour prints trace IDs for an operator reviewing the hosted project.
"""

import argparse
import json
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

import sentry_sdk

from isolation import CASES, CONDITIONS, POLICIES, order, trial
from press import capture_plan, observe

PAIRS = {
    "read": ("repeat", "reconcile"),
    "key": ("cache_new", "repeat"),
    "stable": ("ask_same", "repeat"),
    "plan": ("replan", "cache_new"),
    "ask": ("replan", "ask_same"),
    "bundle": ("replan", "reconcile"),
}


def schedule(pair, condition):
    if pair == "tour":
        return [
            (c, p)
            for c in CONDITIONS
            for p in (POLICIES if c == "after" else PAIRS["read"])
        ]
    return [(condition, p) for p in PAIRS[pair]]


def run(which, condition, pair, send, cloud=False, model=capture_plan):
    if not __debug__:
        raise ValueError("Run without -O")
    if not 1 <= which <= len(CASES) or condition not in CONDITIONS:
        raise ValueError("Choose a fixture and a valid failure condition")
    if pair == "tour" and condition != "after-busy":
        raise ValueError("The tour covers every condition. Omit --condition.")
    i = which - 1
    choices = schedule(pair, condition)
    request, target = CASES[i]
    tap = observe(cloud)
    label = "local + forwarding requested" if cloud else "local only"
    heading = dict(
        type="setup",
        started=datetime.now(UTC).isoformat(),
        sentry=sentry_sdk.VERSION,
        transport=label,
        order=which,
        request=request,
        expected=asdict(target),
        pair=pair,
        count=len(choices),
    )
    send(heading)
    rows = []
    ptr = 0
    with TemporaryDirectory() as folder:
        for j, (c, p) in enumerate(choices, 1):
            send(dict(type="begin", number=j, condition=c, policy=p))
            item = trial(
                Path(folder), tap, ptr, i, c, p, order(i, c).index(p), model=model
            )
            ptr += len(item["spans"])
            # Keep the balanced experiment's planned position separate from live order.
            item["designSlot"] = item.pop("slot")
            item["number"] = j
            rows.append(item)
            send(dict(type="result", row=item))
    if len({r["spans"][0]["trace"] for r in rows}) != len(rows):
        raise RuntimeError("Expected a fresh trace per policy")
    end = dict(
        type="complete",
        ended=datetime.now(UTC).isoformat(),
        traces=len(rows),
        spans=ptr,
        modelCalls=sum(len(r["plans"]) for r in rows),
        tokens=sum(r["tokens"] for r in rows),
    )
    send(end)
    return dict(format="oncepress-live/1", setup=heading, rows=rows, complete=end)


def console(event):
    t = event["type"]
    if t == "setup":
        print(f"Order {event['order']:02}    {event['request']}")
        print(f"Sentry SDK {event['sentry']}    {event['transport']}", flush=True)
    elif t == "begin":
        print(
            f"\n[{event['number']:02}] {event['policy']} / {event['condition']}    running",
            flush=True,
        )
    elif t == "result":
        r = event["row"]
        print("trace", r["spans"][0]["trace"])
        for s in r["spans"]:
            note = (
                str(s["input"] + s["output"]) + " tokens"
                if s["kind"] == "chat"
                else (s["key"] or "")
            )
            print(f"  {s['name']:10}  {s['error'] or 'OK':18} {note}")
        print(
            f"ledger {r['total']} / {r['expected']['copies']} credits    {r['tickets']} on file    reply {r['outcome']}    {r['tokens']} tokens    {r['wallMs']:.1f} ms",
            flush=True,
        )
    else:
        print(
            f"\n{event['traces']} traces    {event['modelCalls']} model calls    {event['spans']} spans    {event['tokens']} tokens",
            flush=True,
        )


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--order", type=int, default=1, choices=range(1, len(CASES) + 1))
    ap.add_argument("--condition", choices=CONDITIONS, default="after-busy")
    ap.add_argument("--pair", choices=[*PAIRS, "tour"], default="read")
    ap.add_argument(
        "--out", type=Path, help="Write a fresh projection. Never overwrite a capture."
    )
    ap.add_argument(
        "--json-lines",
        action="store_true",
        help="Stream setup, begin, result and complete events",
    )
    ap.add_argument(
        "--cloud",
        action="store_true",
        help="Also forward synthetic runs to a dedicated authorized Sentry project",
    )
    a = ap.parse_args(argv)
    if a.out and (a.out.exists() or not a.out.parent.is_dir()):
        ap.error("Use a fresh output path in an existing directory")

    def emit(x):
        print(json.dumps(x, allow_nan=False), flush=True)

    book = run(
        a.order, a.condition, a.pair, emit if a.json_lines else console, cloud=a.cloud
    )
    if a.out:
        with a.out.open("x", encoding="utf-8", newline="\n") as f:
            json.dump(book, f, indent=2, allow_nan=False)
            f.write("\n")
    if a.cloud:
        import sys

        print(
            "Forwarding requested. Verify ingestion in the Sentry project before making any claims.",
            file=sys.stderr,
        )


if __name__ == "__main__":
    main()
