import test from "node:test";
import assert from "node:assert/strict";
import { pair, execute, handoff, priority, tally } from "../src/queue.mjs";
const clips = (...names) => names.map((name) => ({ name, size: 25 }));
const names = clips(
  "Fair.mp4",
  "fair.srt",
  "Bonus.WAV",
  "bonus.vtt",
  "Bad.SRT",
  "bad.flac",
);
const clean = {
  kind: "aligned",
  flag: 0,
  skip: 0,
  pairs: 0,
  lines: 6,
  checked: 6,
  retries: 0,
  weak: 0,
  ms: 25,
  seconds: 20,
  processed: 6,
  indices: [],
  digest: "1".repeat(64),
};
test("match normalized stems and retain all ambiguous and missing groups", () => {
  const rows = pair(
    clips(
      "A.vtt",
      "a.wav",
      "Été.wav",
      "E\u0301te\u0301.srt",
      "b.wav",
      "b.mp3",
      "b.srt",
      "c.srt",
      "d.m4a",
      "e.ogg",
      "e.vtt",
      "e.srt",
    ),
  );
  assert.deepEqual(
    rows.map((r) => r.state),
    ["waiting", "waiting", "invalid", "invalid", "invalid", "invalid"],
  );
  assert.equal(rows[0].media.name, "a.wav");
  assert.equal(rows[0].captions.name, "A.vtt");
  assert.match(rows[2].error, /multiple/i);
  assert.match(rows[3].error, /audio/i);
  assert.match(rows[4].error, /caption/i);
  assert.equal(rows[2].media, undefined);
});
test("no guesses, path names or oversized batches", () => {
  for (const bad of [
    ["../x.wav"],
    [".wav"],
    ["B\u202e.srt"],
    ["a\u0000.srt"],
    [],
    Array.from({ length: 25 }, (_, i) => i + ".wav"),
  ])
    assert.throws(() => pair(clips(...bad)));
  assert.throws(() =>
    pair([
      { name: "big.wav", size: 49000000 },
      { name: "big.srt", size: 10 },
    ]),
  );
  assert.throws(() => pair([{ name: "big.srt", size: 1800000 }]));
  assert.throws(() =>
    pair(
      Array.from({ length: 7 }, (_, i) => ({
        name: i + ".wav",
        size: 40000000,
      })),
    ),
  );
  assert.equal(pair(clips("wrong.zip"))[0].state, "invalid");
});
test("work is serialized, malformed files isolated, handoff omits file names, hashes, notes and supplied text", async () => {
  const q = pair(names);
  let running = 0,
    peak = 0;
  const signal = new AbortController().signal;
  await execute(
    q,
    async (r) => {
      running++;
      peak = Math.max(running, peak);
      await Promise.resolve();
      running--;
      if (r.slot === 2) throw Error("Private name in an error");
      return {
        ...clean,
        text: "Private text",
        ignored: "Private field",
        digest: "d".repeat(64),
      };
    },
    signal,
  );
  assert.deepEqual(tally(q), {
    total: 3,
    pending: 0,
    done: 2,
    invalid: 0,
    failed: 1,
    urgent: 0,
  });
  assert.equal(peak, 1);
  assert.equal(q[1].state, "failed");
  assert.ok(!q[1].error.includes("Private"));
  const share = JSON.stringify(handoff(q));
  for (const s of ["Private", "Fair", "Bonus", "bad", "flac", "d".repeat(12)])
    assert.ok(!share.includes(s));
  assert.match(share, /aligned/);
});
test("cancel preserves earlier work and discards a late worker result, resume skips completed pairs", async () => {
  const rows = pair(names),
    stop = new AbortController(),
    calls = [];
  await execute(
    rows,
    async (r) => {
      calls.push(r.slot);
      if (r.slot === 2) stop.abort();
      return clean;
    },
    stop.signal,
  );
  assert.deepEqual(
    rows.map((r) => r.state),
    ["done", "waiting", "waiting"],
  );
  assert.equal(rows[1].result, undefined);
  await execute(
    rows,
    async (r) => {
      calls.push(r.slot);
      return clean;
    },
    new AbortController().signal,
  );
  assert.deepEqual(calls, [1, 2, 2, 3]);
});
test("hints ask for attention without approving or inferring correctness", () => {
  assert.deepEqual(
    [
      { ...clean, kind: "hold" },
      { ...clean, flag: 2, pairs: 1 },
      { ...clean, kind: "cut" },
      { ...clean, skip: 1 },
      clean,
    ].map(priority),
    ["timing hold", "check words", "timing edit", "incomplete", "listen"],
  );
});
test("an in-flight job cannot be started twice", async () => {
  const rows = pair(names);
  let end;
  const task = new Promise((yes) => (end = yes));
  const s = new AbortController();
  const run = execute(rows, () => task, s.signal);
  await assert.rejects(() => execute(rows, async () => clean, s.signal));
  s.abort();
  end(clean);
  await run;
  assert.equal(rows[0].state, "waiting");
});
