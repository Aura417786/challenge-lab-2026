import test from "node:test";
import { ok, equal, throws } from "node:assert/strict";
import { alphabet } from "./phonetics.mjs";
import { prior, align, lineWindow, scope, edit } from "./compare.mjs";

function exact(text, noise = 0) {
  const ids = [0, 0];
  for (const c of text.replaceAll(" ", "|")) ids.push(alphabet.indexOf(c), 0, 0);
  return Float32Array.from(
    { length: ids.length * alphabet.length },
    (_, i) =>
      (i % alphabet.length === ids[Math.floor(i / alphabet.length)] ? 6 : -3) +
      noise * Math.cos(i * 0.103),
  );
}
test("blank repetitions and correct carrier letters cost nothing", () => {
  const t = "A LITTLE BOAT",
    o = prior(exact(t, 0.65));
  const m = align(o, t);
  equal(m.cost, 0);
  equal(m.edits, 0);
  equal(m.hits, 11);
  equal(m.words.length, 3);
  equal(m.words[1].letters, 6);
  equal(m.words[1].hits, 6);
  const other = align(o, "THE RAIN FELL");
  ok(other.hits < m.hits);
  ok(other.cost > m.cost + 2);
  ok(other.edits > m.edits);
  ok(!JSON.stringify(m).includes("LITTLE"));
  ok(!JSON.stringify(o).includes("BOAT"));
});
test("closer text improves the constrained path", () => {
  const e = prior(exact("WHERE IS THE MAP"));
  const a = align(e, "WHERE IS THE CAP"),
    b = align(e, "THE GREEN SHIRT");
  equal(a.edits, 1);
  const small = prior(exact("A"));
  equal(small.frames, 5);
  equal(align(small, "AAA").impossible, false);
  equal(align(small, "AAAA").impossible, true);
  ok(b.cost > a.cost);
  ok(align(e, "A TRAIL WITH TOO MANY WORDS AND MANY MANY MANY MORE WORDS").impossible);
});
test("do not invent evidence on unsupported or damaged text", () => {
  for (const s of [
    "?",
    "I",
    "NO!",
    "Thirty dollars 30",
    "Hi there привет",
    "日本語",
    "réservation",
    "[music]",
    "too many words ".repeat(65),
  ]) {
    ok(scope(s, 1.5) != null);
  }
  equal(scope("You're sure of this.", 1.5), null);
  equal(scope("A late departure.", 43), "duration");
  throws(() => prior(new Float32Array(142)));
  throws(() => prior(new Float32Array(290).fill(NaN)));
});
test("window expansion is bounded by neighbors and never leaves audio", () => {
  const times = [
    { start: 0, end: 800 },
    { start: 840, end: 2570 },
    { start: 3060, end: 4500 },
  ];
  const v = times.map((_, i) => lineWindow(times, i, 72000));
  equal(v[0][0], 0);
  equal(v[2][1], 72000);
  for (let i = 1; i < v.length; i++) {
    ok(v[i][0] >= v[i - 1][1]);
    ok(v[i][0] <= times[i].start * 16);
    ok(v[i - 1][1] >= times[i - 1].end * 16);
  }
});
test("edit distance sees spelling, not just orderless word counts", () => {
  equal(edit("BAT MAN", "BAT MAN"), 0);
  equal(edit("BAT", "BAD"), 1);
  equal(edit("", "ABC"), 3);
  equal(edit("I WANT A DOG", "I WANT A DOT"), 1);
});
