import { parseSeries, events, at, nearest } from "../src/curves.mjs";
import test from "node:test";
import assert from "node:assert/strict";
test("Intersections respect irregular sampling and report inferred position", () => {
  const a = parseSeries("Time,Green,Violet\n0,1,7\n8,9,3\n10,7,5");
  const e = events(a);
  assert.equal(e.length, 1);
  assert.equal(e[0].x, 4);
  assert.equal(e[0].kind, "cross");
  assert.equal(e[0].after, 1);
  assert.equal(e[0].observed, false);
  assert.deepEqual(at(a, 4), [5, 5]);
  assert.equal(nearest(a, 5), 1);
});
