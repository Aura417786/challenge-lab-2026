import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, summarize } from "../src/protocol.mjs";
test("randomized block order and paired content classes, with no sample overlap", () => {
  const order = new Set();
  for (let i = 0; i < 2000; i++) {
    const rows = schedule(i);
    order.add(rows[0].assisted);
    assert.equal(rows.length, 12);
    assert.equal(rows[0].assisted, !rows[6].assisted);
    assert.equal(new Set(rows.map((r) => r.seed)).size, 12);
    for (const mode of [true, false]) {
      const side = rows.filter((t) => t.assisted === mode);
      assert.equal(side.length, 6);
      for (const kind of ["dot", "sign", "square"]) {
        const k = side.filter((r) => r.kind === kind);
        assert.equal(k.length, 2);
        assert.notEqual(k[0].changed, k[1].changed);
        assert.equal(k[0].camera, k[1].camera);
      }
    }
  }
  assert.equal(order.size, 2);
});
test("errors and times stay separate", () => {
  const d = summarize([
    { assisted: true, changed: true, ms: 500, correct: false },
    { assisted: true, changed: false, correct: false, ms: 2100, away: true },
  ]);
  assert.deepEqual(d[1], {
    assisted: true,
    n: 2,
    correct: 0,
    missed: 1,
    falseAlarm: 1,
    medianSeconds: 1.3,
    totalSeconds: 2.6,
    interrupted: 1,
  });
});
