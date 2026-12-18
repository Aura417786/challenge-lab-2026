"""Exercise the opt-in forwarding branch against a second in-memory transport."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ledger import Hold, Quota
from press import Agent, Recorder, observe, project


class WireTest(unittest.TestCase):
    def test_cloud_is_explicit_and_requires_configuration(self):
        with patch.dict(os.environ, {"SENTRY_DSN": ""}):
            with self.assertRaises(ValueError):
                observe(True)
            tap = observe()
            self.assertIsNone(tap.upstream)

    def test_forwarded_and_recorded_span_ids_match(self):
        upstream = Recorder()
        with (
            patch.dict(os.environ, {"SENTRY_DSN": "https://example@example.invalid/1"}),
            patch("sentry_sdk.client.make_transport", return_value=upstream),
        ):
            tap = observe(True)
            with tempfile.TemporaryDirectory() as d:
                a = Agent(
                    Quota(Path(d) / "studio.db"),
                    lambda text: (Hold("indigo", 8), 31, 10, "tiny"),
                )
                a.run("Sample order", "safe-demo", "reconcile", "after", "test")
            x = project(tap.read())
            y = project(upstream.read())
            self.assertEqual(len(x), 4)
            self.assertEqual(x, y)
            self.assertTrue(all(r["conversation"] for r in x))
