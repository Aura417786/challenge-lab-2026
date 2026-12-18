import test from "node:test";
import assert from "node:assert/strict";
import { examine } from "../src/postmortem.mjs";
import { brief, home } from "../src/stock.mjs";
import { loft } from "../src/loft.mjs";
import { solve } from "../src/planner.mjs";

test("saved evidence stays distinct from both live catalogs", () => {
  for (const id of ["B-01", "F-01", "G-02"]) {
    const r = examine(id);
    assert.deepEqual(
      r.kit.map((x) => x.id),
      ["E-01", id, "G-01", "H-01"],
    );
    for (const row of r.kit) {
      const original = [...home, ...loft].find((x) => x.id === row.id);
      for (const key of Object.keys(row)) assert.equal(row[key], original[key]);
      assert.notEqual(row, original);
    }
    assert.ok(!("w" in r.kit[0]));
    r.kit[0].fee = 1;
    assert.equal(examine(id).kit[0].fee, 12);
  }
  assert.throws(() => examine("F-02"));
});
test("a cheaper lamp exists but loses a period match", () => {
  for (const [id, total, match] of [
    ["B-01", 49, 4],
    ["F-01", 39, 3],
  ]) {
    const r = examine(id);
    assert.deepEqual(r.missing, []);
    assert.equal(total, r.total);
    assert.equal(match, r.matches);
    const pins = Object.fromEntries(r.kit.map((x) => [x.role, x.id]));
    const p = solve([...home, ...loft], { ...brief, cap: 50, pins });
    assert.ok(p.ok);
    assert.equal(p.best.cost, total);
    assert.equal(p.best.match, match);
  }
});
test("a second phone does not fill a lamp slot, regardless of its fee", () => {
  const r = examine("G-02");
  assert.deepEqual(r.missing, ["light"]);
  assert.equal(r.total, 37);
  assert.equal(r.claim, 38);
  assert.equal(r.kit.filter((x) => x.role === "phone").length, 2);
  assert.equal(examine("F-01").claim, 41);
});
