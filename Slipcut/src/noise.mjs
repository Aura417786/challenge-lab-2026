import { extract, scoreFrames } from "./features.mjs";
import { analyze } from "./engine.mjs";
import model from "./rescue.json" with { type: "json" };

// In-place radix-2 FFT. The unscaled forward transform and 1/N inverse share twiddles.
const N = 512,
  HALF = N >> 1;
const cos = Float64Array.from({ length: N }, (_, i) =>
  Math.cos((2 * Math.PI * i) / N),
);
const sin = Float64Array.from({ length: N }, (_, i) =>
  Math.sin((2 * Math.PI * i) / N),
);
const taper = Float64Array.from({ length: N }, (_, i) =>
  Math.sin((Math.PI * (i + 0.5)) / N),
);
const reverse = Int16Array.from({ length: N }, (_, i) =>
  parseInt(i.toString(2).padStart(9, "0").split("").reverse().join(""), 2),
);
export function fft(a, b, inverse = false) {
  if (a.length !== N || b.length !== N)
    throw Error("FFT input must have 512 samples.");
  for (let i = 0; i < N; i++) {
    const j = reverse[i];
    if (i < j) {
      let t = a[i];
      a[i] = a[j];
      a[j] = t;
      t = b[i];
      b[i] = b[j];
      b[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let half = 1; half < N; half *= 2) {
    const gap = half * 2,
      scale = N / gap;
    for (let offset = 0; offset < N; offset += gap) {
      for (let k = 0; k < half; k++) {
        const i = offset + k,
          j = i + half,
          u = cos[k * scale],
          v = sin[k * scale] * sign;
        const x = a[j] * u - b[j] * v,
          y = a[j] * v + b[j] * u;
        a[j] = a[i] - x;
        b[j] = b[i] - y;
        a[i] += x;
        b[i] += y;
      }
    }
  }
  if (inverse)
    for (let i = 0; i < N; i++) {
      a[i] /= N;
      b[i] /= N;
    }
}
export function estimateSpeech(audio) {
  const count = Math.ceil(audio.length / HALF);
  const r = new Float64Array(N),
    im = new Float64Array(N);
  function spectrum(at) {
    for (let i = 0; i < N; i++) {
      r[i] =
        i + at < 0 || i + at >= audio.length ? 0 : audio[i + at] * taper[i];
      im[i] = 0;
    }
    fft(r, im);
  }
  // Estimate the long-lived floor from evenly spaced, complete frames.
  const n = Math.min(800, Math.max(1, count - 1));
  const bank = Array.from({ length: HALF + 1 }, () => new Float32Array(n));
  for (let s = 0; s < n; s++) {
    spectrum(
      Math.max(0, Math.floor(((audio.length - N) * s) / Math.max(1, n - 1))),
    );
    for (let k = 0; k <= HALF; k++) bank[k][s] = r[k] ** 2 + im[k] ** 2;
  }
  const floor = bank.map((v) =>
    Math.max(v.sort()[Math.floor(n * 0.23)] * 3.3, 1e-11),
  );
  const out = new Float32Array(audio.length);
  for (let j = -1; j < count; j++) {
    const at = j * HALF;
    spectrum(at);
    for (let i = 0; i < N; i++) {
      const k = i > HALF ? N - i : i;
      const e = r[i] * r[i] + im[i] * im[i];
      const w = Math.max(0.034, 1 - floor[k] / Math.max(1e-12, e));
      r[i] *= w;
      im[i] *= w;
    }
    fft(r, im, true);
    for (let i = 0; i < N; i++)
      if (i + at >= 0 && i + at < out.length) out[i + at] += r[i] * taper[i];
  }
  return out;
}
export function secondOpinion({ audio, cues, duration }) {
  const prob = scoreFrames(extract(estimateSpeech(audio)), model);
  return { ...analyze({ cues, duration, prob }), prob };
}
