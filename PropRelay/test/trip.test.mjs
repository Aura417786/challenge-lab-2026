import test from "node:test";
import assert from "node:assert/strict";
import { Desk, MemoryBook, verifyReceipt } from "../src/desk.mjs";
import { trips, solve, parseBrief } from "../src/planner.mjs";
import { home, brief } from "../src/stock.mjs";
import { loft } from "../src/loft.mjs";
const catalog = [...home, ...loft];
test("the second dollar on the detour replaces a lamp and eliminates the pickup", () => {
  const parts = trips(catalog, { ...brief, cap: 50 });
  assert.deepEqual(
    parts.ranges.map((r) => [r.start, r.end, r.best.stops, r.best.match]),
    [
      [0, 1, 2, 4],
      [2, 30, 1, 3],
    ],
  );
  assert.equal(parts.points[1].cost, 50);
  assert.equal(parts.points[2].cost, 39);
  assert.equal(parts.points[2].travel, 0);
  for (const extra of [-1, 0.1, 31, "3", null])
    assert.throws(() => parseBrief({ ...brief, extra }));
});
test("the displayed price curve agrees with independent full searches at every point", () => {
  for (const goal of ["style", "cost", "light"])
    for (const profile of [
      { cap: 50 },
      { cap: 85, pins: { light: "B-01" } },
      { cap: 32 },
    ]) {
      const q = { ...brief, ...profile, goal },
        curve = trips(catalog, q);
      assert.equal(curve.points.length, 31);
      for (const [extra, best] of curve.points.entries()) {
        const direct = solve(catalog, { ...q, extra });
        assert.equal(best?.codes, direct.best?.codes);
        assert.equal(best?.cost, direct.best?.cost);
        if (best) assert.equal(best.cost, best.base + (best.stops - 1) * extra);
      }
    }
});
test("receipts include the real overhead and reject edits", async () => {
  const d = new Desk(new MemoryBook());
  d.attach(loft);
  d.adjust({ cap: 50, extra: 1 });
  assert.equal(d.preview().travel, 1);
  let saved;
  const v = await d.propose((row) => {
    saved = row;
    return true;
  });
  assert.ok(v.ok);
  assert.equal(saved.cost, 50);
  assert.equal(saved.travel, 1);
  assert.equal(await verifyReceipt(saved), true);
  assert.equal(await verifyReceipt({ ...saved, extra: 2 }), false);
});
