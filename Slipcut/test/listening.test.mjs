import test from "node:test";
import assert from "node:assert/strict";
import {
  checkpoint,
  groups,
  report,
  listeningSpan,
  tokenSpan,
  exportCopy,
} from "../src/review-copy.mjs";
const cue = [
  { start: 0, end: 895, text: "Look behind you!" },
  { start: 1000, end: 2300, text: "Haven’t you\nseen the bird?" },
  { start: 2350, end: 3200, text: "Clip it, please." },
  { start: 3700, end: 4500, text: "Check these." },
];
const make = (pin = { index: 2, start: 21, end: 28 }) => ({
  ms: 45,
  mode: "simd",
  rows: [
    { state: "clear", partner: null, letters: 13, hits: 9 },
    { state: "clear", partner: null, letters: 20, hits: 9, pin },
    { state: "flag", partner: null, letters: 12, hits: 3 },
    { state: "skip", partner: null, reason: "weak" },
  ],
});
test("single words get a reversible listening shortcut and never a text patch", () => {
  const data = make(),
    snapshot = checkpoint(cue, data);
  data.rows[1].pin.index = 0;
  const pin = snapshot.rows[1].pin;
  assert.equal(pin.index, 2);
  assert.ok(Object.isFrozen(pin));
  const { a, b, start, end } = listeningSpan(cue, 1, pin);
  assert.equal(cue[1].text.slice(a, b), "seen");
  assert.equal(start, 1067);
  assert.equal(end, 1853);
  assert.deepEqual(tokenSpan("My old, two-hand clock", 3), [12, 16]);
  assert.deepEqual(groups(snapshot), [[2], [1], [3], [0]]);
  assert.equal(report(snapshot).pins, 1);
  assert.equal(report(snapshot).flag, 1);
  assert.throws(() => exportCopy(snapshot, cue, [1], true, 4500));
  assert.ok(!JSON.stringify(report(snapshot)).includes("bird"));
});
test("no pin for a skipped line, invalid range, impossible index, or unrequested data", () => {
  for (const change of [
    { index: -1 },
    { start: -5 },
    { start: 0.1 },
    { end: 90 },
    { end: 5 },
    { index: 9 },
    { word: "secret" },
    { end: Infinity },
  ]) {
    const data = make();
    Object.assign(data.rows[1].pin, change);
    assert.throws(() => checkpoint(cue, data));
  }
  for (const i of [0, 2, 3]) {
    const data = make();
    data.rows[i].pin = { index: 4, start: 1, end: 1 };
    assert.throws(() => checkpoint(cue, data));
  }
  assert.throws(() => tokenSpan("One ' and two", 2));
});
test("the listening window respects both cue boundaries", () => {
  const { start, end } = listeningSpan(cue, 1, {
    index: 1,
    start: 0,
    end: 67,
  });
  assert.equal(start, 1000);
  assert.equal(end, 2300);
});

test("only the pinned word can be replaced and only in a new file after acceptance", () => {
  const ticket = checkpoint(cue, make());
  const changes = new Map([[1, "picked"]]);
  const expected = "Haven’t you\npicked the bird?";
  const after = exportCopy(ticket, cue, [], true, 4600, changes);
  assert.ok(after.includes(expected));
  assert.ok(!after.includes("seen"));
  assert.equal(cue[1].text, "Haven’t you\nseen the bird?");
  assert.throws(() => exportCopy(ticket, cue, [], false, 4600, changes));
  assert.throws(() =>
    exportCopy(ticket, cue, [], true, 4600, new Map([[2, "edit"]])),
  );
  for (const bad of [
    null,
    "",
    "two words",
    " <script>",
    "\n",
    "a\n",
    "x".repeat(61),
    "B2",
    "'",
    "seen",
    "ok\u202e",
  ]) {
    assert.throws(() =>
      exportCopy(ticket, cue, [], true, 4600, new Map([[1, bad]])),
    );
  }
  assert.ok(
    exportCopy(
      ticket,
      cue,
      [],
      true,
      4600,
      new Map([[1, "couldn't"]]),
    ).includes("couldn't"),
  );
});
test("an affirmed exchange can coexist with a word edit", () => {
  const data = make();
  data.rows[0] = { state: "flag", partner: 2, letters: 13, hits: 1 };
  data.rows[2].partner = 0;
  const record = checkpoint(cue, data);
  const file = exportCopy(
    record,
    cue,
    [0],
    true,
    4600,
    new Map([[1, "met"]]),
  );
  assert.ok(file.indexOf(cue[2].text) < file.indexOf("met the bird"));
  assert.ok(file.indexOf("met the bird") < file.indexOf(cue[0].text));
});
