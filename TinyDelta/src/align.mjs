import { W, H } from "./scan.mjs";

// A point on A is compared to its matching point on B. The six numbers are in pixels.
// The last four terms describe linear changes in displacement across the page.
export function project(m, x, y) {
  const u = ((x + 0.5) * 2) / W - 1,
    v = ((y + 0.5) * 2) / H - 1;
  return [x + m[0] + m[2] * u + m[3] * v, y + m[1] + m[4] * u + m[5] * v];
}
export function sample(a, ix, w, x, y) {
  return (
    (1 - y) * (a[ix] + x * (a[ix + 1] - a[ix])) +
    y * (a[ix + w] + x * (a[ix + w + 1] - a[ix + w]))
  );
}
const bound = (x, k) => Math.max(-k, Math.min(k, x));
function solve(eq) {
  // Symmetric normal equations with small positive diagonal damping.
  for (let i = 0; i < 6; i++) {
    let pivot = i;
    for (let row = i + 1; row < 6; row++)
      if (Math.abs(eq[row * 7 + i]) > Math.abs(eq[pivot * 7 + i])) pivot = row;
    if (Math.abs(eq[pivot * 7 + i]) < 1e-7) return null;
    for (let j = i; j <= 6; j++) {
      const tmp = eq[pivot * 7 + j];
      eq[pivot * 7 + j] = eq[i * 7 + j];
      eq[i * 7 + j] = tmp;
    }
    const denom = eq[i * 7 + i];
    for (let j = i; j <= 6; j++) eq[i * 7 + j] /= denom;
    for (let k = 0; k < 6; k++) {
      if (k === i) continue;
      const ratio = eq[k * 7 + i];
      for (let j = i; j <= 6; j++) eq[k * 7 + j] -= ratio * eq[i * 7 + j];
    }
  }
  return [eq[6], eq[13], eq[20], eq[27], eq[34], eq[41]];
}
function first(a, b, alternates = []) {
  const w = W >> 3,
    h = H >> 3;
  let best = -1,
    p = [0, 0];
  // Both candidates pay for missing ink in the same central crop.
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -5; dx <= 5; dx++) {
      let ab = 0,
        aa = 1,
        bb = 1;
      const shift = dx + dy * w;
      for (let y = 6; y < h - 6; y++)
        for (let x = 6, n = y * w + x; x < w - 6; x++, n++) {
          const u = a[n],
            v = b[n + shift];
          aa += u * u;
          bb += v * v;
          ab += u * v;
        }
      const score = ab / Math.sqrt(aa * bb) - 0.00021 * (dx * dx + dy * dy);
      alternates.push({ score, dx: dx * 8, dy: dy * 8 });
      if (score > best) {
        best = score;
        p = [dx * 8, dy * 8];
      }
    }
  return [...p, 0, 0, 0, 0];
}
function refine(a, b, m, l) {
  const factor = 1 << l,
    w = W >> l,
    h = H >> l,
    step = l === 0 ? 3 : l === 1 ? 2 : 1;
  const eq = new Float64Array(42),
    j = new Float64Array(6);
  const scaled = new Float64Array(6);
  for (let it = 0; it < (l === 3 ? 14 : 8); it++) {
    let usable = 0;
    for (let q = 0; q < 6; q++) scaled[q] = m[q] / factor;
    eq.fill(0);
    for (let y = 2; y < h - 2; y += step) {
      const v = (2 * (y + 0.5)) / h - 1;
      for (let x = 2; x < w - 2; x += step) {
        const i = y * w + x,
          u = (2 * (x + 0.5)) / w - 1;
        if (a[i] + a[i + 1] + a[i - 1] + a[i + w] + a[i - w] < 14) continue;
        const k = x + scaled[0] + scaled[2] * u + scaled[3] * v,
          t = y + scaled[1] + scaled[4] * u + scaled[5] * v;
        if (k < 1 || k >= w - 2 || t < 1 || t >= h - 2) continue;
        const n = (t | 0) * w + (k | 0),
          fx = k - (k | 0),
          fy = t - (t | 0);
        const val = sample(b, n, w, fx, fy),
          err = a[i] - val;
        const sx =
          (sample(b, n + 1, w, fx, fy) -
            sample(b, n - 1, w, fx, fy) +
            a[i + 1] -
            a[i - 1]) *
          0.25;
        const sy =
          (sample(b, n + w, w, fx, fy) -
            sample(b, n - w, w, fx, fy) +
            a[i + w] -
            a[i - w]) *
          0.25;
        if (sx * sx + sy * sy < 12) continue;
        const weight = 1 / (1 + (err / (l >= 2 ? 44 : 62)) ** 2);
        j[0] = sx;
        j[1] = sy;
        j[2] = sx * u;
        j[3] = sx * v;
        j[4] = sy * u;
        j[5] = sy * v;
        for (let r = 0; r < 6; r++) {
          const d = j[r] * weight;
          for (let c = 0; c <= r; c++) eq[r * 7 + c] += d * j[c];
          eq[r * 7 + 6] += d * err;
        }
        usable++;
      }
    }
    if (usable < 32) return;
    for (let k = 0; k < 6; k++) {
      eq[k * 7 + k] += usable * 1.55;
      for (let p = 0; p < k; p++) eq[p * 7 + k] = eq[k * 7 + p];
    }
    const delta = solve(eq);
    if (!delta) break;
    const amount = Math.max(...delta.map(Math.abs)),
      alpha = Math.min(0.84, 1.25 / (amount + 1e-5));
    for (let k = 0; k < 6; k++)
      m[k] = bound(m[k] + factor * alpha * delta[k], k < 2 ? 49 : 29);
    if (amount < 0.007) break;
  }
}
// Reject periodic false maxima by trying several spatially separated seeds.
function correlate(a, b, m, l) {
  const w = W >> l,
    h = H >> l,
    s = 1 << l;
  let ab = 0,
    aa = 1,
    bb = 1;
  for (let y = 1; y < h - 1; y++) {
    const v = ((y + 0.5) * 2) / h - 1;
    for (let x = 1; x < w - 1; x++) {
      const u = ((x + 0.5) * 2) / w - 1;
      const xx = x + (m[0] + u * m[2] + v * m[3]) / s,
        yy = y + (m[1] + u * m[4] + v * m[5]) / s;
      if (xx < 0 || yy < 0 || xx >= w - 1 || yy >= h - 1) continue;
      const left = a[y * w + x],
        i = (yy | 0) * w + (xx | 0);
      const right = sample(b, i, w, xx - (xx | 0), yy - (yy | 0));
      aa += left * left;
      bb += right * right;
      ab += left * right;
    }
  }
  return ab / Math.sqrt(aa * bb);
}
export function register(a, b) {
  if (a === b || Math.min(a.texture, b.texture) < 0.0003)
    return [0, 0, 0, 0, 0, 0];
  const choices = [];
  let best = first(a.pyramid[3], b.pyramid[3], choices);
  const starts = [best.slice(0, 2)];
  for (let level = 3; level >= 1; level--)
    refine(a.pyramid[level], b.pyramid[level], best, level);
  const score = (m) => correlate(a.pyramid[1], b.pyramid[1], m, 1);
  let value = score(best);
  if (value < 0.934) {
    choices.sort((l, r) => r.score - l.score);
    for (const { dx, dy } of choices) {
      if (starts.some(([x, y]) => Math.hypot(dx - x, dy - y) < 13)) continue;
      starts.push([dx, dy]);
      if (starts.length === 8) break;
    }
    starts.push([0, 0]);
    for (let [dx, dy] of starts.slice(1)) {
      const curr = [dx, dy, 0, 0, 0, 0];
      for (let l = 3; l >= 1; l--) refine(a.pyramid[l], b.pyramid[l], curr, l);
      const q = score(curr);
      if (q > value) {
        value = q;
        best = curr;
      }
      if (value > 0.972) break;
    }
  }
  refine(a.pyramid[0], b.pyramid[0], best, 0);
  return best;
}
export function fit(a, b) {
  if (a === b || Math.min(a.texture, b.texture) < 0.0003)
    return [0, 0, 0, 0, 0, 0];
  const m = first(a.pyramid[3], b.pyramid[3]);
  for (let level = 3; level >= 0; level--)
    refine(a.pyramid[level], b.pyramid[level], m, level);
  return m;
}
