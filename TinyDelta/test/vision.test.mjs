import test from "node:test";
import assert from "node:assert/strict";
import { W, H, scan } from "../src/scan.mjs";
import { project, fit } from "../src/align.mjs";
import { describe, baseline } from "../src/measure.mjs";

function page({
  dx = 0,
  dy = 0,
  plus = false,
  empty = false,
  marked = false,
} = {}) {
  const image = new Uint8ClampedArray(W * H * 4).fill(255);
  const box = (x, y, w, h, col = [24, 31, 49]) => {
    for (let j = y + dy; j < y + h + dy; j++)
      for (let i = x + dx; i < x + w + dx; i++) image.set(col, 4 * (j * W + i));
  };
  if (!empty) {
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 5; i++) {
        const x = 50 + i * 94 + ((j * 13 * i + 7) % 18),
          y = 55 + j * 41;
        box(x, y, 26 + ((i + j * 7) % 42), 3);
        box(x + i * 3, y + 7, 5 + (j % 13), 5);
        box(x + 38, y - 6, 4, 17);
      }
    box(262, 364, 23, 3);
    if (plus) box(272, 354, 3, 22);
    if (marked) box(210, 392, 29, 9, [236, 155, 13]);
  }
  return scan(image, W, H);
}
test("a translation is aligned without consuming the extra stroke", () => {
  const a = page(),
    b = page({ dx: 11, dy: -7, plus: true }),
    move = fit(a, b);
  for (const [x, y] of [
    [64, 69],
    [350, 662],
    [526, 745],
  ]) {
    const z = project(move, x, y);
    assert.ok(
      Math.hypot(z[0] - x - 11, z[1] - y + 7) < 0.55,
      JSON.stringify(move),
    );
  }
  const compare = describe(a, b, move);
  assert.ok(compare.hot.length);
  const r = compare.hot[0];
  assert.ok(Math.hypot(r.x - 273, r.y - 365) < 26, JSON.stringify(r));
  assert.ok(compare.features.peak > 0);
});
test("a blank comparison, a repeated scan and a mark produce finite evidence", () => {
  const a = page(),
    zero = page({ empty: true });
  for (const input of [zero, a, page({ marked: true })]) {
    const out = describe(a, input, fit(a, input));
    assert.ok(Object.values(out.features).every(Number.isFinite));
  }
  assert.equal(describe(a, a, fit(a, a)).features.residual, 0);
  assert.equal(describe(zero, zero, fit(zero, zero)).features.texture, 0);
  assert.equal(baseline(a, page({ plus: true })), true);
});
test("shape, byte length and input type are checked before accessing a buffer", () => {
  assert.throws(() => scan(new Uint8Array(17), W, H));
  assert.throws(() => scan("image", W, H));
  assert.throws(() => scan(new Uint8Array(16), 2, 2));
});
