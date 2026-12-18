import { W, H, size } from "./scan.mjs";
import { sample } from "./align.mjs";

// A blur or a small displacement often leaves net ink roughly unchanged.
// Compute regional ink on each side. Contrast against a wider neighbourhood
// then search for compact, one-direction differences at two scales.
const stride = W + 1,
  buffer = stride * (H + 1);
function sum(a, x, y, r) {
  const i = (y - r) * stride + x - r,
    m = 2 * r,
    n = m * stride;
  return a[i] + a[i + n + m] - a[i + n] - a[i + m];
}
export function mass(a, b, m) {
  const p = new Float64Array(buffer),
    q = new Float64Array(buffer),
    valid = new Uint32Array(buffer);
  const A = a.pyramid[0],
    B = b.pyramid[0];
  for (let y = 0; y < H; y++) {
    const v = ((y + 0.5) * 2) / H - 1;
    let z = 0,
      za = 0,
      zb = 0;
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) * 2) / W - 1;
      const xx = x + m[0] + u * m[2] + v * m[3],
        yy = y + m[1] + u * m[4] + v * m[5];
      const i = y * W + x,
        j = y * stride + x + 1;
      if (xx >= 0 && yy >= 0 && xx < W - 1 && yy < H - 1) {
        const bx = Math.floor(xx),
          by = Math.floor(yy);
        const vb = sample(B, by * W + bx, W, xx - bx, yy - by);
        za += A[i];
        zb += vb;
        z++;
      }
      valid[j + stride] = valid[j] + z;
      p[j + stride] = p[j] + za;
      q[j + stride] = q[j] + zb;
    }
  }
  const features = {},
    hot = [];
  const gain = Math.max(
    0.35,
    Math.min(2.8, (p[buffer - 1] + 1) / (q[buffer - 1] + 1)),
  );
  for (const r of [4, 8]) {
    const keys = [],
      outer = r + 13;
    const candidates = [];
    let abs = 0,
      net = 0,
      power = 0,
      events = 0,
      maximum = 0,
      rawTop = 0,
      total = 0,
      n = 0,
      active = 0;
    for (let y = outer; y < H - outer; y += r >> 1)
      for (let x = outer; x < W - outer; x += r >> 1) {
        if (sum(valid, x, y, r) < 4 * r * r) continue;
        const l = sum(p, x, y, r),
          u = sum(q, x, y, r) * gain;
        if (l + u < 65) continue;
        const pa = sum(p, x, y, outer) - l,
          pb = sum(q, x, y, outer) * gain - u;
        const local = Math.max(0.72, Math.min(1.38, (pa + 3000) / (pb + 3000)));
        const d = l - u * local,
          c = Math.abs(d),
          density = l + u * local;
        // A small translation changes how much ink crosses the window edge.
        const rim =
          sum(p, x, y, r + 1) -
          sum(p, x, y, r - 1) +
          gain * (sum(q, x, y, r + 1) - sum(q, x, y, r - 1));
        const delta = Math.max(0, c - 0.031 * density - 0.029 * rim - 25 * r);
        const score = delta / Math.sqrt(1 + (density + rim * 0.74) / 1250);
        if (score > 175) {
          events++;
          candidates.push({
            x,
            y,
            power: score,
            dir: d > 0 ? "A" : "B",
            radius: r,
          });
        }
        maximum = Math.max(maximum, score);
        rawTop = Math.max(rawTop, delta);
        abs += c;
        net += d;
        power += score * score;
        total += score;
        active += density;
        n++;
      }
    candidates.sort((a, b) => b.power - a.power);
    const first = candidates[0],
      second =
        first &&
        candidates.find(
          (c) => (first.x - c.x) ** 2 + (first.y - c.y) ** 2 >= 28 * 28,
        );
    if (first) hot.push(first);
    const values = {
      mass: maximum,
      massRaw: rawTop,
      massShare: maximum / (total + 45),
      massPeak: maximum / ((second?.power || 0) + 120),
      massEvents: events / (n || 1),
      massRms: Math.sqrt(power / (n || 1)),
      massAbs: abs / (active || 1),
      massExcess: power / (total + 1),
    };
    for (const [key, value] of Object.entries(values))
      features[key + r] = value;
  }
  return { features, hot: hot.sort((a, b) => b.power - a.power) };
}
