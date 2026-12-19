import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from reeldata import (
    fit_length,
    group_frames,
    load_block,
    make_record,
    orders,
    pack_groups,
    pick_transcript,
    stage,
)

from alphabet import frames


class Read(unittest.TestCase):
    def test_split_speakers_and_order(self):
        x = [
            (f"{i}-{2}-{j:04}", "A SIMPLE TEST FOR A TRIAL WITH MANY WORDS")
            for i in range(1, 51)
            for j in range(20)
        ]
        a = orders(x, "dev-clean", 6)
        b = orders(list(reversed(x)), "dev-clean", 6)
        self.assertEqual(a, b)
        self.assertEqual(len(a), 300)
        s = {stage(str(i), "dev-clean") for i in range(1, 51)}
        self.assertEqual(s, {"tune", "measure"})
        self.assertFalse({stage(str(i), "test-clean") for i in range(1, 51)} & s)
        with self.assertRaises(ValueError):
            stage("x", "test-clean")
        with self.assertRaises(ValueError):
            orders(x, "other", 2)

    def test_group(self):
        lengths = np.array([10, 13, 12, 40, 41, 27, 16, 11, 15, 20, 23])
        g = pack_groups(lengths, 60, 4)
        self.assertEqual(sorted(i for b in g for i in b), list(range(len(lengths))))
        for indexes in g:
            self.assertLessEqual(len(indexes) * max(lengths[indexes]), 60)
            self.assertLessEqual(len(indexes), 4)
        with self.assertRaises(ValueError):
            pack_groups([10, 76], 20, 4)
        with self.assertRaises(ValueError):
            pack_groups([0], 20, 4)

    def test_blocks(self):
        s = [
            make_record(
                f"2-1-{i}",
                "A SHORT RECORD",
                np.ones(16000 * (i + 2), dtype="f4"),
                "training",
            )
            for i in range(3)
        ]
        with TemporaryDirectory() as d:
            p = Path(d) / "s.npz"
            group_frames(p, s)
            t = load_block(p)
            self.assertEqual([item.text for item in t], [item.text for item in s])
            for a, b in zip(s, t, strict=True):
                self.assertEqual(b.x.dtype, np.float16)
                self.assertEqual(len(b.x), frames(len(b.audio)))
                np.testing.assert_array_equal(a.x, b.x)
                np.testing.assert_array_equal(a.audio, b.audio)
            with self.assertRaises(ValueError):
                group_frames(p, [s[0], s[0]])
            p.write_bytes(b"bad")
            with self.assertRaises(ValueError):
                load_block(p)

    def test_text(self):
        self.assertEqual(
            pick_transcript("46-17-03", "46-17-03 He WASN’T in a hurry."),
            "HE WASN'T IN A HURRY",
        )
        with self.assertRaises(ValueError):
            pick_transcript("46-17-04", "46-17-03 NO")
        with self.assertRaises(ValueError):
            make_record("2-1-0", "", np.zeros(1500), "training")
        self.assertFalse(fit_length(1800, "A LINE WITH 30 WORDS"))
