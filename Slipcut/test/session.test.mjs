import { test } from "node:test";
import assert from "node:assert/strict";
import { coordinate, Retryable, history, restore } from "../src/session.mjs";
const cues = [
  { start: 100, end: 440, text: "Intro" },
  { start: 980, end: 1850, text: "Part I" },
];
test("worker loss retries once from the acoustic checkpoint", async () => {
  const calls = [];
  const evaluate = async (type, data) => {
    calls.push(type);
    if (type === "listen") return { prob: [0.9, 0.1], wave: [0.5, 0.7] };
    assert.deepEqual(data.prob, [0.9, 0.1]);
    if (calls.length === 2) throw new Retryable("Lost worker");
    return { kind: "aligned", log: [], corrected: cues };
  };
  const out = await coordinate(
    { audio: new Float32Array(640), cues, duration: 40 },
    evaluate,
  );
  assert.deepEqual(calls, ["listen", "align", "align"]);
  assert.equal(out.retries, 1);
  assert.ok(out.log.some((t) => t.flag === "retry"));
});
test("do not retry invalid inputs or loop on repeated failure", async () => {
  let count = 0;
  await assert.rejects(
    coordinate({}, () => {
      count++;
      throw new Error("Bad media");
    }),
    /Bad media/,
  );
  assert.equal(count, 1);
  count = 0;
  await assert.rejects(
    coordinate({}, () => {
      count++;
      throw new Retryable("Timeout");
    }),
    /Timeout/,
  );
  assert.equal(count, 2);
});
test("an edit list is text free, bound to the source, and reversible", () => {
  const snapshot = history(cues, "fingerprint");
  assert.ok(!JSON.stringify(snapshot).includes("Intro"));
  assert.deepEqual(restore(snapshot, cues, "fingerprint", 2000), cues);
  assert.throws(() => restore(snapshot, cues, "different", 2000));
  snapshot.times[1][0] = 100;
  assert.throws(() => restore(snapshot, cues, "fingerprint", 2000));
});
test("tampered checkpoints and missing cues fail closed", () => {
  const snap = history(cues, "abc");
  for (const value of [
    null,
    {},
    { ...snap, times: [] },
    {
      ...snap,
      times: [
        [900, 1000],
        [1230, 80000],
      ],
    },
    { ...snap, format: "foreign" },
  ])
    assert.throws(() => restore(value, cues, "abc", 3000));
});
