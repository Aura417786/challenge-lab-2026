import test from "node:test";
import assert from "node:assert/strict";
import { deck, choose, cues, summarize, setFromHash } from "../src/ear.mjs";
import { at, events } from "../src/curves.mjs";
import { render } from "../src/sound.mjs";

test("replaying a lesson seed gives the same signals and the same answers", () => {
  const a = deck(38);
  assert.deepEqual(a, deck(38));
  assert.notDeepEqual(a, deck(39));
  assert.throws(() => deck(-1));
  assert.throws(() => deck(3.2));
  assert.throws(() => deck(4294967296));
  for (let k = 0; k < 120; k++) {
    const tasks = deck(701911 * k);
    assert.equal(tasks.length, 6);
    for (const key of ["finish", "turns", "gap"]) {
      const pair = tasks.filter((t) => t.skill === key);
      assert.equal(pair.length, 2);
      assert.notEqual(pair[0].answer, pair[1].answer);
    }
    for (const t of tasks) {
      assert.equal(t.chart.start, 0);
      assert.equal(t.chart.end, 6);
      assert.equal(t.chart.rows.length, 7);
      const right = t.chart.rows.at(-1);
      assert.ok(t.options[t.answer]);
      assert.notEqual(t.prompt.length, 0);
      assert.ok(t.explanation.length > 30);
      switch (t.skill) {
        case "finish":
          assert.notEqual(right[1], right[2]);
          assert.equal(t.answer, Number(right[1] < right[2]));
          break;
        case "turns": {
          const marks = events(t.chart);
          assert.equal(
            t.answer,
            marks.filter((e) => e.kind === "cross").length,
          );
          if (t.answer === 0) assert.ok(marks.some((e) => e.kind === "touch"));
          break;
        }
        case "gap":
          assert.equal(
            t.chart.rows.filter((r) => r[t.answer + 1] === null).length,
            1,
          );
          assert.equal(
            t.chart.rows.filter((r) => r[2 - t.answer] === null).length,
            0,
          );
          assert.equal(at(t.chart, 3)[t.answer], null);
          break;
        default:
          assert.fail(t.skill);
      }
    }
  }
});

test("response records are bounded and a complete run can be reproduced", () => {
  const t = deck(21983);
  const results = t.map((q) => choose(q, q.answer, 1, false));
  assert.equal(summarize(21983, results).correct, 6);
  assert.equal(summarize(21983, results).trials.length, 6);
  assert.throws(() => choose(t[0], -1, 1, false));
  assert.throws(() => choose(t[0], t[0].answer, 0, true));
  assert.throws(() => summarize(23456, results));
  assert.throws(() => summarize(21983, results.slice(0, 3)));
  const miss = [
    choose(t[0], (t[0].answer + 1) % t[0].options.length, 3, true),
    ...results.slice(1),
  ];
  assert.equal(summarize(21983, miss).correct, 5);
  assert.equal(summarize(21983, miss).trials[0].plays, 3);
  assert.equal(summarize(21983, miss).trials[0].mono, true);
});

test("reference tones isolate each timbre and the gap is audible at its midpoint", () => {
  for (let i = 0; i < 2; i++) {
    const ref = cues(i, false);
    const a = i === 0 ? ref.left : ref.right;
    const b = i === 0 ? ref.right : ref.left;
    assert.ok(a.some((x) => Math.abs(x) > 0.1));
    assert.ok(b.every((x) => x === 0));
    const mono = cues(i, true);
    assert.deepEqual(mono.left, mono.right);
  }
  assert.throws(() => cues(2, true));
  for (const q of deck(19009).filter((t) => t.skill === "gap")) {
    const { left, right } = render(q.chart, q.audio);
    const v = [left, right].map((a) =>
      a.subarray(a.length * 0.42, a.length * 0.58),
    );
    assert.ok(v[q.answer].every((x) => x === 0));
    assert.ok(v[1 - q.answer].some((x) => Math.abs(x) > 0.16));
  }
});

test("a link encodes only a lesson seed, preserving zero and the upper bound", () => {
  assert.equal(setFromHash("#ear=0"), 0);
  assert.equal(setFromHash("#ear=4294967295"), 4294967295);
  for (const bad of [
    "#ear=-1",
    "#ear=4294967296",
    "#ear=14&bad",
    "#ear=013",
    "#ear=2e5",
    "#ear",
    "",
  ]) {
    assert.equal(setFromHash(bad), null);
  }
  const book = new Set(
    Array.from({ length: 200 }, (_, i) =>
      JSON.stringify(deck(i)[0].chart.rows),
    ),
  );
  assert.ok(book.size > 165);
});
