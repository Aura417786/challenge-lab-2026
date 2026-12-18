import test from "node:test";
import assert from "node:assert/strict";
import { cohort } from "../lab/pilot.mjs";
import { schedule } from "../src/protocol.mjs";
function simulate(seed, interrupted = false) {
  return {
    protocol:
      "TinyDelta v1. Matched changes, randomized block order, 12 generated sheets.",
    seed,
    extra: "Do not copy any metadata",
    entries: schedule(seed).map((r, i) => ({
      sample: i + 1,
      assisted: r.assisted,
      block: r.block + 1,
      changed: r.changed,
      kind: r.kind,
      choiceChanged: r.assisted ? r.changed : false,
      correct: r.assisted || !r.changed,
      ms: r.assisted ? 1302 : 1773,
      away: interrupted && i === 3,
      advice: r.assisted ? "review" : null,
    })),
    stats: { fake: 100 },
  };
}
test("Paired differences are recomputed and output has no session metadata", () => {
  const result = cohort(
    Array.from({ length: 10 }, (_, i) => simulate(900 + i, i === 4)),
  );
  assert.equal(result.completed, 10);
  assert.equal(result.uninterrupted, 9);
  assert.equal(result.all.differences.missed.mean, -3);
  assert.equal(result.all.differences.medianMs.mean, -471);
  assert.deepEqual(result.all.differences.medianMs.interval, [-471, -471]);
  assert.equal(result.all.differences.missed.events.more, 0);
  assert.equal(result.all.differences.missed.events.fewer, 10);
  assert.ok(!/metadata|seed|extra|fake/.test(JSON.stringify(result)));
});
test("A duplicate export, label mismatch, corrupt time or false schedule is rejected", () => {
  assert.throws(() => cohort([]));
  const a = simulate(10021);
  assert.throws(() => cohort([a, a]));
  for (const patch of [
    { ms: 114 },
    { block: 2 },
    { correct: !a.entries[0].correct },
    { assisted: !a.entries[0].assisted },
    { kind: "swapped" },
  ]) {
    const b = structuredClone(a);
    Object.assign(b.entries[0], patch);
    assert.throws(() => cohort([b]));
  }
});
test("Do not manufacture an interval from a tiny pilot or empty clean subset", () => {
  const a = cohort([simulate(382, true)]);
  assert.equal(a.uninterrupted, 0);
  assert.equal(a.clean, null);
  assert.equal(a.all.differences.missed.interval, null);
});
