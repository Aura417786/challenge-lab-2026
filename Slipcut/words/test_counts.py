import json
from unittest import TestCase

from counts import expand, project, verify
from tradeoff import COLS, evaluate


class ProjectTests(TestCase):
    def make(self):
        size = 12
        base = [
            dict(samples=16000 * 4, letters=33, other=29, edits=5, name="UNWANTED")
            for _ in range(size)
        ]
        decisions = {
            k: [
                dict(state="flag", expected=i ^ 1, partner=i ^ 1, text="UNWANTED")
                for i in range(size)
            ]
            for k in COLS
        }
        group = dict(mode="simd", base=base, result=decisions, latencies=[29000] * 24)
        ref = dict(rule="fixed", model="model", engine={}, rate=10, threshold=0.3)
        raw = {
            **ref,
            "count": 40,
            "split": "test-clean",
            "used": ["UNWANTED"] * 40,
            "train": range(73),
            "dev": range(40),
            "results": [group] * 40,
        }
        return raw, ref

    def test_roundtrip(self):
        raw, ref = self.make()
        record = project(raw)
        self.assertNotIn("UNWANTED", json.dumps(record))
        score = evaluate(raw, ref)
        verify(record, score, ref)
        self.assertEqual(score, evaluate(expand(record), ref))
        record["rows"][2][-1][3][0][2] = None
        with self.assertRaises(ValueError):
            verify(record, score, ref)

    def test_missing(self):
        raw, _ = self.make()
        raw["results"].pop()
        with self.assertRaises(ValueError):
            project(raw)

    def test_filtered_fields(self):
        raw, _ = self.make()
        raw["results"][0]["base"][0]["samples"] = "UNWANTED"
        with self.assertRaises(ValueError):
            project(raw)
