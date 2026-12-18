import test from "node:test";
import assert from "node:assert/strict";
import { parseSeries } from "../src/curves.mjs";
import { render, wav, hz } from "../src/sound.mjs";
const chart = parseSeries("x,a,b\n0,1,-1\n1,0,0\n2,-1,1");
test("The same value has the same pitch on both sides, no channel clips", () => {
  assert.equal(hz(chart, 0), 330);
  const sound = render(chart, { duration: 2, rate: 16000 });
  assert.equal(sound.left.length, 32000);
  for (const c of [sound.left, sound.right]) {
    assert.ok(c.some((v) => Math.abs(v) > 0.01));
    assert.ok(c.every((v) => Number.isFinite(v) && Math.abs(v) < 0.88));
  }
});
test("A muted channel and a missing span are really silent in the WAV", () => {
  const c = parseSeries("x,a,b\n0,2,0\n1,1,0\n2,,3\n3,1,0\n4,1,4");
  const sound = render(c, {
    duration: 4,
    rate: 8000,
    channels: [true, false],
    markers: false,
  });
  assert.ok(sound.left.slice(8200, 22500).every((v) => v === 0));
  assert.ok(sound.right.every((v) => v === 0));
  const data = wav(sound);
  const dv = new DataView(data.buffer);
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), "RIFF");
  assert.equal(dv.getUint16(22, true), 2);
  assert.equal(dv.getUint32(24, true), 8000);
  assert.equal(dv.getUint32(40, true), 128000);
});
