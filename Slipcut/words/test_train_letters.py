import unittest

import numpy as np
import torch

from alphabet import symbols
from student import LetterNet, Settings, V, objective, targets
from train_letters import (
    accuracy,
    augment,
    batches,
    choose,
)


class Optimizer(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(8152)
        torch.set_num_threads(2)
        self.rng = np.random.default_rng(83872)

    def test_order(self):
        lengths = self.rng.integers(105, 850, 201)
        a = batches(lengths, 6900, 45)
        b = batches(lengths, 6900, 46)
        self.assertNotEqual(a, b)
        for ids in (a, b):
            self.assertEqual(sorted(j for r in ids for j in r), list(range(201)))
            self.assertTrue(all(len(r) * lengths[r].max() <= 6900 for r in ids))

    def test_quiet_after_padding(self):
        x = torch.randn(3, 18, 128)
        n = torch.tensor([7, 18, 4])
        live = torch.arange(18)[None, :] < n[:, None]
        y = augment(x, n)
        self.assertEqual(int(y[~live].count_nonzero()), 0)
        self.assertTrue(y[live].isfinite().all())
        self.assertFalse(torch.allclose(y[live], x[live]))

    def test_learnable(self):
        # Invented letter identity task with exact separators. No recordings.
        items = ["TRAY", "BAT", "A CAT", "BIRD", "A BAY", "DATA", "BART", "CART"]
        yt = targets(items)
        x = torch.zeros((8, 22, 128))
        z = torch.full((8, 22, V), -7.0)
        n = torch.tensor([22] * 8)
        for i, s in enumerate(items):
            codes = [0 for _ in range(22)]
            for k, y in enumerate(symbols(s)):
                codes[k * 4 + 1] = codes[k * 4 + 2] = y
            for j, k in enumerate(codes):
                z[i, j, k] = 0.0
                x[i, j, 2 * k : 2 * k + 2] = 4.0
        model = LetterNet(Settings(width=16, depth=2, dropout=0.0))
        opt = torch.optim.AdamW(model.parameters(), lr=0.009)
        for _ in range(45):
            opt.zero_grad()
            y = model(x, n)
            loss = objective(y, z, n, yt)
            loss.backward()
            opt.step()
        result = accuracy(items, y, n)
        self.assertLess(result["cer"], 0.12)

    def test_distinct(self):
        vals = [
            {"epoch": i, "cer": x, "wer": 0.5}
            for i, x in enumerate([0.6, 0.3, 0.2, 0.4])
        ]
        self.assertEqual(choose(vals)["epoch"], 2)
        with self.assertRaises(ValueError):
            choose([])
