import concurrent.futures
import tempfile
import unittest
from pathlib import Path

from ledger import Hold, KeyConflict, Quota, UnknownOutcome


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.file = Path(self.d.name) / "demo.db"
        self.q = Quota(self.file)
        self.item = Hold("indigo", 4)

    def test_reply_lost_after_commit_is_recoverable_from_a_reopened_db(self):
        with self.assertRaises(UnknownOutcome):
            self.q.reserve(self.item, "intent-a", lose_reply=True)
        q = Quota(self.file)
        self.assertEqual(q.lookup("intent-a")["copies"], 4)
        self.assertEqual(q.reserve(self.item, "intent-a"), q.lookup("intent-a"))
        self.assertEqual(q.total(), 4)

    def test_same_payload_with_a_second_user_intent_is_legitimate(self):
        self.q.reserve(self.item, "a")
        self.q.reserve(self.item, "b")
        self.assertEqual(self.q.total(), 8)

    def test_key_cannot_be_rebound_to_different_payload(self):
        self.q.reserve(self.item, "a")
        with self.assertRaises(KeyConflict):
            self.q.reserve(Hold("coral", 5), "a")

    def test_invalid_or_oversized_orders_do_not_commit(self):
        for v in (0, False, -5, 201, 2.5):
            with self.assertRaises(ValueError):
                self.q.reserve(Hold("indigo", v), "a")
        self.assertEqual(self.q.total(), 0)

    def test_32_simultaneous_retries_are_one_durable_effect(self):
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            receipts = list(
                pool.map(lambda _: self.q.reserve(self.item, "a"), range(32))
            )
        self.assertEqual(len({r["receipt"] for r in receipts}), 1)
        self.assertEqual(self.q.total(), 4)


if __name__ == "__main__":
    unittest.main()
