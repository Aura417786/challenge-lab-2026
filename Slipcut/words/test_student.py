import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import torch

from student import (
    LetterNet,
    Settings,
    build_pack,
    decode_pack,
    objective,
    open_model,
    save_model,
    targets,
)


class Model(unittest.TestCase):
    def setUp(self):
        torch.set_num_threads(2)
        torch.manual_seed(44)
        self.cfg = Settings(width=32, depth=2)
        self.net = LetterNet(self.cfg).eval()
        self.x = torch.randn(3, 23, 128)
        self.lens = torch.tensor([16, 23, 20])
        for r, z in zip(self.x, self.lens, strict=True):
            r[int(z) :] = 0

    def test_unpadded(self):
        with torch.no_grad():
            y = self.net(self.x, self.lens)
            self.assertEqual(y.shape, (3, 23, 29))
            for i, n in enumerate(self.lens):
                one = self.net(self.x[i : i + 1, :n], self.lens[i : i + 1])
                torch.testing.assert_close(y[i, :n], one[0], rtol=1e-5, atol=1e-5)
        with self.assertRaises(ValueError):
            Settings(width=15)
        with self.assertRaises(ValueError):
            Settings(depth=0)

    def test_offsets(self):
        s = targets(["TWO", "TT", "HOT"])
        self.assertEqual(len(s[0]), 8)
        y = self.net(self.x, self.lens)
        t = torch.randn_like(y)
        a = objective(y, t, self.lens, s)
        self.assertGreater(a.item(), 0.1)
        b = y.detach().clone()
        b[0, 16:] = 982.0
        self.assertAlmostEqual(a.item(), objective(b, t, self.lens, s).item(), places=5)
        a.backward()
        self.assertTrue(
            all(
                v.grad is not None and v.grad.isfinite().all()
                for v in self.net.parameters()
            )
        )

    def test_between_layers(self):
        self.assertEqual(len(self.net.listen), self.cfg.depth)
        for layer in self.net.listen:
            self.assertEqual(layer.num_layers, 1)
            self.assertEqual(layer.dropout, 0.0)
        self.assertEqual(self.net.between.p, self.cfg.dropout)
        masks = []
        hook = self.net.between.register_forward_hook(
            lambda m, x, y: masks.append((x[0].clone(), y.clone()))
        )
        self.net.train()
        v = self.net(self.x, self.lens)
        v.square().mean().backward()
        self.assertEqual(len(masks), 1)
        x, y = masks[0]
        self.assertTrue(torch.any((x != 0) & (y == 0)))
        self.net.eval()
        masks.clear()
        self.net(self.x, self.lens)
        hook.remove()
        self.assertTrue(all(torch.equal(x, y) for x, y in masks))

    def test_quantized(self):
        m = build_pack(self.net)
        n = decode_pack(m)
        y = self.net(self.x, self.lens)
        z = n(self.x, self.lens)
        self.assertLess((y - z).abs().mean().item(), 0.022)
        with self.assertRaises(ValueError):
            decode_pack(b"SLIP" + m[4:-4])
        with self.assertRaises(ValueError):
            decode_pack(m + b"a")

    def test_reload(self):
        with TemporaryDirectory() as tmp:
            file = Path(tmp) / "e.safetensors"
            sig = save_model(self.net, file)
            f = open_model(file, sig).eval()
            with self.assertRaises(ValueError):
                open_model(file, "6" * 64)
            torch.testing.assert_close(
                f(self.x, self.lens), self.net(self.x, self.lens), atol=0, rtol=0
            )

    def test_budget(self):
        with self.assertRaises(ValueError):
            targets([""])
        with self.assertRaises(ValueError):
            targets(["two words"])
        with self.assertRaises(ValueError):
            self.net(self.x, torch.tensor([0, 5, 23]))
        with self.assertRaises(ValueError):
            self.net(self.x, torch.tensor([6, 24, 20]))
        with self.assertRaises(ValueError):
            self.net(self.x[:, :, :100], self.lens)
