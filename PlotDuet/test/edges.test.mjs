import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSeries as parse, at, events } from "../src/curves.mjs";
test("Observed ties, long plateaus and touch-and-return are distinct", () => {
  const a = parse("x,a,b\n0,1,2\n1,2,2\n2,3,3\n3,4,3\n4,2,2\n5,5,2");
  const e = events(a);
  assert.deepEqual(
    e.map((s) => [s.kind, s.x, s.until, s.observed, s.after]),
    [
      ["cross", 1, 2, true, 1],
      ["touch", 4, 4, true, 1],
    ],
  );
});
test("Do not announce a change in the lead across missing data", () => {
  const a = parse("x,a,b\n0,1,2\n1,2,2\n2,,3\n3,4,3\n4,5,2");
  assert.deepEqual(at(a, 2.5), [null, 3]);
  assert.deepEqual(
    events(a).map((s) => s.kind),
    ["tie"],
  );
});
test("Reject malformed, unlabelled, duplicated or unsorted data", () => {
  for (const s of [
    "x,A,A\n0,1,0\n1,3,4",
    "x,A,B\n1,2,2\n0,1,4",
    "x,A,B\n0,2,2\n0,2,1",
    "x,A,B\n0,3,1\n1,DOG,4",
    "x,A,B\n1,,1\n2,,2",
  ])
    assert.throws(() => parse(s));
});
test("Official US generation series support one observed change of order each", () => {
  for (const [name, start] of [
    ["grid", 2015],
    ["renewables", 2018],
  ]) {
    const a = parse(
      readFileSync(
        new URL("../data/" + name + ".csv", import.meta.url),
        "utf8",
      ),
    );
    assert.equal(a.rows.length, 26);
    assert.deepEqual(
      events(a).map((q) => [q.left, q.right, q.observed]),
      [[start, start + 1, false]],
    );
  }
});
