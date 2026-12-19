import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  auditTrials,
  cells,
  pick,
  rollup,
  policies,
  sequence,
} from "../src/recovery.mjs";
const experiment = JSON.parse(
  readFileSync(new URL("../isolation.json", import.meta.url)),
);
test("one independent debit ledger for each matched intervention", () => {
  const b = auditTrials(experiment);
  assert.equal(b.count, 250);
  assert.equal(b.chats, 330);
  assert.equal(b.approvals, 10);
  assert.deepEqual(b.expected, expected());
  for (const key of cells)
    for (const p of policies) {
      let report = rollup(
        experiment.trials.filter((t) => t.condition === key && t.policy === p),
      );
      assert.deepEqual(report, experiment.summary[key][p]);
    }
});
function expected() {
  return experiment.trials
    .filter((t) => t.policy === "replan" && t.condition === "none")
    .reduce((s, r) => s + r.expected.copies, 0);
}
test("event key, quota, writer position and receipt are checked independently", () => {
  for (const mutate of [
    (q) => q.trials.pop(),
    (q) => (q.trials[0].spans.at(-1).key = "stray"),
    (q) => (q.trials[0].spans.at(-1).parent = "abcdef"),
    (q) => (q.trials.find((r) => r.outcome === "busy").outcome = "returned"),
    (q) => (q.trials[2].slot = q.trials[3].slot),
    (q) => q.trials[1].total++,
    (q) => q.trials[0].tokens++,
    (q) => (q.trials[0].items[0].intent += "bad"),
    (q) => (q.trials[0].returnedItem = null),
    (q) => (q.trials.find((r) => r.condition === "after-busy").locked = false),
    (q) =>
      (q.trials.find((r) => r.condition === "before").expected.ink = "black"),
    (q) => q.summary.after.repeat.tokens++,
    (q) => (q.trials[16].case = 458),
    (q) => (q.trials[23].request = "inconsistent"),
    (q) => (q.trials[1].spans[1].conversation = "another"),
    (q) => (q.trials[0].spans[0].end = q.trials[0].spans[0].start - 1),
  ]) {
    const changed = structuredClone(experiment);
    mutate(changed);
    assert.throws(() => auditTrials(changed), undefined, mutate.toString());
  }
});
test("each display cell uses the selected order and keeps the same comparison", () => {
  for (const k of cells)
    for (let i = 0; i < 10; i++) {
      let a = pick(experiment, k, i);
      assert.deepEqual(
        a.map((r) => r.policy),
        policies,
      );
      assert.deepEqual(
        a.map((r) => r.slot),
        policies.map((p) => sequence(i, k).indexOf(p)),
      );
      assert(a.every((r) => r.condition === k && r.case === i));
    }
  assert.throws(() => pick(experiment, "invented", 0));
  assert.throws(() => pick(experiment, "after", 10));
});
test("paid order and returned receipt differ when another writer is active", () => {
  let after = pick(experiment, "after-busy", 0);
  let before = pick(experiment, "before-busy", 0);
  assert.equal(after[3].outcome, "busy");
  assert.equal(after[4].outcome, "returned");
  assert.equal(after[3].tickets, 1);
  assert.equal(after[4].tickets, 1);
  assert.equal(before[3].tickets, 0);
  assert.equal(before[4].outcome, "busy");
  assert.equal(before[4].tickets, 0);
});
