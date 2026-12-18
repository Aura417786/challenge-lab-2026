import test from "node:test";
import assert from "node:assert/strict";
import { practice, inspect, speak, digest } from "../src/desk.mjs";
import {
  parseCard,
  findWindow,
  fmt,
  bindMedia,
  checkMedia,
} from "../src/annotations.mjs";
import {
  decision,
  compareReplies,
  appendReply,
  aggregate,
} from "../src/meeting.mjs";
const ref = "b".repeat(64);
const facts = practice[0].facts;
const answers = {
  day: "Saturday",
  room: "B12",
  booking: "open",
  price: "0",
  time: "17:00",
};
const blanks = Object.fromEntries(Object.keys(answers).map((key) => [key, ""]));
const expected = inspect(facts, [{ text: speak(facts) }]);
const sample = { ref, kind: "text", length: 4 };
const media = { ref, kind: "video", length: 9000 };
const original = {
  schema: "showback/1",
  ref,
  answers,
  decision: "read",
  note: "",
};
const card = { ...original, schema: "showback/2", marks: [], signed: null };
const cue = { cue: 1, reason: "unclear" };
const clip = { from: 520, to: 3600, reason: "pacing" };

test("original replies still open, but a downgrade cannot hide new feedback", () => {
  assert.equal(
    decision(expected, parseCard(original, sample)).status,
    "compare",
  );
  assert.throws(() => parseCard({ ...original, marks: [cue] }, sample));
  assert.throws(() => parseCard({ ...original, signed: {} }, sample));
  assert.throws(
    () => parseCard({ ...card, ref: "c".repeat(64) }, sample),
    /do not match/,
  );
  assert.throws(() => parseCard({ ...card, schema: "showback/99" }, sample));
});
test("a marker blocks a clean reading even on an exact text match", () => {
  const parsed = parseCard({ ...card, marks: [cue] }, sample);
  const result = decision(expected, parsed);
  assert.equal(result.status, "followup");
  assert.deepEqual(result.differences, []);
  assert.equal(result.hasMarks, true);
});
test("mark-only responses leave the comparison empty", () => {
  const parsed = parseCard({ ...card, marks: [clip], answers: blanks }, media);
  const r = decision(expected, parsed);
  assert.equal(r.wording, "visual");
  assert.equal(r.status, "followup");
  assert.deepEqual(r.differences, []);
  assert.equal(
    decision(expected, parseCard({ ...card, answers: blanks }, media)).status,
    "revision",
  );
});
test("marks have a bounded, format-specific extent and a closed vocabulary", () => {
  for (const bad of [
    { ...clip, to: 9001 },
    { ...clip, from: 0.2 },
    { ...clip, from: 3600 },
    { ...clip, from: -1 },
    { ...clip, to: null },
    { ...clip, reason: "bad" },
    { cue: 0, ...clip },
    cue,
    {},
    null,
  ]) {
    assert.throws(() => parseCard({ ...card, marks: [bad] }, media));
  }
  for (const bad of [
    clip,
    { ...cue, cue: 1.2 },
    { ...cue, cue: 4 },
    { ...cue, cue: -1 },
    { ...cue, reason: "__proto__" },
    { ...cue, reason: "constructor" },
  ])
    assert.throws(() => parseCard({ ...card, marks: [bad] }, sample));
  assert.throws(() => parseCard({ ...card, marks: [cue, cue] }, sample));
  assert.throws(() =>
    parseCard(
      {
        ...card,
        marks: Array.from({ length: 7 }, (_, i) => ({
          ...clip,
          from: i * 100,
        })),
      },
      media,
    ),
  );
  assert.throws(() => parseCard({ ...card, marks: {} }, sample));
  assert.throws(() =>
    parseCard({ ...card, marks: [clip] }, { ...media, length: NaN }),
  );
});
test("tap windows stay inside even a short clip, with stable millisecond boundaries", () => {
  for (const ms of [80, 1500, 3000, 9017, 180000]) {
    for (let i = 0; i <= ms; i += 13) {
      const { from, to } = findWindow(i, ms);
      assert.ok(from >= 0 && from <= i && i <= to && to <= ms && from < to);
      assert.equal(to - from, Math.min(ms, 3200));
    }
  }
  assert.deepEqual(findWindow(9000, 9000), { from: 5800, to: 9000 });
  assert.throws(() => findWindow(-1, 3));
  assert.throws(() => findWindow(1, 0));
  assert.throws(() => findWindow(99, 3));
  assert.equal(fmt(59995), "0:59.995");
  assert.equal(fmt(60000), "1:00.000");
});
function incoming(byte, name = "secret-room.mp4") {
  const data = Uint8Array.from([
    0,
    0,
    0,
    24,
    102,
    116,
    121,
    112,
    105,
    115,
    111,
    109,
    0,
    0,
    0,
    byte,
    109,
    112,
    52,
    50,
    105,
    115,
    111,
    109,
  ]);
  return new File([data], name, { type: "video/mp4" });
}
test("signed feedback points to bytes, never their name, content or a URL", async () => {
  const file = incoming(2);
  const signed = await bindMedia(file);
  assert.deepEqual(signed, {
    bytes: file.size,
    sha256: await digest(await file.arrayBuffer()),
  });
  const parsed = parseCard({ ...card, signed }, sample);
  assert.deepEqual(parsed.signed, signed);
  assert.equal(JSON.stringify(parsed).includes(file.name), false);
  assert.equal(decision(expected, parsed).status, "followup");
  await checkMedia(incoming(2, "other.mp4"), signed);
  await assert.rejects(() => checkMedia(incoming(3), signed));
  await assert.rejects(() =>
    bindMedia(new Blob(["untrusted document pretending to be a movie"])),
  );
  await assert.rejects(
    () =>
      bindMedia({
        size: 16777217,
        arrayBuffer() {
          throw Error("read too far");
        },
      }),
    /16 MiB/,
  );
  for (const bad of [
    { ...signed, name: "no" },
    { ...signed, bytes: 16777217 },
    { ...signed, sha256: 123 },
    { url: "https://example.org" },
    { ...signed, bytes: -1 },
  ])
    assert.throws(() => parseCard({ ...card, signed: bad }, media));
});
test("a request for revision is never erased by repeated answers", () => {
  const r = parseCard(card, sample);
  const other = parseCard({ ...card, decision: "revise" }, sample);
  const third = parseCard({ ...card, note: "Check the expression." }, sample);
  const replies = appendReply(appendReply([r], other), third);
  assert.deepEqual(aggregate(expected, replies).status, "revision");
  assert.equal(aggregate(expected, replies.slice(0, 1)).status, "compare");
  assert.throws(() =>
    appendReply(replies, parseCard({ ...card, note: "another" }, sample)),
  );
  assert.throws(() => appendReply([r], r), /already/);
  assert.throws(() => appendReply([r], parseCard(original, sample)), /already/);
  assert.throws(() => appendReply([r], { ...r, ref: "3".repeat(64) }));
});
test("a different room and unanswered details stay separate from split opinions", () => {
  const a = parseCard(card, sample);
  const b = parseCard(
    { ...card, answers: { ...answers, room: "B21", booking: "" } },
    sample,
  );
  const c = parseCard({ ...card, answers: blanks, marks: [cue] }, sample);
  const report = compareReplies([a, b, c]);
  assert.deepEqual(report.disputed, ["room"]);
  assert.deepEqual(report.unanswered, ["booking"]);
  assert.equal(report.visual, 1);
  assert.equal(aggregate(expected, [a, b, c]).status, "revision");
  assert.equal(aggregate(expected, [a, c]).status, "followup");
  assert.equal(aggregate(expected, []).status, "waiting");
});
test("minimal handoff excludes even the response note and media digest", () => {
  const signed = { bytes: 100, sha256: "d".repeat(64) };
  const a = parseCard(
    { ...card, marks: [cue], signed, note: "private" },
    sample,
  );
  const summary = JSON.stringify(aggregate(expected, [a]));
  for (const word of [
    ref,
    "private",
    "Saturday",
    "17:00",
    "B12",
    signed.sha256,
  ])
    assert.ok(!summary.includes(word));
});
