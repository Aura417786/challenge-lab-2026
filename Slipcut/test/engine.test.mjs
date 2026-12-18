import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, apply, changeTime, measure } from "../src/engine.mjs";
import { validate } from "../src/captions.mjs";
const ranges = [
  [1500, 2460],
  [2980, 4600],
  [5920, 7300],
  [8160, 9060],
  [10640, 13000],
  [13420, 14800],
  [16240, 18160],
  [18680, 20160],
  [21800, 23660],
  [24260, 26800],
];
const duration = 30000;
const ref = ranges.map(([start, end], i) => ({ start, end, text: "Cue " + i }));
const prob = Float32Array.from({ length: duration / 20 }, (_, t) =>
  ranges.some(([a, b]) => t * 20 >= a && t * 20 < b) ? 0.97 : 0.01,
);
for (const [name, offset] of [
  ["aligned", () => 0],
  ["offset", () => 1400],
  ["drift", (i, t) => Math.round(0.045 * t + 260)],
  ["cut", (i) => (i < 5 ? 640 : 2020)],
]) {
  test("detect " + name + " without a transcript", () => {
    const cues = ref.map((r, i) => ({
      ...r,
      start: r.start + offset(i, r.start),
      end: r.end + offset(i, r.end),
    }));
    const result = analyze({ cues, prob, duration });
    assert.equal(result.kind, name);
    const changed = apply(cues, result, duration);
    assert(validate(changed, duration, cues).ok);
    assert.ok(result.after > 0.91);
    for (const [i, row] of changed.entries()) {
      assert.ok(Math.abs(row.start - ref[i].start) < 95, JSON.stringify(row));
      assert.ok(Math.abs(row.end - ref[i].end) < 95);
    }
    assert.equal(result.after, measure(changed, prob));
  });
}
test("ambiguous or empty evidence cannot be approved", () => {
  for (const fill of [0, 0.5, 1]) {
    const result = analyze({
      cues: ref,
      prob: new Float32Array(1500).fill(fill),
      duration,
    });
    assert.equal(result.kind, "hold");
    assert.throws(() => apply(ref, result, duration));
  }
  const short = analyze({ cues: ref.slice(0, 2), prob, duration });
  assert.equal(short.kind, "hold");
});
test("review can protect user edits and reject an overlap", () => {
  const altered = changeTime(ref, 0, 1600, 2200, duration);
  assert.equal(ref[0].start, 1500);
  assert.equal(altered[0].start, 1600);
  assert.throws(() => changeTime(ref, 0, 1480, 3000, duration));
  assert.throws(() => changeTime(ref, 7, 1800, 1500, duration));
});
