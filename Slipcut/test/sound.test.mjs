import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, scoreFrames, waveBins, downmix } from "../src/features.mjs";
test("all silent frames are finite and acoustic features are reproducible", () => {
  const x = extract(new Float32Array(3200));
  assert.equal(x.length, 10);
  assert.ok(x.flat().every(Number.isFinite));
  const utterance = Float32Array.from(
    { length: 32_000 },
    (_, i) => Math.sin(i * 0.3) * 0.6,
  );
  const z = extract(utterance);
  assert.equal(z.length, 100);
  assert.equal(z[0].length, x[0].length);
  assert.ok(z.flat().every(Number.isFinite));
  assert.ok(z[0][0] > x[0][0]);
});
test("equal channel mix and fold-down into 16 kHz", () => {
  const z = downmix(
    [new Float32Array(48000).fill(0.2), new Float32Array(48000).fill(0.6)],
    48000,
  );
  assert.equal(z.length, 16000);
  assert.ok(Math.abs(z[1234] - 0.4) < 1e-6);
  const q = downmix([new Float32Array(22050).fill(0.4)], 22050);
  assert.ok(q.every((x) => Math.abs(x - 0.4) < 1e-6));
  assert.equal(q.length, 16000);
  assert.equal(downmix([new Float32Array(8000)], 8000).length, 16000);
  assert.throws(() => downmix([], 44100));
});
test("tree evaluation branches and returns bounded scores", () => {
  const tree = {
    bias: 0,
    trees: [
      [
        [0, 0.5, 1, 2, 0],
        [-2, -2, -1, -1, -6],
        [-2, -2, -1, -1, 6],
      ],
    ],
  };
  const q = scoreFrames([[0], [1]], tree);
  assert.ok(q[0] < 0.01 && q[1] > 0.99);
});
test("preview never drops the final sample", () => {
  const z = new Float32Array(641);
  z[640] = -0.74;
  const a = waveBins(z, 15);
  assert.equal(a.length, 15);
  assert.equal(a[14], Math.abs(z[640]));
});
