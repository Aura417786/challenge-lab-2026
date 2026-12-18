import { affinity, W, H, size } from "./scan.mjs";
import { sample } from "./align.mjs";
const tile = 8,
  tx = W / tile,
  ty = H / tile;

function dilate(src) {
  const peak = new Uint8Array(size);
  for (let i = W + 1; i < size - W - 1; i++) {
    peak[i] = Math.max(
      src[i],
      src[i + 1],
      src[i - 1],
      src[i + W],
      src[i - W],
      src[i + W - 1],
      src[i + W + 1],
      src[i - W - 1],
      src[i - W + 1],
    );
  }
  return peak;
}
function top(grid, count = 7) {
  let points = [],
    squares = 0,
    total = 0,
    peak = 0,
    activity = 0;
  for (let y = 0, n = 0; y < ty; y++)
    for (let x = 0; x < tx; x++, n++) {
      const value = grid[n];
      if (value > 0) {
        squares += value * value;
        total += value;
        peak = Math.max(peak, value);
      }
      if (value > 80) activity++;
      if (value < 26) continue;
      let power = 0,
        mx = 0,
        my = 0;
      for (let j = Math.max(y - 1, 0); j <= Math.min(y + 1, ty - 1); j++)
        for (let i = Math.max(x - 1, 0); i <= Math.min(x + 1, tx - 1); i++) {
          const v = grid[j * tx + i];
          power += v;
          mx += v * ((i + 0.5) * tile);
          my += v * ((j + 0.5) * tile);
        }
      points.push({
        x: Math.round(mx / power),
        y: Math.round(my / power),
        power,
      });
    }
  points.sort((a, b) => b.power - a.power);
  const hot = [];
  for (const p of points) {
    if (hot.every((h) => (p.x - h.x) ** 2 + (p.y - h.y) ** 2 > 32 ** 2))
      hot.push(p);
    if (hot.length === count) break;
  }
  return {
    hot,
    peak,
    total,
    activity,
    concentration: squares / (total * total || 1),
  };
}
export function baseline(a, b) {
  // Initial coarse method. Nearby thumbnails are considered repeats.
  return affinity(a, b) >= 0.975;
}
export function describe(a, b, m) {
  const left = a.pyramid[0],
    right = b.pyramid[0],
    d1 = dilate(left),
    d2 = dilate(right);
  const cells = new Float32Array(tx * ty),
    strict = new Float32Array(tx * ty),
    tints = new Float32Array(tx * ty);
  const heat = new Uint8Array(size);
  let sx = 0,
    sy = 0,
    dot = 0,
    count = 0,
    miss = 0,
    border = 0,
    active = 0,
    tail = 0,
    strong = 0,
    gapSum = 0,
    chromatic = 0;
  let scale = 0,
    raw = 0,
    greatest = 0,
    missedInk = 0;
  for (let y = 1; y < H - 1; y++) {
    const v = ((y + 0.5) * 2) / H - 1;
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x,
        u = ((x + 0.5) * 2) / W - 1;
      const xx = x + m[0] + m[2] * u + m[3] * v,
        yy = y + m[1] + m[4] * u + m[5] * v;
      const ca = left[i];
      if (xx < 1 || yy < 1 || xx >= W - 2 || yy >= H - 2) {
        miss++;
        missedInk += ca;
        continue;
      }
      const ix = xx | 0,
        iy = yy | 0,
        fx = xx - ix,
        fy = yy - iy,
        k = iy * W + ix;
      const cb = sample(right, k, W, fx, fy);
      const err = Math.abs(ca - cb),
        ink = ca + cb;
      dot += ca * cb;
      sx += ca * ca;
      sy += cb * cb;
      scale += ink;
      raw += err;
      if (ink > 35) active++;
      const dr = Math.abs(a.red[i] - sample(b.red, k, W, fx, fy)),
        db = Math.abs(a.blue[i] - sample(b.blue, k, W, fx, fy));
      const color = Math.max(0, Math.max(dr, db) - 18);
      if (err < 17 && color < 7) continue;
      const gap = Math.max(ca - sample(d2, k, W, fx, fy), cb - d1[i], 0);
      if (gap > 45) tail++;
      if (gap > 108) strong++;
      gapSum += gap;
      greatest = Math.max(greatest, gap);
      const cell = (y >> 3) * tx + (x >> 3);
      strict[cell] += Math.max(0, err - 75);
      if (color > 0) {
        tints[cell] += color;
        chromatic += color;
      }
      const diff = Math.max(Math.max(0, gap - 24), color * 1.7);
      if (diff < 5) continue;
      const weight = diff * (diff / 154 + 0.35);
      heat[i] = Math.min(255, Math.round(weight));
      cells[cell] += weight;
      count++;
      if (x < 12 || y < 12 || x > W - 13 || y > H - 13) border += weight;
    }
  }
  const main = top(cells),
    fine = top(strict, 2),
    color = top(tints, 2);
  const regions = main.hot.length ? main.hot : fine.hot.slice(0, 2);
  const ratio = (x, y) => (Math.min(x, y) + 0.0001) / (Math.max(x, y) + 0.0001);
  const features = {
    residual: raw / (scale || 1),
    correlation: dot / Math.sqrt(sx * sy || 1),
    affinity: affinity(a, b),
    texture: Math.min(a.texture, b.texture),
    textureRatio: ratio(a.texture, b.texture),
    contrast: Math.min(a.contrast, b.contrast),
    densityRatio: ratio(a.density, b.density),
    sharpRatio: ratio(a.sharp, b.sharp),
    sharpness: Math.min(a.sharp, b.sharp),
    boundary: Math.max(a.border, b.border),
    shift: Math.hypot(m[0], m[1]),
    distortion: Math.hypot(...m.slice(2)),
    areaLost: miss / size,
    lostInk: missedInk / (scale + missedInk || 1),
    strictPeak: fine.peak,
    strictTotal: fine.total / (active || 1),
    strictFocus: fine.concentration,
    colorPeak: color.peak,
    colorTotal: chromatic / size,
    colorFocus: color.concentration,
    count,
    tail,
    strong,
    gap: gapSum / (scale || 1),
    greatest,
    peak: main.peak,
    total: main.total,
    active: main.activity,
    focus: main.concentration,
    edgeRatio: border / (main.total || 1),
    peakInk: main.peak / (scale || 1),
    cluster: main.hot[0]?.power || 0,
    runner: main.hot[1]?.power || 0,
    seventh: main.hot[6]?.power || 0,
    localDominance: (main.hot[0]?.power || 0) / (main.total || 1),
    decisive: (main.hot[0]?.power || 0) / ((main.hot[1]?.power || 0) + 16),
  };
  return {
    features,
    hot: regions.map((r) => ({ ...r, power: Math.round(r.power) })),
    heat,
  };
}
