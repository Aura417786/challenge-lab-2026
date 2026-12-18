// All comparison coordinates are in this normalized grid. Rendering uses normalized fractions.
export const W = 576,
  H = 768;
export const size = W * H;
const clamp = (u) => Math.max(0, Math.min(255, Math.round(u)));
export function down(a, w, h) {
  const target = new Uint8Array((w * h) >> 2);
  for (let y = 0, j = 0; y < h; y += 2) {
    for (let x = 0, i = y * w; x < w; x += 2, i += 2) {
      target[j++] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1] + 2) >> 2;
    }
  }
  return target;
}
function quantile(bins, q) {
  let left = Math.ceil(q * size);
  for (let i = 0; i < 256; i++) if ((left -= bins[i]) <= 0) return i;
  return 255;
}
export function scan(bytes, w = W, h = H) {
  if (
    !(bytes instanceof Uint8ClampedArray || bytes instanceof Uint8Array) ||
    w !== W ||
    h !== H ||
    bytes.length !== 4 * size
  )
    throw Error("Expected a normalized RGBA page.");
  const lum = new Uint8Array(size),
    red = new Int8Array(size),
    blue = new Int8Array(size);
  const bins = new Uint32Array(256);
  const sat = new Uint32Array((W + 1) * (H + 1));
  for (let y = 0, n = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++, n++) {
      const off = n * 4,
        a = bytes[off + 3],
        c = 255 - a;
      const r = c + (bytes[off] * a) / 255,
        g = c + (bytes[off + 1] * a) / 255,
        b = c + (bytes[off + 2] * a) / 255;
      const v = (r * 54 + g * 183 + b * 19 + 0.5 * 256) >> 8;
      lum[n] = v;
      bins[v]++;
      red[n] = Math.round((r - g) * 0.49);
      blue[n] = Math.round((b - g) * 0.49);
      row += v;
      const pos = y * (W + 1) + x + 1;
      sat[pos + W + 1] = sat[pos] + row;
    }
  }
  const white = quantile(bins, 0.89),
    black = quantile(bins, 0.0035);
  const scale = 235 / Math.max(92, white - black);
  const ink = new Uint8Array(size);
  const thumb = new Float32Array(24 * 32);
  let pen = 0,
    border = 0,
    amount = 0,
    sharp = 0,
    edges = 0;
  for (let y = 0, n = 0; y < H; y++) {
    const a = Math.max(0, y - 12) * (W + 1),
      b = Math.min(H, y + 13) * (W + 1);
    for (let x = 0; x < W; x++, n++) {
      const l = Math.max(0, x - 12),
        r = Math.min(W, x + 13);
      const mean =
        ((sat[b + r] - sat[a + r] - sat[b + l] + sat[a + l]) * (W + 1)) /
        ((b - a) * (r - l));
      const delta = (mean * 0.91 + white * 0.09 - lum[n] - 2) * scale;
      const v = clamp(delta);
      ink[n] = v;
      const idx = ((y / 24) | 0) * 24 + ((x / 24) | 0);
      thumb[idx] += v;
      amount += v;
      if (v > 38) pen++;
      if (x < 9 || y < 9 || x > W - 10 || y > H - 10) border += v;
      if (x && x < W - 1 && y && y < H - 1) {
        const h = lum[n + 1] - lum[n - 1],
          v = lum[n + W] - lum[n - W];
        const e = h * h + v * v;
        if (e > 32 * 32) {
          const z =
            4 * lum[n] - lum[n - 1] - lum[n + 1] - lum[n - W] - lum[n + W];
          sharp += z * z;
          edges += e;
        }
      }
    }
  }
  let norm = 0;
  for (let i = 0; i < thumb.length; i++) {
    thumb[i] = Math.sqrt(thumb[i]);
    norm += thumb[i] ** 2;
  }
  for (let i = 0; i < thumb.length; i++) thumb[i] /= Math.sqrt(norm) || 1;
  const pyramid = [ink];
  for (let i = 0; i < 3; i++) pyramid.push(down(pyramid[i], W >> i, H >> i));
  return {
    pyramid,
    thumb,
    red,
    blue,
    sharp: sharp / (edges || 1),
    texture: pen / size,
    contrast: white - black,
    border: border / (amount || 1),
    density: amount / size / 255,
  };
}
export function affinity(a, b) {
  let v = 0;
  for (let i = 0; i < a.thumb.length; i++) v += a.thumb[i] * b.thumb[i];
  return Math.min(1, v);
}
export function pack(a) {
  return [...a.pyramid, a.red, a.blue, a.thumb].map((x) => x.buffer);
}
