import json
from unittest import TestCase

import numpy as np

import test_counts
from counts import project, verify
from spot_fit import performance, threshold
from spot_variants import swapped
from tradeoff import PINS, evaluate, pin_summary, validate_pin


class Checks(TestCase):
    def test_grid(self):
        raw, ref = test_counts.ProjectTests().make()
        raw["results"][0]["pins"] = {
            key: [
                [
                    -1 if key.endswith("text") else 4,
                    i if i < 6 else -1,
                    6,
                    0 if i < 6 else (1 if i < 8 else 2),
                ]
                for i in range(12)
            ]
            for key in PINS
        }
        packet = project(raw)
        self.assertNotIn("UNWANTED", json.dumps(packet))
        score = evaluate(raw, ref)
        verify(packet, score, ref)
        a = score["pointers"]["clean-text"]
        b = score["pointers"]["noise-uniform"]
        self.assertEqual(
            (a["pins"], a["located"], a["flag"], a["skip"]), (240, 0, 80, 160)
        )
        self.assertEqual(a["pin_ci95"], [0.5, 0.5])
        self.assertEqual((b["located"], b["pins"]), (40, 240))
        self.assertAlmostEqual(b["localization_rate"], 1 / 12, places=5)
        self.assertAlmostEqual(b["among_pins"], 1 / 6, places=5)
        self.assertEqual(b["any_warning"], 0.666667)
        packet["rows"][0][-2][1][0][1] = -1
        with self.assertRaises(ValueError):
            verify(packet, score, ref)

    def test_bad_data(self):
        for v in [
            [3, 1, 6, 1],
            [3, 1, 6, 2],
            [3, 6, 6, 0],
            [3, 1, 6, -1],
            [True, 1, 6, 0],
            [2, -1, 5, "UNWANTED"],
            [-1, 0, 5, 0],
        ]:
            with self.assertRaises(ValueError):
                validate_pin(v, "clean-word")
        with self.assertRaises(ValueError):
            pin_summary([{"pins": {"X": []}}])
        with self.assertRaises(ValueError):
            validate_pin([0, -1, 8, 0], "noise-text")

    def test_variant(self):
        original = "A SALT AND PEPPER SHAKER"
        other = "I WATCH OUT FOR CLUES"
        for variant in range(10):
            j, new = swapped(original, other, "key", variant)
            self.assertEqual((j, new), swapped(original, other, "key", variant))
            diffs = [
                i
                for i, (a, b) in enumerate(
                    zip(original.split(), new.split(), strict=True)
                )
                if a != b
            ]
            self.assertEqual(diffs, [j])
            self.assertIn(new.split()[j], other.split())
        for args in [
            ("A", "A", "t"),
            ("", other, "t"),
            (original, "", "t"),
            (original, other, "t", -1),
        ]:
            with self.assertRaises(ValueError):
                swapped(*args)

    def test_alpha(self):
        x = np.asarray(
            [
                [n, c, -1 if c == 0 else 1, 1, i + n * 20 + 100 * c]
                for n in range(2)
                for c in range(3)
                for i in range(100)
            ]
        )
        d = performance(x, threshold(x))
        self.assertEqual(d["same"]["pin"], 0)
        self.assertEqual(d["wet-same"]["pin"], 7)
        self.assertEqual(d["random"]["located"], 100)
        # A single stricter noisy threshold also applies to clean inputs.
        self.assertEqual(d["center"]["located"], 87)
