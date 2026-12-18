// One feature implementation serves training, browser inference and the CLI.
export const RATE = 16000,
  FRAME = 320,
  STEP = 20;
const LAGS = [1, 3, 7, 11, 17, 23, 31, 45, 61, 80, 101, 129];
export function downmix(channels, rate) {
  if (
    !channels.length ||
    !Number.isFinite(rate) ||
    rate < 4000 ||
    rate > 192000
  )
    throw Error("Unsupported audio rate.");
  const n = channels[0].length;
  if (!channels.every((c) => c.length === n))
    throw Error("Mismatched channels.");
  const step = rate / RATE;
  const out = new Float32Array(Math.floor(n / step));
  for (const channel of channels) {
    for (let i = 0; i < out.length; i++) {
      // Integrate over the exact source window, including fractional edges.
      const from = i * step,
        to = (i + 1) * step;
      let x = 0;
      for (let j = Math.floor(from); j < Math.min(n, to); j++) {
        const weight = Math.min(j + 1, to) - Math.max(j, from);
        x += channel[j] * weight;
      }
      out[i] += x / (step * channels.length);
    }
  }
  return out;
}
export function waveBins(signal, n) {
  return Float32Array.from({ length: n }, (_, i) => {
    const start = Math.floor((i * signal.length) / n),
      end = Math.floor(((i + 1) * signal.length) / n);
    let peak = 0;
    for (let j = start; j < end; j++)
      peak = Math.max(peak, Math.abs(signal[j]));
    return peak;
  });
}
const db = (x) => 10 * Math.log10(Math.max(x, 1e-12));
function frame(x, from) {
  const n = Math.min(FRAME, x.length - from);
  let e = 0,
    peak = 0,
    abs = 0,
    zero = 0,
    tilt = 0,
    slow = 0,
    fast = 0,
    low = 0,
    mid = 0,
    high = 0,
    part = 0,
    mn = 1e20,
    mx = 0;
  for (let i = 0; i < n; i++) {
    const v = x[from + i],
      u = i ? x[from + i - 1] : 0;
    const p = v * v;
    e += p;
    peak = Math.max(peak, p);
    abs += Math.abs(v);
    if (i > 0 && u < 0 !== v < 0) zero++;
    tilt += (v - u) ** 2;
    slow += 0.14 * (v - slow);
    fast += 0.52 * (v - fast);
    low += slow * slow;
    mid += (fast - slow) ** 2;
    high += (v - fast) ** 2;
    part += p;
    if (i % 80 === 79 || i + 1 === n) {
      mn = Math.min(mn, part);
      mx = Math.max(mx, part);
      part = 0;
    }
  }
  e += 1e-12;
  const a = [
    db(e / n),
    zero / n,
    tilt / e,
    low / e,
    mid / e,
    high / e,
    Math.sqrt((peak * n) / e),
    abs / Math.sqrt(n * e),
    db(mx) - db(mn),
  ];
  let best = 0;
  for (const lag of LAGS) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += x[from + i] * x[from + i - lag];
    const c = sum / e;
    if (lag >= 31) best = Math.max(best, c);
    a.push(c);
  }
  a.push(best);
  return a;
}
const quantile = (s, q) =>
  s[Math.max(0, Math.min(Math.floor(q * s.length), s.length - 1))];
export function extract(audio) {
  if (!audio.length) throw Error("Empty audio.");
  const raw = Array.from({ length: Math.ceil(audio.length / FRAME) }, (_, i) =>
    frame(audio, i * FRAME),
  );
  const levels = raw.map((r) => r[0]).sort((a, b) => a - b);
  const bottom = quantile(levels, 0.1),
    top = quantile(levels, 0.93);
  for (const [i, v] of raw.entries()) {
    v.push(v[0] - bottom, v[0] - top);
    for (const k of [3, 10, 26]) {
      let hi = -Infinity,
        lo = Infinity,
        s = 0,
        fluct = 0,
        zc = 0,
        count = 0;
      for (
        let j = Math.max(0, i - k);
        j <= Math.min(i + k, raw.length - 1);
        j++
      ) {
        const q = raw[j][0];
        hi = Math.max(hi, q);
        lo = Math.min(lo, q);
        s += q;
        fluct += j ? Math.abs(q - raw[j - 1][0]) : 0;
        zc += raw[j][1];
        count++;
      }
      v.push(
        hi - lo,
        v[0] - hi,
        hi - top,
        s / count - top,
        fluct / count,
        zc / count,
      );
    }
  }
  return raw;
}
export function scoreFrames(matrix, model) {
  return Float32Array.from(matrix, (features) => {
    let score = model.bias;
    for (const tree of model.trees) {
      let node = tree[0];
      while (node[0] >= 0)
        node = tree[features[node[0]] <= node[1] ? node[2] : node[3]];
      score += node[4];
    }
    return 1 / (1 + Math.exp(-score));
  });
}
