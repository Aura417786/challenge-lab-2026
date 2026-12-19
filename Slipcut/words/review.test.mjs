import test from "node:test";
import { ok, equal, deepEqual, throws } from "node:assert/strict";
import { alphabet } from "./phonetics.mjs";
import { prior } from "./compare.mjs";
import {
  profile,
  classify,
  compareGroup,
  validateRule,
  listenToLine,
  measure,
  take,
} from "./review.mjs";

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

const rule = {
  revision: 1,
  names: [
    "lettersMissing",
    "peaksMissing",
    "supportMissing",
    "cost",
    "fork",
    "confidence",
    "strength",
    "error",
    "density",
    "ratio",
    "length",
    "forceBlank",
  ],
  center: Array(12).fill(0),
  weights: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
  bias: 0,
  threshold: 0.61,
  better: 0.24,
  margin: 0.3,
};
const a = "A PRECIOUS LITTLE MEMENTO",
  b = "DID HE RIDE IN THE BUS",
  c = "I THINK SHE FOUND ONE";
const listen = (spoken, written = spoken) => ({ obs: prior(exact(spoken)), text: written });
test("rules validate and no partial policy is silently applied", () => {
  validateRule(rule);
  throws(() => validateRule({ ...rule, weights: rule.weights.slice(1) }));
  throws(() => validateRule({ ...rule, names: rule.names.slice().reverse() }));
  throws(() => validateRule({ ...rule, bias: NaN }));
  throws(() => validateRule({ ...rule, threshold: "Infinity" }));
  throws(() => validateRule({ ...rule, revision: 9 }));
});
test("profile discloses numeric signals only and measures an actual reference", () => {
  const ref = listen(a);
  const one = profile(ref.obs, ref.text),
    two = profile(ref.obs, c);
  equal(one.features.length, 12);
  ok(one.features.every(Number.isFinite));
  equal(one.features[7], 0);
  equal(one.features[0], 0);
  ok(two.features[7] > 0.6);
  equal(classify(rule, one).state, "clear");
  equal(classify(rule, two).state, "flag");
  ok(!JSON.stringify(one).includes("PRECIOUS"));
  equal(classify(rule, profile(ref.obs, "A BIG WORD ".repeat(20).trim())).state, "skip");
});
test("reciprocal assignments are pointers, with no text or speech in a decision", () => {
  const x = [listen(a, b), listen(b, a), listen(c), { reason: "format" }];
  const out = compareGroup(x, rule);
  deepEqual(
    out.map((x) => x.state),
    ["flag", "flag", "clear", "skip"],
  );
  deepEqual(
    out.map((x) => x.partner),
    [1, 0, null, null],
  );
  ok(!JSON.stringify(out).includes("PRECIOUS"));
  ok(!JSON.stringify(out).includes("obs"));
  ok(!JSON.stringify(out).includes("features"));
  equal(x[0].text, b);
});
test("no swaps when another line happens to share the text or evidence is one-way", () => {
  for (const x of [
    [listen(a, b), listen(a)],
    [listen(a, b), listen(b, a), listen(c, a)],
    [listen(a), listen(b)],
  ]) {
    ok(compareGroup(x, rule).every((row) => row.partner === null));
  }
});
test("no forward pass for unsupported, silent or constant audio", () => {
  const fail = {
    score() {
      throw Error("did not abstain");
    },
  };
  for (const pcm of [new Float32Array(64000), new Float32Array(60000).fill(0.4)]) {
    equal(listenToLine(fail, pcm, a).reason, "quiet");
  }
  equal(listenToLine(fail, new Float32Array(64000), "[telephone]").reason, "format");
  equal(listenToLine(fail, new Float32Array(64000), "a").reason, "length");
  const flat = Float32Array.from({ length: 24000 }, (_, i) => 0.2 * Math.sin(i * 0.08));
  const r = listenToLine({ score: () => new Float32Array(29 * 100) }, flat, a);
  equal(r.reason, "weak");
  const decoded = listenToLine({ score: () => exact(a) }, flat, a);
  equal(decoded.text, a);
  equal(measure(decoded, a).features[7], 0);
  equal(measure({ reason: "weak" }, b).reason, "weak");
});
test("group bounds, gaps and impossible input windows fail closed", () => {
  const s = Float32Array.from({ length: 64000 }, (_, i) => Math.sin(i / 30));
  const mod = { score: () => exact(a) };
  const cues = [
    { start: 0, end: 2000, text: a },
    { start: 2200, end: 4000, text: a },
  ];
  equal(take(mod, s, cues, 0).text, a);
  equal(take(mod, s, [{ start: 5000, end: 9000, text: b }], 0).reason, "window");
  throws(() => compareGroup([], rule));
  throws(() => compareGroup(Array(601).fill({ reason: "skip" }), rule));
});
