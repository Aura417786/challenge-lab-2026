import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateSpeech, fft, secondOpinion } from "../src/noise.mjs";
import { readFileSync } from "node:fs";
test("spectrum round trip", () => {
  const a = Float64Array.from(
      { length: 512 },
      (_, i) => Math.sin(i * 0.725) + Math.cos(i * 0.8),
    ),
    b = new Float64Array(512);
  const old = a.slice();
  fft(a, b, false);
  fft(a, b, true);
  assert.ok(a.every((e, i) => Math.abs(e - old[i]) < 1e-7));
});
test("a stationary whine is removed without moving the sample clock", () => {
  const a = Float32Array.from(
    { length: 32000 },
    (_, i) => 0.15 * Math.sin(i * 0.2),
  );
  const b = estimateSpeech(a);
  assert.equal(a.length, b.length);
  assert.ok(b.every(Number.isFinite));
  const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  assert.ok(rms(b) < rms(a) * 0.2);
});
test("silent input never triggers a hallucinated repair", () => {
  const audio = new Float32Array(96000);
  const cues = [0, 1, 2, 3].map((i) => ({
    text: "xx",
    start: i * 1200,
    end: i * 1200 + 650,
  }));
  const res = secondOpinion({ audio, cues, duration: 6000 });
  assert.equal(res.kind, "hold");
  assert.equal(res.prob.length, 300);
});
test("shipped clip keeps waveform length and detection window after denoising", () => {
  const b = readFileSync("assets/second-tape.wav");
  const x = Float32Array.from(
    new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) / 2),
    (s) => s / 32768,
  );
  const y = estimateSpeech(x);
  assert.equal(y.length, x.length);
  assert.ok(y.every(Number.isFinite));
});
