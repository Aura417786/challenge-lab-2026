import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from ledger import Hold, KeyConflict, Quota
from press import Agent, capture_plan, observe, project


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.t = TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.db = Quota(Path(self.t.name) / "r.db")
        self.obj = Hold("coral", 7)
        self.traces = observe()
        self.calls = 0

        def plan(text):
            self.calls += 1
            return self.obj, 140, 13, "tiny-local"

        self.agent = Agent(self.db, plan)

    def run_once(self, method, fault):
        return self.agent.run("seven coral prints", "demo-1", method, fault, "pair1")

    def spans(self):
        return project(self.traces.read())

    def test_legacy_returns_success_but_charges_twice(self):
        self.run_once("replan", "after")
        self.assertEqual(self.db.total(), 14)
        self.assertEqual(self.calls, 2)
        rows = self.spans()
        self.assertEqual(len(rows), 5)
        self.assertEqual(sum(r["input"] for r in rows), 280)
        self.assertEqual(sum(r["output"] for r in rows), 26)
        self.assertEqual([r["name"] for r in rows if r["failed"]], ["reserve"])
        self.assertEqual(len({r["trace"] for r in rows}), 1)
        self.assertEqual(len({r["conversation"] for r in rows}), 1)
        self.assertTrue(all(r["conversation"] for r in rows))
        self.assertTrue(all(r["end"] >= r["start"] for r in rows))
        self.assertNotIn("seven coral", json.dumps(rows))

    def test_after_commit_is_resolved_by_read(self):
        self.run_once("reconcile", "after")
        self.assertEqual(self.calls, 1)
        self.assertEqual(self.db.total(), 7)
        self.assertEqual(
            [r["name"] for r in self.spans()],
            ["press", "tiny-local", "reserve", "lookup"],
        )

    def test_before_commit_reuses_the_intent(self):
        self.run_once("reconcile", "before")
        self.assertEqual(self.calls, 1)
        self.assertEqual(self.db.total(), 7)
        self.assertEqual(
            [r["name"] for r in self.spans()],
            ["press", "tiny-local", "reserve", "lookup", "reserve"],
        )

    def test_different_payload_during_reconciliation_is_a_conflict(self):
        self.db.reserve(Hold("indigo", 10), "demo-1")
        with self.assertRaises(KeyConflict):
            self.run_once("reconcile", "before")
        self.assertEqual(self.db.total(), 10)

    def test_healthy_request_does_no_extra_lookup(self):
        self.run_once("reconcile", "none")
        self.assertEqual(
            [r["name"] for r in self.spans()], ["press", "tiny-local", "reserve"]
        )

    def test_no_guessing_at_missing_usage_or_invalid_model_arguments(self):
        for args, usage in [
            ({"ink": "coral", "copies": 3}, {}),
            (
                {"ink": "coral", "copies": False},
                {"prompt_tokens": 10, "completion_tokens": 2},
            ),
        ]:
            payload = {
                "model": "qwen35",
                "usage": usage,
                "choices": [{"message": {"content": json.dumps(args)}}],
            }
            with (
                patch("press.ask_local", return_value=payload),
                self.assertRaises((KeyError, ValueError)),
            ):
                capture_plan("test")
