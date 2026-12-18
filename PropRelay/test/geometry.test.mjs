import test from "node:test";
import assert from "node:assert/strict";
import { arrange, validate } from "../src/geometry.mjs";

const crate = (id, w, d, turn = true) => ({ id, w, d, turn });
const van = (w, d) => ({ w, d });
test("total floor area alone is insufficient", () => {
  const cases = [crate("L", 61, 61), crate("R", 61, 61)];
  assert.ok(cases.reduce((sum, c) => sum + c.w * c.d, 0) < 10000);
  assert.equal(arrange(cases, van(100, 100)), null);
});
test("zero clearance along a shared edge is valid, orientation lock is respected", () => {
  const data = [crate("long", 5, 2, false), crate("small", 2, 2)];
  assert.equal(arrange(data, van(4, 5)), null);
  data[0].turn = true;
  const layout = arrange(data, van(4, 5));
  assert.equal(validate(data, van(4, 5), layout), true);
  assert.equal(layout.find((r) => r.id === "long").rotated, true);
});
test("independent verifier rejects overlap, missing boxes and malformed coordinates", () => {
  const a = [crate(1, 3, 2), crate(2, 2, 3)];
  const v = van(4, 5),
    p = arrange(a, v);
  assert.equal(validate(a, v, p), true);
  for (const wrong of [
    p.slice(1),
    p.map((r) => ({ ...r, x: 0, y: 0 })),
    p.map((r) => ({ ...r, id: 1 })),
    p.map((r) => ({ ...r, x: NaN })),
    p.map((r) => ({ ...r, w: r.w + 0.5 })),
  ])
    assert.equal(validate(a, v, wrong), false);
});
// Exhaustive independent occupancy bitmap. Only used on tiny integer boards.
function brute(items, box) {
  const occupied = new Uint8Array(box.w * box.d);
  function tryOne(i) {
    if (i === items.length) return true;
    const { w: a, d: b, turn } = items[i];
    for (const [w, d] of turn
      ? [
          [a, b],
          [b, a],
        ]
      : [[a, b]]) {
      for (let x = 0; x + w <= box.w; x++)
        for (let y = 0; y + d <= box.d; y++) {
          const cells = [];
          for (let j = y; j < y + d; j++)
            for (let k = x; k < x + w; k++) cells.push(j * box.w + k);
          if (cells.some((t) => occupied[t])) continue;
          for (const t of cells) occupied[t] = 1;
          if (tryOne(i + 1)) return true;
          for (const t of cells) occupied[t] = 0;
        }
    }
    return false;
  }
  return tryOne(0);
}
export function challenge(n = 1000, seed = 27377) {
  let ok = 0,
    bad = 0,
    areaTrap = 0;
  const rng = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * limit);
  };
  for (let i = 0; i < n; i++) {
    const floor = van(3 + rng(5), 3 + rng(5));
    const boxes = Array.from({ length: 2 + rng(3) }, (_, i) =>
      crate(i, 1 + rng(5), 1 + rng(5), rng(5) !== 0),
    );
    const layout = arrange(boxes, floor);
    const answer = brute(boxes, floor);
    assert.equal(
      Boolean(layout),
      answer,
      JSON.stringify([floor, boxes, layout]),
    );
    if (answer) {
      ok++;
      assert.ok(validate(boxes, floor, layout));
    } else {
      bad++;
      if (boxes.reduce((s, b) => s + b.w * b.d, 0) <= floor.w * floor.d)
        areaTrap++;
    }
  }
  return { n, ok, bad, areaTrap };
}
test("exact solver and exhaustive bitmap agree", () => challenge());
