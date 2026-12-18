import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { audit, summary, pairs, metrics, ordinal } from "../src/study.mjs";
const study = JSON.parse(
  readFileSync(new URL("../replay.json", import.meta.url)),
);
test("a replay remains independently auditable", () => {
  const n = audit(study);
  assert.equal(n.trials, 72);
  assert.equal(n.pairs, 36);
  assert.equal(n.models, 96);
  assert.equal(n.timeouts, 48);
  assert.throws(() => audit({ ...study, trials: study.trials.slice(1) }));
});
test("a success receipt can hide an incorrect ledger", () => {
  const group = pairs(study, "after");
  assert.equal(group.length, 12);
  for (const [old, now] of group) {
    assert.equal(old.total, 2 * old.copies);
    assert.equal(now.total, now.copies);
    assert(!old.spans[0].failed);
    assert.equal(metrics(old).calls, 2);
    assert.equal(metrics(now).calls, 1);
  }
  assert.equal(summary(group, 0).debits, 416);
  assert.equal(summary(group, 1).debits, 208);
  assert.equal(summary(group, 1).tokens, 782);
  assert.equal(ordinal(11), "12");
});
test("same prompt and intent but different tools before and after commit", () => {
  const after = pairs(study, "after")[0][1];
  const before = pairs(study, "before")[0][1];
  assert.equal(before.request, after.request);
  assert.deepEqual(
    before.spans.slice(1).map((s) => s.name),
    ["qwen35", "reserve", "lookup", "reserve"],
  );
  assert.deepEqual(
    after.spans.slice(1).map((s) => s.name),
    ["qwen35", "reserve", "lookup"],
  );
  assert.equal(
    new Set(before.spans.filter((a) => a.key).map((a) => a.key)).size,
    1,
  );
});
test("a tampered or re-parented trace is rejected", () => {
  const broken = structuredClone(study);
  broken.trials[0].spans[1].parent = "wrong";
  assert.throws(() => audit(broken));
  const missing = structuredClone(study);
  missing.trials[0].tokens++;
  assert.throws(() => audit(missing));
});
test("a healthy control carries no model overhead", () => {
  const both = pairs(study, "none");
  assert.equal(summary(both, 0).tokens, summary(both, 1).tokens);
  assert.equal(summary(both, 0).correct, 12);
});
