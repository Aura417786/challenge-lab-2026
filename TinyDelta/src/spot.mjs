// Second look for the lens only. This never changes the classifier, the advice,
// the number of pages or the user's selections. Keep edge alternatives visible.
import { W, H, size } from "./scan.mjs";
import { sample } from "./align.mjs";
function inflate(src, r = 2) {
  const tmp = new Uint8Array(size),
    out = new Uint8Array(size);
  for (let j = 0; j < H; j++)
    for (let i = r + j * W; i < (j + 1) * W - r; i++) {
      let a = 0;
      for (let d = -r; d <= r; d++) a = Math.max(a, src[i + d]);
      tmp[i] = a;
    }
  for (let i = r * W; i < size - r * W; i++) {
    let a = 0;
    for (let d = -r; d <= r; d++) a = Math.max(a, tmp[i + d * W]);
    out[i] = a;
  }
  return out;
}
export function searchInk(a, b, m) {
  const ca = a.pyramid[0],
    cb = b.pyramid[0];
  const da = inflate(ca),
    db = inflate(cb);
  const cells = new Float64Array(size / (6 * 6)),
    stride = W / 6;
  for (let y = 4; y < H - 5; y++) {
    const v = ((y + 0.5) * 2) / H - 1;
    for (let x = 4; x < W - 5; x++) {
      const i = x + y * W,
        u = ((x + 0.5) * 2) / W - 1;
      const xx = x + m[0] + u * m[2] + v * m[3],
        yy = y + m[1] + u * m[4] + v * m[5];
      if (xx < 4 || yy < 4 || xx >= W - 5 || yy >= H - 5) continue;
      const p = xx | 0,
        q = yy | 0,
        k = p + W * q,
        fx = xx - p,
        fy = yy - q;
      const right = sample(cb, k, W, fx, fy);
      const left = ca[i];
      let amount = 0;
      if (left > 50 || right > 50)
        amount = Math.max(
          left - 1.18 * sample(db, k, W, fx, fy),
          right - 1.18 * da[i],
        );
      const red = Math.abs(a.red[i] - sample(b.red, k, W, fx, fy));
      const blue = Math.abs(a.blue[i] - sample(b.blue, k, W, fx, fy));
      const color = Math.max(red, blue);
      const saliency = Math.max(amount - 43, (color - 34) * 2.3);
      if (saliency <= 0) continue;
      const margin = Math.min(x, y, W - x, H - y, xx, yy, W - xx, H - yy);
      const w = margin >= 17 ? 1 : Math.max(0.25, (margin / 17) ** 2);
      cells[((x / 6) | 0) + ((y / 6) | 0) * stride] += saliency ** 1.75 * w;
    }
  }
  const points = [];
  for (let y = 1; y < H / 6 - 1; y++)
    for (let x = 1; x < stride - 1; x++) {
      if (cells[y * stride + x] < 75) continue;
      let mass = 0,
        mx = 0,
        my = 0;
      for (let r = y - 1; r <= y + 1; r++)
        for (let t = x - 1; t <= x + 1; t++) {
          const v = cells[r * stride + t];
          mass += v;
          mx += (t + 0.5) * 6 * v;
          my += (r + 0.5) * 6 * v;
        }
      if (mass > 3800)
        points.push({
          x: Math.round(mx / mass),
          y: Math.round(my / mass),
          power: Math.round(mass),
        });
    }
  points.sort((a, b) => b.power - a.power);
  const result = [];
  for (const p of points) {
    if (result.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 24))
      result.push(p);
    if (result.length === 3) break;
  }
  return result;
}
export function magnify(a, b, report) {
  if (report.advice === "repeat") return { ...report, hot: [] };
  const extra = searchInk(a, b, report.map);
  if (!extra.length) return report;
  const hot = [extra[0]];
  for (const p of [...report.hot, ...extra.slice(1)]) {
    if (hot.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 18)) hot.push(p);
  }
  return { ...report, hot };
}
