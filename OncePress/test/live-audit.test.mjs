import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  auditCapture,
  decodeEvents,
  pairs,
  orderOf,
} from "../src/live-audit.mjs";
const tour = JSON.parse(readFileSync(new URL("../demo.json", import.meta.url)));
const clone = (x) => structuredClone(x);
test("fresh tour has five ordinary and eight control runs for one approval", () => {
  assert.equal(auditCapture(tour).calls, 15);
  assert.equal(orderOf(tour.setup, "before").length, 13);
  assert.equal(tour.rows.length, 13);
  assert.equal(
    tour.rows.filter((t) => t.condition === "before-busy").length,
    2,
  );
});
test("reject changes after export, out of order results and extra step IDs", () => {
  for (const edit of [
    (b) => (b.format = "injection"),
    (b) => (b.setup.pair = "toString"),
    (b) => (b.setup.order = 2),
    (b) => (b.setup.request += "<img>"),
    (b) => b.setup.expected.copies++,
    (b) => b.rows.splice(0, 1),
    (b) => (b.rows[3].spans[1].trace = b.rows[0].spans[0].trace),
    (b) => (b.rows[6].items[0].ink = "pink"),
    (b) => b.rows[1].number++,
    (b) => (b.rows[9].outcome = "ok"),
    (b) => (b.rows[7].spans[0].conversation = "bad"),
    (b) => b.complete.tokens++,
    (b) => b.complete.spans++,
    (b) => (b.complete.ended = "bad"),
    (b) => delete b.complete,
  ]) {
    const c = clone(tour);
    edit(c);
    assert.throws(() => auditCapture(c));
  }
});
function eventsFor(pair) {
  const meta = { ...tour.setup, pair, count: 2 };
  const events = [meta];
  let calls = 0,
    tokens = 0,
    spans = 0;
  pairs[pair].forEach((p, i) => {
    const row = {
      ...tour.rows.find((t) => t.policy === p && t.condition === "after"),
      number: i + 1,
    };
    events.push(
      { type: "begin", condition: "after", policy: p, number: i + 1 },
      { type: "result", row },
    );
    calls += row.plans.length;
    tokens += row.tokens;
    spans += row.spans.length;
  });
  events.push({
    ...tour.complete,
    traces: 2,
    modelCalls: calls,
    tokens,
    spans,
  });
  return events;
}
test("display every chronological prefix including a zero length response", () => {
  for (const p of Object.keys(pairs)) {
    const e = eventsFor(p);
    assert.equal(decodeEvents([]), null);
    for (let n = 1; n <= 6; n++) {
      const x = decodeEvents(e.slice(0, n));
      assert.equal(x.started, Math.min(2, Math.floor(n / 2)));
      assert.equal(x.book.rows.length, Math.min(2, Math.floor((n - 1) / 2)));
      if (n === 6) auditCapture(x.book);
      else assert.throws(() => auditCapture(x.book));
    }
    assert.throws(() => decodeEvents([e[0], e[2]]));
    assert.throws(() => decodeEvents(e.concat(e[5])));
    assert.throws(() => decodeEvents([e[0], e[1], { type: "failed" }]));
    assert.throws(() => decodeEvents([e[0], e[1], e[4]]));
  }
});
