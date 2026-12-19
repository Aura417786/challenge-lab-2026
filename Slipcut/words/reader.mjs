// A bounded local executor for one specific trained GRU. No model-supplied code.
import { vector } from "./dot.mjs";
import { alphabet, mels } from "./phonetics.mjs";
const SZ = 128,
  A = alphabet.length,
  threshold = 60 * 16000;
const check = (test) => {
  if (!test) throw Error("Invalid letter model or input.");
};
const limit = 1024;
export class Product {
  constructor(count, route = "auto") {
    check(
      Number.isSafeInteger(count) &&
        count > 0 &&
        count < 10_000_000 &&
        ["js", "auto", "simd"].includes(route),
    );
    this.mode = "js";
    this.end = count;
    this.top = 0;
    if (route !== "js") {
      try {
        const raw = Uint8Array.from(atob(vector), (x) => x.charCodeAt(0));
        const { memory, product } = new WebAssembly.Instance(new WebAssembly.Module(raw), {})
          .exports;
        memory.grow(Math.ceil((count + 2 * limit) / 16384));
        this.v = new Float32Array(memory.buffer);
        this.compute = product;
        this.mode = "simd";
      } catch {
        if (route === "simd") throw Error("Vector operations unavailable.");
      }
    }
    if (!this.v) this.v = new Float32Array(count);
  }
  space(n) {
    check(Number.isSafeInteger(n) && n > 0 && this.top + n <= this.end);
    this.top += n;
    return this.v.subarray(this.top - n, this.top);
  }
  run(mat, b, x, out) {
    const n = x.length,
      m = out.length;
    check(
      n <= limit &&
        n > 0 &&
        n % 16 === 0 &&
        m > 0 &&
        m <= limit &&
        mat.length === n * m &&
        b.length === m &&
        mat.buffer === this.v.buffer &&
        b.buffer === this.v.buffer,
    );
    if (this.mode === "simd") {
      this.v.set(x, this.end);
      const pos = this.end + limit;
      this.compute(mat.byteOffset, this.end * 4, b.byteOffset, pos * 4, n * 4, m);
      out.set(this.v.subarray(pos, pos + m));
      return;
    }
    for (let j = 0, k = 0; j < m; j++) {
      let s = b[j];
      for (let i = 0; i < n; i += 4) {
        s += mat[k] * x[i] + mat[k + 1] * x[i + 1] + mat[k + 2] * x[i + 2] + mat[k + 3] * x[i + 3];
        k += 4;
      }
      out[j] = s;
    }
  }
}

function normalize(v, weight, bias, positive) {
  const n = v.length;
  let s = 0,
    ss = 0;
  for (let j = 0; j < n; j++) s += v[j];
  const mu = s / n;
  for (let j = 0; j < n; j++) ss += (v[j] - mu) ** 2;
  const inv = 1 / Math.sqrt(ss / n + 1e-5);
  for (let j = 0; j < n; j++) {
    const x = weight[j] * (v[j] - mu) * inv + bias[j];
    v[j] = positive ? Math.max(0, x) : x;
  }
}
const sigma = (x) => 1 / (1 + Math.exp(-x));

function loop(pool, block, hidden, from, x, y, steps) {
  const { ih, hh, bi, bh } = block;
  const u = new Float32Array(3 * hidden),
    r = new Float32Array(u.length),
    state = new Float32Array(hidden);
  for (let t = 0; t < steps; t++) {
    const row = (from ? steps - 1 - t : t) * hidden * 2;
    pool.run(ih, bi, x.subarray(row, row + 2 * hidden), u);
    pool.run(hh, bh, state, r);
    for (let i = 0; i < hidden; i++) {
      const reset = sigma(u[i] + r[i]);
      const keep = sigma(u[hidden + i] + r[hidden + i]);
      const value = Math.tanh(u[2 * hidden + i] + reset * r[2 * hidden + i]);
      state[i] = value + keep * (state[i] - value);
    }
    y.set(state, row + from * hidden);
  }
}

export function listen(raw, route = "auto") {
  check(raw instanceof Uint8Array && raw.length >= 16 && raw.length <= 10_000_000);
  check(String.fromCharCode(...raw.subarray(0, 8)) === "SCLETT01");
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const h = view.getUint16(8, true),
    depth = view.getUint16(10, true),
    wide = h * 2;
  check(
    h >= 16 &&
      h <= 256 &&
      h % 16 === 0 &&
      depth >= 1 &&
      depth <= 5 &&
      view.getUint16(12, true) === SZ &&
      view.getUint16(14, true) === A,
  );
  const matrices = wide * 3 * SZ + depth * 2 * 3 * h * 3 * h + A * wide;
  const shifts = wide + 2 * wide + depth * 2 * 6 * h + 2 * wide + A;
  const factors = wide + depth * 2 * 6 * h + A;
  check(16 + matrices + 4 * (shifts + factors) === raw.length);
  const pool = new Product(matrices + shifts, route);
  let pos = 16;
  function number() {
    const x = view.getFloat32(pos, true);
    pos += 4;
    check(Number.isFinite(x) && Math.abs(x) < 512);
    return x;
  }
  function param(m, n = 0) {
    const v = pool.space(m * (n || 1));
    if (!n) {
      for (let i = 0; i < m; i++) v[i] = number();
    } else {
      const a = new Float32Array(m);
      for (let j = 0; j < m; j++) {
        a[j] = number();
        check(a[j] > 0);
      }
      for (let j = 0, k = 0; j < m; j++) {
        for (let z = 0; z < n; z++) v[k++] = a[j] * view.getInt8(pos++);
      }
    }
    return v;
  }
  const intro = param(wide, 3 * SZ),
    offset = param(wide),
    scale = param(wide),
    shift = param(wide);
  const layers = Array.from({ length: depth }, () =>
    Array.from({ length: 2 }, () => ({
      ih: param(3 * h, wide),
      hh: param(3 * h, h),
      bi: param(3 * h),
      bh: param(3 * h),
    })),
  );
  const gamma = param(wide),
    beta = param(wide),
    head = param(A, wide),
    bias = param(A);
  check(pos === raw.length && pool.top === pool.end);
  function forward(features) {
    const steps = features.length / SZ;
    check(
      features instanceof Float32Array &&
        steps > 0 &&
        Number.isInteger(steps) &&
        steps <= threshold / 320,
    );
    let x = new Float32Array(steps * wide),
      y = new Float32Array(x.length);
    const padded = new Float32Array(features.length + 2 * SZ);
    padded.set(features, SZ);
    for (let i = 0; i < steps; i++) {
      const row = x.subarray(i * wide, (i + 1) * wide);
      pool.run(intro, offset, padded.subarray(i * SZ, (i + 3) * SZ), row);
      normalize(row, scale, shift, true);
    }
    for (const [one, two] of layers) {
      loop(pool, one, h, 0, x, y, steps);
      loop(pool, two, h, 1, x, y, steps);
      const q = x;
      x = y;
      y = q;
    }
    const output = new Float32Array(steps * A);
    for (let i = 0; i < steps; i++) {
      const row = x.subarray(i * wide, (i + 1) * wide);
      normalize(row, gamma, beta, false);
      pool.run(head, bias, row, output.subarray(i * A, (i + 1) * A));
    }
    check(output.every(Number.isFinite));
    return output;
  }
  return { mode: pool.mode, h, depth, forward, score: (audio) => forward(mels(audio)) };
}
