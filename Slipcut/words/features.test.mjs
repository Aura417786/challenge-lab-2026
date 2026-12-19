import test from "node:test";
import { ok, deepEqual, equal, throws } from "node:assert/strict";
import { alphabet, frames, mels, readLetters, clean } from "./phonetics.mjs";

test("ML frame clock uses 25 ms windows at a 20 ms step", () => {
  equal(frames(16000), 49);
  equal(frames(719), 1);
  equal(frames(720), 2);
  throws(() => frames(333));
  throws(() => frames(-1));
});
test("a gain and offset change has negligible effect and pauses are finite", () => {
  const a = Float32Array.from({ length: 16000 }, (_, i) => 0.24 * Math.cos(i * 0.148 * Math.PI));
  const x = mels(a),
    y = mels(Float32Array.from(a, (v) => v * 0.45 + 0.013));
  equal(x.length, 49 * 128);
  ok(x.every(Number.isFinite));
  ok(Math.max(...x.map((v, i) => Math.abs(v - y[i]))) < 0.06);
  const silence = mels(new Float32Array(16243));
  ok(Math.max(...silence) - Math.min(...silence) < 0.0002);
  throws(() => mels(Float32Array.from(a, () => NaN)));
  throws(() => mels(new Float32Array(320)));
});
test("read graphemes from blank-separated peaks without merging double letters", () => {
  equal(alphabet.length, 29);
  const codes = Array.from("BBOO_O||KK", (u) => alphabet.indexOf(u));
  equal(readLetters(codes), "BOO K");
  equal(clean("One…two — isn't it?"), "ONE TWO ISN'T IT");
  deepEqual(readLetters([]), "");
  throws(() => readLetters([29]));
});
