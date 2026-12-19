import test from "node:test";
import { deepEqual, equal, throws, ok } from "node:assert/strict";
import {
  checkpoint,
  exportCopy,
  audition,
  same,
  groups,
  report,
} from "../src/review-copy.mjs";
import { parse } from "../src/captions.mjs";
const cue = [
  { start: 200, end: 900, text: "An old envelope." },
  { start: 1300, end: 3150, text: "Here we go again!\nThis is the line." },
  { start: 4600, end: 6100, text: "Who's there?" },
  { start: 7000, end: 7700, text: "[barking]" },
];
const flag = (j) => ({ state: "flag", partner: j, letters: 12, hits: 1 });
const data = {
  rows: [
    flag(1),
    flag(0),
    flag(null),
    { state: "skip", reason: "format", partner: null },
  ],
  ms: 15,
  mode: "simd",
};
const proof = checkpoint(cue, data);
test("closed sets of reciprocal choices copy text into the same time slots", () => {
  const x = audition(proof, [0]);
  deepEqual(
    x.map((r) => r.text),
    [cue[1].text, cue[0].text, cue[2].text, cue[3].text],
  );
  deepEqual(
    x.map((r) => [r.start, r.end]),
    cue.map((r) => [r.start, r.end]),
  );
  equal(cue[0].text, "An old envelope.");
  deepEqual(audition(proof, []), cue);
  deepEqual(parse(exportCopy(proof, cue, [0], true, 8000)), x);
  for (const bad of [[1], [0, 0], [2], [3], [0, 2], ["0"]])
    throws(() => audition(proof, bad));
});
test("review copies require timing acceptance, explicit choices, and current source", () => {
  const obs = structuredClone(cue);
  ok(same(proof, obs));
  obs[1].start += 2;
  ok(!same(proof, obs));
  throws(() => exportCopy(proof, obs, [0], true, 8000));
  throws(() => exportCopy(proof, cue, [0], false, 8000));
  throws(() => exportCopy(proof, cue, [], true, 8000));
  throws(() => exportCopy(proof, cue, [0], true, 6000));
  const changed = structuredClone(cue);
  changed[1].text = "Different content.";
  ok(!same(proof, changed));
  ok(!same(proof, cue.slice(0, 2)));
});
test("reply validation blocks unilateral swaps, extra payloads and broken measurements", () => {
  for (const bad of [
    [flag(1), flag(null)],
    [flag(0), flag(0)],
    [flag(0), flag(1)],
    [flag(1), flag(2)],
    [{ ...flag(1), raw: "secret" }, flag(0)],
    [{ ...flag(1), hits: 26 }, flag(0)],
    [{ state: "skip", reason: "transcript", partner: null }, flag(null)],
  ]) {
    throws(() => checkpoint(cue.slice(0, 2), { ...data, rows: bad }));
  }
  throws(() => checkpoint(cue.slice(0, 2), data));
  throws(() => checkpoint(cue, { ...data, mode: "remote" }));
  throws(() => checkpoint(cue, { ...data, ms: -23 }));
});
test("a reciprocal pair appears once and exported metrics contain no speech or text", () => {
  deepEqual(groups(proof), [[0, 1], [2], [3]]);
  const summary = report(proof);
  deepEqual(
    [summary.flag, summary.skip, summary.pairs, summary.checked],
    [3, 1, 1, 3],
  );
  ok(!JSON.stringify(summary).includes("envelope"));
  ok(!JSON.stringify(summary).includes("There"));
  equal(summary.mode, "simd");
});
