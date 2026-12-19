"""Counterexamples with real transactions. Only the text extractor is a stub."""

import sqlite3
import unittest
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from isolation import (
    CASES,
    CONDITIONS,
    POLICIES,
    LabAgent,
    TrialQuota,
    analyse,
    order,
    trial,
    validate_events,
)
from ledger import Hold
from press import observe


class Isolation(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = Path(self.tmp.name)
        self.tap = observe()
        self.calls = 0
        self.ptr = 0

    def fake(self, t):
        self.calls += 1
        return Hold("indigo", 12), 61, 9, "local"

    def measure(self, policy, condition):
        raw = trial(
            self.db,
            self.tap,
            self.ptr,
            0,
            condition,
            policy,
            list(order(0, condition)).index(policy),
            self.fake,
        )
        self.ptr += len(raw["spans"])
        return raw

    def test_sequence(self):
        self.assertEqual((len(POLICIES), len(CASES), len(CONDITIONS)), (5, 10, 5))
        for cond in CONDITIONS:
            rows = [order(i, cond) for i in range(len(CASES))]
            self.assertEqual(len(set(rows)), 10)
            for j in range(5):
                self.assertEqual(set(Counter(r[j] for r in rows).values()), {2})
            count = Counter((r[k], r[k + 1]) for r in rows for k in range(4))
            self.assertEqual(len(count), 20)
            self.assertEqual(set(count.values()), {2})

    def test_hold_at_post_commit(self):
        rows = [self.measure(p, "after") for p in POLICIES]
        self.assertEqual([r["total"] for r in rows], [24, 24, 12, 12, 12])
        self.assertEqual([r["tokens"] for r in rows], [140, 70, 140, 70, 70])
        self.assertEqual([r["writes"] for r in rows], [2, 2, 2, 2, 1])
        self.assertEqual([r["tickets"] for r in rows], [2, 2, 1, 1, 1])
        self.assertTrue(all(r["receipt"] for r in rows))
        self.assertEqual(len(set(r["spans"][0]["trace"] for r in rows)), 5)

    def test_busy_after(self):
        rows = [self.measure(p, "after-busy") for p in POLICIES]
        self.assertEqual([r["outcome"] for r in rows], ["busy"] * 4 + ["returned"])
        self.assertTrue(all(r["total"] == 12 for r in rows))
        for row in rows[:4]:
            self.assertTrue(row["spans"][0]["failed"])
            self.assertEqual(row["spans"][-1]["error"], "OperationalError")
        self.assertEqual([r["correct"] for r in rows], [False] * 4 + [True])
        self.assertEqual(rows[-1]["spans"][-1]["name"], "lookup")

    def test_busy_before(self):
        rows = [self.measure(p, "before-busy") for p in POLICIES]
        self.assertEqual([r["outcome"] for r in rows], ["busy"] * 5)
        self.assertTrue(
            all(
                r["total"] == 0 and r["tickets"] == 0 and not r["receipt"] for r in rows
            )
        )

    def test_controls(self):
        rows = [self.measure(p, "none") for p in POLICIES] + [
            self.measure(p, "before") for p in POLICIES
        ]
        self.assertTrue(all(r["receiptMatches"] and r["total"] == 12 for r in rows))
        self.assertTrue(all(r["correct"] for r in rows[:5]))
        # Both fresh retries reserve the requested number after a pre-write failure
        # but the receipt is inaccessible by the original intent.
        self.assertEqual(
            [r["correct"] for r in rows[5:]], [False, False, True, True, True]
        )
        self.assertEqual(
            [r["intentMatches"] for r in rows[5:]], [False, False, True, True, True]
        )
        self.assertEqual([r["tokens"] for r in rows[:5]], [70] * 5)
        self.assertEqual([r["writes"] for r in rows[5:]], [2] * 5)

    def test_only_busy(self):
        db = TrialQuota(self.db / "read.db")
        a = LabAgent(db, self.fake, False)
        db.file = self.db / "impossible" / "wrong.db"
        with self.assertRaises(sqlite3.OperationalError):
            a.run("a", "i", "repeat", "before", "q")

    def test_trace_check(self):
        r = self.measure("repeat", "after")
        validate_events(r)
        r["spans"][-1]["key"] += "-bad"
        with self.assertRaises(ValueError):
            validate_events(r)

    def test_not_a_success_on_extraction_error(self):
        def bad(t):
            return Hold("coral", 1), 60, 4, "local"

        x = trial(
            self.db,
            self.tap,
            0,
            0,
            "none",
            "reconcile",
            list(order(0, "none")).index("reconcile"),
            bad,
        )
        self.assertFalse(x["correct"])
        self.assertTrue(x["receipt"])
        self.assertEqual(x["total"], 1)
        self.assertEqual(x["over"], 0)
        self.assertEqual(x["short"], 11)

    def test_one_is_not_a_study(self):
        x = self.measure("replan", "after")
        with self.assertRaises(ValueError):
            analyse([x])


if __name__ == "__main__":
    unittest.main()
