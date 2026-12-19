import tempfile
import unittest
from pathlib import Path

from seal import design, ensure, fingerprint


class Seal(unittest.TestCase):
    def test_held(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            a = d / "a"
            a.write_text("model", encoding="ascii")
            digest = fingerprint(a)
            ensure(a, digest)
            a.write_text("Model", encoding="ascii")
            with self.assertRaises(ValueError):
                ensure(a, digest)
            with self.assertRaises(ValueError):
                ensure(d / "b", digest)

    def test_freeze(self):
        design0 = design()
        self.assertEqual(design0["name"], "test-clean")
        self.assertEqual(design0["per_reader"], 12)
        self.assertEqual(design0["positive"], "swap")
        self.assertEqual(design0["negative"], "original")
        self.assertEqual(design0["cluster_bootstrap"], 10000)
        self.assertTrue(design0["keep_abstentions"])
