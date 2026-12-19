import unittest

import numpy as np
from tradeoff import baseline, cutoff, develop, fit, reader_stats, summarize


class Boundary(unittest.TestCase):
    def test_cutoff(self):
        scores = np.arange(100, dtype=float)
        self.assertEqual(int(np.sum(scores >= cutoff(scores, 0.03))), 3)
        self.assertEqual(int(np.sum(scores >= cutoff(scores[:12], 0.05))), 88)
        with self.assertRaises(ValueError):
            cutoff([np.nan], 0.2)
        with self.assertRaises(ValueError):
            cutoff([], 0.1)

    def test_direction(self):
        x = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], float)
        y = np.array([0, 0, 1, 1])
        w, b, c = fit(x, y, np.ones(4))
        self.assertGreater(w[0], w[1] + 1)
        self.assertLess(abs(b), 0.01)
        np.testing.assert_allclose(c, [0.5, 0.5])
        with self.assertRaises(ValueError):
            fit(x, np.zeros(4), np.ones(4))

    def test_fit_rejects_sealed(self):
        with self.assertRaises(ValueError):
            develop({"split": "test-clean"})

    def test_coverage(self):
        def row(state, partner=None, expected=None):
            return dict(state=state, partner=partner, expected=expected)

        m = reader_stats(
            [
                row("flag", 1, 1),
                row("flag", 0, 0),
                row("skip", None, 3),
                row("clear", None, 2),
            ]
        )
        self.assertEqual(
            (m["n"], m["flag"], m["skip"], m["proposed"], m["correct"], m["possible"]),
            (4, 2, 1, 2, 2, 4),
        )
        out = summarize([m, m, m])
        self.assertEqual(out["flag_rate"], 0.5)
        self.assertEqual(out["ci95"], [0.5, 0.5])
        self.assertEqual(out["pair_recall"], 0.5)
        self.assertEqual(out["pair_precision"], 1.0)
        with self.assertRaises(ValueError):
            reader_stats([row("flag", 1, 1), row("skip")])
        out = summarize([reader_stats([row("clear"), row("skip")])])
        self.assertIsNone(out["pair_precision"])

    def test_length_baseline_cannot_see_equal_counts(self):
        x = dict(samples=32000, letters=24, other=24)
        g = baseline(x, 12.0)
        self.assertEqual(g[0], g[1])
