// Read-only checks against decoded files. Do not use the production pitch,
// interpolation or crossing routines to compute expected measurements.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSeries } from "../src/curves.mjs";
import { render, wav } from "../src/sound.mjs";

function readPCM(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (i) => data.getUint32(i, true),
    u16 = (i) => data.getUint16(i, true);
  const str = (i) => new TextDecoder().decode(bytes.subarray(i, i + 4));
  assert.equal(str(0), "RIFF");
  assert.equal(u32(4), bytes.length - 8);
  assert.equal(str(8), "WAVE");
  assert.equal(str(12), "fmt ");
  assert.equal(u32(16), 16);
  assert.equal(u16(20), 1);
  assert.equal(u16(22), 2);
  assert.equal(u16(34), 16);
  assert.equal(str(36), "data");
  assert.equal(u32(40), bytes.length - 44);
  assert.equal(u32(28), 4 * u32(24));
  const n = u32(40) / 4;
  return {
    rate: u32(24),
    values: [0, 1].map((k) =>
      Int16Array.from({ length: n }, (_, i) =>
        data.getInt16(44 + 4 * i + 2 * k, true),
      ),
    ),
  };
}
function centers(x, rate) {
  // Estimate local fundamental from rising zero crossings with fractional
  // interpolation between signed PCM samples. No access to synthesizer state.
  const out = [];
  let last = null;
  for (let i = 1; i < x.length; i++) {
    if (x[i - 1] <= 0 && x[i] > 0) {
      const t = i - x[i] / (x[i] - x[i - 1]);
      if (last !== null)
        out.push({ sec: (t + last + 1) / (2 * rate), freq: rate / (t - last) });
      last = t;
    }
  }
  return out;
}
const quantile = (x, q) =>
  x.slice().sort((a, b) => a - b)[Math.floor(q * (x.length - 1))];
test("WAV readback follows the continuous logarithmic scale in both directions", () => {
  const a = parseSeries("x,a,b\n0,0,100\n1,25,75\n3,75,25\n4,100,0");
  let err = [];
  for (const rate of [8000, 24000, 44100, 48000]) {
    const sound = readPCM(
      wav(render(a, { rate, duration: 4, markers: false })),
    );
    for (const j of [0, 1]) {
      const active = centers(sound.values[j], rate).filter(
        (x) => x.sec > 0.06 && x.sec < 3.94,
      );
      assert.ok(active.length > 1200);
      // Local zero-crossing bias is largest on the reed at the lowest sample
      // rate. Use a robust median period over an 11-cycle neighborhood.
      const local = [];
      for (let i = 5; i < active.length - 5; i++) {
        const mid = active[i].sec;
        const estimate = quantile(
          active.slice(i - 5, i + 6).map((p) => p.freq),
          0.5,
        );
        const f = 165 * Math.pow(4, j === 0 ? mid / 4 : 1 - mid / 4);
        local.push(Math.abs(1200 * Math.log2(estimate / f)));
      }
      if (rate === 24000) err.push(...local);
      assert.ok(quantile(local, 0.95) < (rate === 8000 ? 5 : 1), [
        rate,
        j,
        quantile(local, 0.95),
      ]);
    }
  }
  console.log(
    "24 kHz readback / comparisons, median and 95th percentile in cents",
    err.length,
    quantile(err, 0.5).toFixed(4),
    quantile(err, 0.95).toFixed(4),
  );
});

function change(a, opt) {
  const off = readPCM(wav(render(a, { ...opt, markers: false })));
  const on = readPCM(wav(render(a, { ...opt, markers: true })));
  return off.values.map((x, j) =>
    Float64Array.from(x, (v, i) => on.values[j][i] - v),
  );
}
function burst(x, at, freq, rate) {
  const onset = x.findIndex((v) => Math.abs(v) > 2);
  assert.ok(Math.abs(onset - at) <= 1, [onset, at]);
  const samples = x.slice(onset, onset + Math.round(rate * 0.06));
  const periods = centers(samples, rate);
  const est = quantile(
    periods.map((v) => v.freq),
    0.5,
  );
  assert.ok(Math.abs(est - freq) < 1, [est, freq]);
  return onset;
}
test("EIA chime samples agree with crossings computed from the printed observations", () => {
  const rates = [8000, 24000, 44100, 48000];
  let n = 0;
  for (const [file, x] of [
    ["grid", 15 + 17.73 / (17.73 + 140.12)],
    ["renewables", 18 + 19.85 / (19.85 + 8.01)],
  ]) {
    const data = readFileSync(
      new URL("../data/" + file + ".csv", import.meta.url),
      "utf8",
    );
    const chart = parseSeries(data);
    for (const rate of rates)
      for (const duration of [5, 10, 20]) {
        const expected = Math.round((rate * duration * x) / 25);
        const diff = change(chart, { rate, duration });
        for (const x of diff) {
          const at = burst(x, expected, 1080, rate);
          assert.ok(x.slice(at + Math.ceil(rate * 0.15)).every((v) => v === 0));
          n++;
        }
      }
  }
  console.log(n, "onsets verified within one PCM frame");
});
test("a measured touch has the low cue, mono has identical sample lanes", () => {
  const data = parseSeries("x,A,B\n0,9,2\n3,5,5\n6,8,3");
  const [l, r] = change(data, { duration: 2, rate: 24000, mono: true });
  assert.deepEqual(l, r);
  burst(l, 24000, 830, 24000);
});
