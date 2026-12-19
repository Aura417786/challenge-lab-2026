import unittest
from types import SimpleNamespace as Entry

import numpy as np
from challenge import alter, arrange, assign, check_sources, noisy


def fixture():
    text = [
        "AN OLD TICKET FOR A FERRY",
        "SHE HEARD A SONG IN THE PARK",
        "SOMEBODY KNOCKED ON THE DOOR",
        "THEY WALKED ACROSS THE OLD GREEN",
        "AFTER THE SIGNAL PLEASE LEAVE",
        "HE HEARD A SOUND FAR AWAY",
    ]
    return [
        Entry(text=x, reader="21", key=str(i), audio=np.zeros(42001 + i, dtype="f4"))
        for i, x in enumerate(text)
    ]


class Trial(unittest.TestCase):
    def test_involutions(self):
        a = fixture()
        for f in [False, True]:
            x = assign(a, one=f)
            self.assertEqual(set(x), set(range(6)))
            self.assertTrue(all(x[x[i]] == i for i in range(6)))
            self.assertEqual(sum(i != j for i, j in enumerate(x)), 2 if f else 6)
        with self.assertRaises(ValueError):
            assign(a[:5])
        a[1].reader = "7"
        with self.assertRaises(ValueError):
            assign(a)

    def test_difficult(self):
        a = fixture()
        for i, j in enumerate(assign(a)):
            replace, splice = alter(a[i].text, a[j].text)
            self.assertEqual(
                sum(
                    c != b
                    for c, b in zip(replace.split(), a[i].text.split(), strict=True)
                ),
                1,
            )
            self.assertNotEqual(splice, a[i].text)
            self.assertTrue(splice.startswith(a[i].text.split()[0] + " "))
        meta, audio = arrange(a)
        self.assertEqual(len(meta), 6)
        self.assertEqual(audio.shape, (2, sum(len(t.audio) for t in a)))
        self.assertEqual(meta[0]["n"], 42001)

    def test_corruption_deterministic(self):
        s = np.random.default_rng(35).normal(scale=0.1, size=64000).astype("f4")
        o = noisy(s, "5")
        self.assertAlmostEqual(
            10 * np.log10(np.var(s) / np.mean((o - s) ** 2)), 12.0, places=2
        )
        self.assertTrue(np.array_equal(o, noisy(s, "5")))
        self.assertFalse(np.array_equal(o, noisy(s, "7")))

    def test_independence(self):
        check_sources({"74", "53"}, {"51", "64"}, {"21"})
        for data in [
            ({"74"}, {"74"}, {"21"}),
            ({"74"}, {"53"}, {"53"}),
            ({"74"}, {"51"}, {"74"}),
            ({"74"}, set(), {"23"}),
        ]:
            with self.assertRaises(ValueError):
                check_sources(*data)
