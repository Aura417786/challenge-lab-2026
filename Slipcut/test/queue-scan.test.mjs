import test from "node:test";
import assert from "node:assert/strict";
import { reopen, scan } from "../src/queue-scan.mjs";
import {
  pair,
  safe,
  priority,
  handoff,
  tally,
  IntakeError,
} from "../src/queue.mjs";
const script = "1\n00:00:00,000 --> 00:00:01,300\nLook out the window.\n";
const clips = (audio = "x", captions = script) =>
  pair([new File([audio], "A.wav"), new File([captions], "A.srt")])[0];
const signal = () => new AbortController().signal;
test("reopening uses audio and parsed captions, not only the base name", async () => {
  const row = clips();
  const { digest, input, cues } = await reopen(row, signal());
  assert.equal(digest.length, 64);
  assert.equal(cues[0].end, 1300);
  assert.equal(input.title, "A.wav");
  assert.equal(input.text, script);
  for (const [a, b] of [
    ["y", script],
    ["x", script.replace("window", "door")],
    ["x", script.replace(",300", ",301")],
  ]) {
    await assert.rejects(
      reopen({ ...clips(a, b), result: { digest } }, signal()),
      /changed/,
    );
  }
  assert.equal(
    (
      await reopen(
        {
          ...clips("x", script.replaceAll("\n", "\r\n")),
          result: { digest },
        },
        signal(),
      )
    ).digest,
    digest,
  );
});
test("decode and parse errors never echo captions, file names or exception text", async () => {
  for (const data of ["Look out", new Uint8Array([0xff, 0xff, 0xf0])]) {
    await assert.rejects(
      reopen(clips("x", data), signal()),
      (e) => e instanceof IntakeError && !/Look out/.test(e.message),
    );
  }
  const player = {
    decode() {
      throw Error("patient.wav");
    },
  };
  await assert.rejects(
    scan(clips(), signal(), () => {}, player),
    /codec/,
  );
  await assert.rejects(
    scan(clips(), signal(), () => {}, {
      decode() {
        return { duration: 600.015 };
      },
    }),
    /minutes/,
  );
  const s = new AbortController();
  s.abort();
  await assert.rejects(reopen(clips(), s.signal), /Stopped/);
});
test("batch handles word pointers without changing the meaning of whole-line flags", () => {
  const a = {
    kind: "aligned",
    flag: 0,
    skip: 0,
    pairs: 0,
    lines: 4,
    checked: 4,
    retries: 0,
    weak: 0,
    ms: 161,
    seconds: 20,
    indices: [],
    pins: 2,
    pinned: [1, 3],
  };
  const row = { state: "done", slot: 1, result: a };
  assert.equal(priority(a), "listen to word");
  assert.equal(tally([row]).urgent, 1);
  assert.deepEqual(handoff([row]).queue[0].pinned, [1, 3]);
  for (const bad of [
    { pins: 1 },
    { pinned: [0, 1] },
    { pinned: [1, 1] },
    { indices: [1], flag: 1 },
    { checked: 1, skip: 3 },
    { pins: "1" },
  ])
    assert.throws(() => safe({ ...a, ...bad }));
});
