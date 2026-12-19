// One 29-way letter distribution every 320 samples. Synchronized with alphabet.py.
export const alphabet = "_|ETAONIHSRDLUMWCFGYPBVK'XJQZ";
const size = 512,
  width = 400,
  step = 320,
  bands = 64,
  srate = 16000,
  tau = 2 * Math.PI;
const d64 = (n) => new Float64Array(n);
const reverse = Uint16Array.from({ length: size }, (_, i) => {
  let p = 0;
  for (let b = 0; b < 9; b++) {
    p = 2 * p + (i & 1);
    i >>= 1;
  }
  return p;
});
const cosine = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((-tau * i) / size));
const sine = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin((-tau * i) / size));
const taper = Float64Array.from(
  { length: width },
  (_, i) => 0.5 - 0.5 * Math.cos((tau * i) / width),
);
const k0 = Math.log1p(40 / 700),
  k1 = Math.log1p(7750 / 700);
const scale = Float64Array.from(
  { length: bands + 2 },
  (_, i) => 700 * Math.expm1(k0 + ((k1 - k0) * i) / (bands + 1)),
);
const bank = Array.from({ length: bands }, (_, b) => {
  const [lo, mid, high] = [scale[b], scale[b + 1], scale[b + 2]];
  const idx = [],
    v = [];
  let s = 0;
  for (let k = 0; k <= size / 2; k++) {
    const hz = (k * srate) / size;
    const weight = Math.min((hz - lo) / (mid - lo), (high - hz) / (high - mid));
    if (weight > 0) {
      idx.push(k);
      v.push(weight);
      s += weight;
    }
  }
  return [new Uint16Array(idx), Float64Array.from(v, (z) => z / s)];
});

export function frames(samples) {
  if (!Number.isSafeInteger(samples) || samples < width) throw Error("Too little audio.");
  return 1 + Math.floor((samples - width) / step);
}

export function clean(s) {
  return s
    .replaceAll("’", "'")
    .toUpperCase()
    .replace(/[^A-Z']+/g, " ")
    .trim();
}

export function readLetters(labels) {
  let previous = -1,
    text = "";
  for (const id of labels) {
    if (!Number.isInteger(id) || id < 0 || id >= alphabet.length) throw Error("Invalid letter.");
    if (id && id !== previous) text += alphabet[id];
    previous = id;
  }
  return text.replace(/\|+/g, " ").trim();
}

function energy(r, i, out) {
  for (let stride = 1; stride < size; stride <<= 1) {
    const group = stride * 2;
    const inc = size / group;
    for (let base = 0; base < size; base += group) {
      for (let p = base, t = 0; p < base + stride; p++, t += inc) {
        const q = p + stride,
          a = cosine[t],
          b = sine[t];
        const u = r[q] * a - i[q] * b,
          v = r[q] * b + i[q] * a;
        r[q] = r[p] - u;
        i[q] = i[p] - v;
        r[p] += u;
        i[p] += v;
      }
    }
  }
  for (let k = 0; k < out.length; k++) out[k] = r[k] * r[k] + i[k] * i[k];
}

export function mels(audio) {
  const n = frames(audio.length) * 2;
  if (audio.length > 60 * srate) throw Error("Slice a short region before analysis.");
  let avg = 0,
    ss = 0;
  for (let i = 0; i < audio.length; i++) avg += audio[i];
  avg /= audio.length;
  for (let i = 0; i < audio.length; i++) ss += (audio[i] - avg) ** 2;
  const inv = 1 / Math.sqrt(ss / audio.length + 1e-7);
  if (!Number.isFinite(inv + avg)) throw Error("Damaged audio.");
  const r = d64(size),
    im = d64(size),
    power = d64(size / 2 + 1),
    logs = d64(n * bands),
    mu = d64(bands);
  for (let t = 0; t < n; t++) {
    r.fill(0);
    im.fill(0);
    const start = (t * step) / 2 - 80;
    const a = Math.max(0, -start),
      b = Math.min(width, audio.length - start);
    for (let k = a; k < b; k++) r[reverse[k]] = (audio[start + k] - avg) * inv * taper[k];
    energy(r, im, power);
    for (let j = 0; j < bands; j++) {
      const [indices, weights] = bank[j];
      let x = 0;
      for (let z = 0; z < indices.length; z++) x += power[indices[z]] * weights[z];
      const value = Math.log(Math.max(1e-6, x));
      mu[j] += value;
      logs[t * bands + j] = value;
    }
  }
  const out = new Float32Array(logs.length);
  for (let k = 0; k < logs.length; k++) {
    out[k] = Math.max(-6, Math.min(6, 0.39 * (logs[k] - (0.82 * mu[k % bands]) / n - 0.3)));
  }
  return out;
}
