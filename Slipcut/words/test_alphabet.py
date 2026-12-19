import io
import unittest

import numpy as np
import soundfile as sf
from alphabet import (
    ALPHABET,
    BLANK,
    STAGES,
    Frame,
    analyze,
    check_audio,
    decode,
    frames,
    standard,
    symbols,
    transcript,
    wordcount,
)


class AudioRules(unittest.TestCase):
    def setUp(self):
        self.tone = (0.24 * np.cos(np.arange(16000) * np.pi * 0.148)).astype("f4")

    def test_samples(self):
        self.assertEqual(frames(16000), 49)
        self.assertEqual(frames(720), 2)
        self.assertEqual(frames(400), 1)
        for t in (
            self.tone,
            self.tone[:720],
            self.tone[:400],
            self.tone[:6780],
            np.zeros(5000),
        ):
            h = analyze(t)
            self.assertEqual(h.shape, (frames(len(t)), 128))
            self.assertTrue(np.isfinite(h).all())
            self.assertEqual(h.dtype, np.float32)
        with self.assertRaises(ValueError):
            analyze(self.tone[:200])

    def test_invariant(self):
        x = analyze(self.tone)
        y = analyze(self.tone * 0.45 + 0.013)
        self.assertLess(np.abs(x - y).mean(), 0.004)
        self.assertLess(np.abs(x - y).max(), 0.06)
        silence = analyze(np.zeros(16000, dtype="f4"))
        self.assertLess(np.ptp(silence), 0.0002)

    def test_shape(self):
        for t in (np.ones((2, 2)), np.full(800, np.nan), np.array([])):
            with self.assertRaises(ValueError):
                standard(t)
        with self.assertRaises(ValueError):
            frames(-9)

    def test_symbol_roundtrip(self):
        self.assertEqual(len(ALPHABET), 29)
        self.assertEqual(len(STAGES), 29)
        self.assertEqual(len(set(STAGES)), 29)
        self.assertEqual(BLANK, 0)
        for text in ("HI THERE", "THE DOG'S LIFE", "BOO"):
            codes = symbols(text)
            self.assertEqual(
                decode([c for code in codes for c in [0, code, code]]), text
            )
        self.assertEqual(transcript(" I can't.  Hello—friend."), "I CAN'T HELLO FRIEND")
        self.assertEqual(wordcount("AT NOON"), 2)
        with self.assertRaises(ValueError):
            symbols("A 3")
        with self.assertRaises(ValueError):
            symbols("日本語")

    def test_nodata_or_mislabel(self):
        for sr in (8000, 16000):
            inp = io.BytesIO()
            sf.write(inp, self.tone, sr, format="FLAC")
            row = Frame("196-122-0002", "196", "A new song.", inp.getvalue())
            if sr == 8000:
                with self.assertRaises(ValueError):
                    check_audio(row)
            else:
                self.assertEqual(check_audio(row).shape, (16000,))
                with self.assertRaises(ValueError):
                    check_audio(
                        Frame("196-122-0003", "44", "A new song.", inp.getvalue())
                    )


if __name__ == "__main__":
    unittest.main()
