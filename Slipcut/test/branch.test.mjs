import { test } from "node:test";
import assert from "node:assert/strict";
import { coordinate } from "../src/session.mjs";
const cues = [0, 1, 2, 3].map((i) => ({
  text: "Tram",
  start: i * 1200,
  end: i * 1200 + 500,
}));
const prob = Float32Array.from({ length: 240 }, (_, i) =>
  i % 60 < 25 ? 0.99 : 0.01,
);
const audio = new Float32Array(76800);
const hold = {
  kind: "hold",
  reason: "Low contrast",
  before: 0.3,
  after: 0.3,
  corrected: cues,
  log: [],
};
const plan = {
  kind: "offset",
  before: 0.5,
  after: 0.94,
  corrected: cues,
  log: [],
};
test("a reviewer can return a rejected match to a second acoustic model", async () => {
  const called = [];
  const run = async (type) => {
    called.push(type);
    if (type === "listen") return { prob };
    if (type === "align") return hold;
    return { ...plan, prob };
  };
  const result = await coordinate({ audio, cues, duration: 4800 }, run);
  assert.deepEqual(called, ["listen", "align", "recover"]);
  assert.equal(result.kind, "offset");
  assert.equal(result.filtered, true);
  assert.equal(result.noiseFit.after, 0.94);
  assert.equal(result.before, 0.3);
  assert.ok(result.after > 0.98);
});
test("secondary fit cannot make raw overlap substantially worse", async () => {
  const run = async (type) => {
    if (type === "listen") return { prob };
    if (type === "align") return { ...hold, before: 0.95 };
    return {
      ...plan,
      corrected: cues.map((c) => ({
        ...c,
        start: c.start + 600,
        end: c.end + 600,
      })),
      prob,
    };
  };
  const out = await coordinate({ audio, cues, duration: 4800 }, run);
  assert.equal(out.kind, "hold");
});
test("do not run recovery for an empty or constant track", async () => {
  let n = 0;
  const run = async (k) => {
    n++;
    return k === "listen" ? { prob: new Float32Array(240) } : hold;
  };
  const out = await coordinate({ audio, cues, duration: 4800 }, run);
  assert.equal(n, 2);
  assert.equal(out.kind, "hold");
});
