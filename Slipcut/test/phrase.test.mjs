import test from "node:test";
import assert from "node:assert/strict";
import { halfSpeed } from "../src/phrase.mjs";
const tone = (hz, n = 16000) =>
  Float32Array.from(
    { length: n },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / 16000),
  );
const power = (x) => x.reduce((a, b) => a + b * b, 0) / x.length;
function crossings(x) {
  let k = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] <= 0 && x[i] > 0) k++;
  return (16000 * k) / x.length;
}
test("twice the time without dropping tones by an octave", () => {
  for (const hz of [112, 145, 220, 368, 525]) {
    const s = tone(hz),
      out = halfSpeed(s),
      middle = out.slice(1600, -1600);
    assert.equal(out.length, s.length * 2);
    assert.ok(
      Math.abs(crossings(middle) - hz) / hz < 0.035,
      hz + " -> " + crossings(middle),
    );
    assert.ok(
      power(middle) >= 0.8 * power(s) && power(middle) <= 1.1 * power(s),
    );
    assert.deepEqual(s, tone(hz));
    assert.deepEqual(out, halfSpeed(s));
  }
});
test("phrase boundaries, transients, and silence", () => {
  const pcm = new Float32Array(20319);
  pcm.set(tone(180, 5500), 4000);
  const out = halfSpeed(pcm);
  assert.equal(out.length, 40638);
  assert.ok(out.every((n) => Number.isFinite(n) && Math.abs(n) <= 0.5));
  assert.equal(out.slice(0, 7300).some(Boolean), false);
  assert.equal(out.slice(19700).some(Boolean), false);
  assert.ok(power(out.slice(8680, 18100)) > 0.1);
  assert.equal(halfSpeed(new Float32Array(4300)).some(Boolean), false);
  assert.equal(halfSpeed(tone(255, 1500)).length, 3000);
});
test("bounded mono clips only", () => {
  for (const s of [
    [1],
    new Float32Array(3),
    new Float32Array(315000),
    new Float32Array(3200).fill(NaN),
  ])
    assert.throws(() => halfSpeed(s));
});
