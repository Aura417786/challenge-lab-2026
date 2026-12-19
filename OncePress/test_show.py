import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from press import Recorder, project
from show import CASES, PAIRS, console, main, run, schedule


def stub(text):
    return dict(CASES)[text], 55, 12, "stub"


class Show(unittest.TestCase):
    def test_fresh_pair(self):
        events = []
        a = run(1, "after-busy", "read", events.append, model=stub)
        b = run(1, "after-busy", "read", lambda e: None, model=stub)
        self.assertEqual(
            [e["type"] for e in events],
            ["setup", "begin", "result", "begin", "result", "complete"],
        )
        self.assertEqual([r["outcome"] for r in a["rows"]], ["busy", "returned"])
        self.assertEqual([r["total"] for r in a["rows"]], [12, 12])
        self.assertEqual(
            len({r["spans"][0]["trace"] for x in (a, b) for r in x["rows"]}), 4
        )
        self.assertEqual(a["complete"]["tokens"], 134)
        with contextlib.redirect_stdout(io.StringIO()) as out:
            for e in events:
                console(e)
        self.assertIn("OperationalError", out.getvalue())
        self.assertIn(a["rows"][1]["spans"][0]["trace"], out.getvalue())

    def test_tour(self):
        messages = []
        book = run(10, "after-busy", "tour", messages.append, model=stub)
        xs = book["rows"]
        self.assertEqual(len(xs), 13)
        self.assertEqual(sum(x["total"] for x in xs[:5]), 7 * 14)
        self.assertEqual(book["complete"]["modelCalls"], 15)
        self.assertEqual([r["number"] for r in xs], list(range(1, 14)))
        self.assertEqual(len({r["spans"][0]["trace"] for r in xs}), 13)
        self.assertEqual(json.loads(json.dumps(book)), book)
        self.assertEqual(
            sum(r["correct"] for r in xs if r["condition"] == "before-busy"), 0
        )
        with self.assertRaises(ValueError):
            run(0, "after", "read", messages.append, model=stub)
        with self.assertRaises(ValueError):
            run(2, "before", "tour", messages.append, model=stub)
        for pair, v in PAIRS.items():
            self.assertEqual(schedule(pair, "before"), [("before", p) for p in v])

    def test_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "live.json"
            p.write_bytes(b"keep")
            with (
                contextlib.redirect_stderr(io.StringIO()),
                self.assertRaises(SystemExit),
            ):
                main(["--out", str(p)])
            self.assertEqual(p.read_bytes(), b"keep")

    def test_json_lines_and_local_default(self):
        hold = CASES[0][1]
        response = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps({"ink": hold.ink, "copies": hold.copies})
                    }
                }
            ],
            "model": "fixture",
            "usage": {"prompt_tokens": 38, "completion_tokens": 8},
        }
        with (
            tempfile.TemporaryDirectory() as d,
            patch("press.ask_local", return_value=response),
            patch.dict(os.environ, {"SENTRY_DSN": "https://ignore@example.invalid/12"}),
            patch(
                "sentry_sdk.client.make_transport",
                wraps=__import__("sentry_sdk").client.make_transport,
            ) as init,
            contextlib.redirect_stdout(io.StringIO()) as out,
        ):
            p = Path(d) / "out.json"
            main(
                [
                    "--out",
                    str(p),
                    "--json-lines",
                    "--pair",
                    "key",
                    "--condition",
                    "after",
                ]
            )
            records = [json.loads(s) for s in out.getvalue().splitlines()]
            book = json.loads(p.read_bytes())
            self.assertEqual(
                [e["row"] for e in records if e["type"] == "result"], book["rows"]
            )
            self.assertEqual([r["total"] for r in book["rows"]], [24, 12])
            self.assertEqual(book["setup"]["transport"], "local only")
            self.assertNotIn("example.invalid", out.getvalue())
            self.assertFalse(any(c.args[0].get("dsn") for c in init.call_args_list))

    def test_opt_in_forwards_the_real_busy_and_returned_traces(self):
        upstream = Recorder()
        with (
            patch.dict(os.environ, {"SENTRY_DSN": "https://example@example.invalid/4"}),
            patch("sentry_sdk.client.make_transport", return_value=upstream),
        ):
            book = run(1, "after-busy", "read", lambda x: None, cloud=True, model=stub)
            all_spans = project(upstream.read())
            self.assertEqual(all_spans, [s for r in book["rows"] for s in r["spans"]])
            self.assertEqual(
                [s["error"] for s in all_spans if not s["parent"]],
                ["OperationalError", None],
            )
            self.assertNotIn("example.invalid", json.dumps(book))
