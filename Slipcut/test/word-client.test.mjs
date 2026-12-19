import test from "node:test";
import { equal, rejects, deepEqual } from "node:assert/strict";
import { request, analyze } from "../src/word-client.mjs";
const cues = [{ start: 0, end: 1300, text: "you heard that too" }],
  pcm = new Float32Array(26000);
const result = {
  mode: "js",
  ms: 32,
  rows: [{ state: "clear", partner: null, hits: 11, letters: 15 }],
};
function suite(events) {
  const history = { made: 0, terminated: 0, revoked: 0, progress: [] };
  const signal = new AbortController();
  const factory = () => {
    const run = events[history.made++];
    const worker = {
      postMessage(x) {
        equal(x.cues, cues);
        equal(x.pcm, pcm);
        queueMicrotask(() => run(worker, signal));
      },
      terminate() {
        history.terminated++;
      },
    };
    return {
      worker,
      dispose() {
        history.revoked++;
      },
    };
  };
  const call = () =>
    analyze(
      cues,
      pcm,
      signal.signal,
      (info) => history.progress.push(info),
      factory,
    );
  return { signal, history, call };
}
function ok(w) {
  w.onmessage({ data: { stage: "line", processed: 1 } });
  w.onmessage({ data: { stage: "done", result } });
}
function crash(w) {
  w.onerror({ preventDefault() {} });
}
test("an interrupted word pass restarts once and detaches both workers", async () => {
  const t = suite([crash, ok]);
  const p = await t.call();
  equal(p.record.rows[0].state, "clear");
  equal(p.attempt, 1);
  deepEqual(
    [t.history.made, t.history.terminated, t.history.revoked],
    [2, 2, 2],
  );
  equal(t.history.progress.at(-1).processed, 1);
});
test("cancel at a worker boundary discards a late reply without retry", async () => {
  const t = suite([
    (w, c) => {
      c.abort();
      ok(w);
    },
  ]);
  await rejects(t.call, /cancel/i);
  equal(t.history.terminated, 1);
  equal(t.history.made, 1);
  const b = suite([]);
  b.signal.abort();
  await rejects(b.call, /cancel/i);
  equal(b.history.made, 0);
});
test("bad result is never accepted as a valid review", async () => {
  const t = suite([
    (w) =>
      w.onmessage({
        data: { stage: "done", result: { ...result, rows: [] } },
      }),
  ]);
  await rejects(t.call);
  equal(t.history.made, 1);
  equal(t.history.revoked, 1);
  const r = suite([crash, crash, ok]);
  await rejects(r.call, /interrupt/i);
  equal(r.history.terminated, 2);
});
test("never echoes an error payload from the worker", async () => {
  const x = suite([
    (w) => w.onmessage({ data: { stage: "error", text: "PRIVATE" } }),
  ]);
  await rejects(x.call, (e) => !e.message.includes("PRIVATE"));
  equal(x.history.terminated, 1);
});
test("a hung worker is terminated and cleaned up", async () => {
  let count = 0;
  const make = () => ({
    worker: {
      postMessage() {},
      terminate() {
        count++;
      },
    },
    dispose() {
      count++;
    },
  });
  await rejects(
    request(cues, pcm, new AbortController().signal, () => {}, make, 4),
    /timed out/,
  );
  equal(count, 2);
});
