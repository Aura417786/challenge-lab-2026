import unittest

import numpy as np
from mentor import (
    check_teacher,
    clamp_logits,
    compare,
    validate_output,
    windows,
)

from alphabet import ALPHABET, STAGES


class Targets(unittest.TestCase):
    def test_edits(self):
        self.assertEqual(compare("SEE A HAT", "SEE A CAT"), 1)
        self.assertEqual(compare("HI", ""), 2)
        self.assertEqual(compare([], []), 0)
        self.assertEqual(compare("APPLE", " P PL EA "), 5)

    def test_short_pad(self):
        n = [180, 217, 176, 183, 212, 221, 122, 121, 144, 170]
        a = windows(n, 800, 4)
        self.assertEqual(sorted(i for g in a for i in g), list(range(len(n))))
        for g in a:
            self.assertLessEqual(max(n[i] for i in g) * len(g), 800)
            self.assertLessEqual(max(n[i] for i in g), 1.05 * min(n[i] for i in g))
        with self.assertRaises(ValueError):
            windows([250], 230, 2)

    def test_vocab(self):
        good = {"<pad>": 0, "<s>": 1, "</s>": 2, "<unk>": 3}
        good.update({t: k for t, k in zip(ALPHABET[1:], STAGES[1:], strict=True)})
        check_teacher(good)
        good["W"] = good["Y"]
        with self.assertRaises(ValueError):
            check_teacher(good)

    def test_capped(self):
        x = np.arange(32 * 20).reshape(20, 32)
        a = clamp_logits(x)
        self.assertEqual(a.shape, (20, 29))
        self.assertEqual(a.dtype, np.float16)
        self.assertTrue(np.all(a[:-1] == a[1:]))
        self.assertEqual(a.max(), 0.0)
        with self.assertRaises(ValueError):
            clamp_logits(np.full((4, 32), np.nan))
        with self.assertRaises(ValueError):
            clamp_logits(np.ones((8, 29)))
        with self.assertRaises(ValueError):
            validate_output(a, 21)
        with self.assertRaises(ValueError):
            validate_output(a.astype("f4"), 20)
        validate_output(a, 20)
