// Local 2:1 time stretch for the optional listening excerpt. Input is the
// 16 kHz mono signal before any noise reduction. Overlap two Hann halves,
// searching near the expected location for the most similar wave phase.
// The dry full-line replay always uses the original native channel buffer.
const hop = 240,
  radius = 136;
const fade = Float64Array.from(
  { length: hop },
  (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / hop),
);
function bestStart(x, out, t, aim) {
  let best = -Infinity,
    at = aim,
    power = 0;
  for (let j = 0; j < hop; j += 3) power += out[t + j] ** 2;
  if (power < 1e-9) return aim;
  for (let d = -radius; d <= radius; d++) {
    let cross = 0,
      energy = 0;
    for (let j = 0; j < hop; j += 3) {
      const v = x[aim + d + j];
      cross += out[t + j] * v;
      energy += v * v;
    }
    // The symmetric energy term also penalizes abrupt changes in loudness.
    const score =
      (2 * cross) / (power + energy + 1e-12) - 0.035 * (d / radius) ** 2;
    if (score > best) {
      at = aim + d;
      best = score;
    }
  }
  return at;
}
export function halfSpeed(pcm) {
  if (
    !(pcm instanceof Float32Array) ||
    pcm.length < 800 ||
    pcm.length > 300000 ||
    !pcm.every(Number.isFinite)
  )
    throw Error("Expected a short audio excerpt.");
  const pad = hop * 3;
  const x = new Float32Array(pcm.length + 2 * pad);
  x.set(pcm, pad);
  const len = pcm.length * 2;
  const out = new Float32Array(len + 2 * hop);
  out.set(x.subarray(pad, pad + hop));
  for (let t = 0; t < len; t += hop) {
    const ideal = pad + (t - hop) / 2;
    const at = bestStart(x, out, t, ideal);
    for (let j = 0; j < hop; j++) {
      out[t + j] = out[t + j] * (1 - fade[j]) + x[at + j] * fade[j];
      out[t + hop + j] = x[at + hop + j];
    }
  }
  return out.slice(0, len);
}
