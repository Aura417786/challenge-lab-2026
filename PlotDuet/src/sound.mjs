import { events } from "./curves.mjs";
const tau = 2 * Math.PI;
export function hz(a, y) {
  const z = a.hi === a.lo ? 0.5 : (y - a.lo) / (a.hi - a.lo);
  return 165 * 2 ** (2 * z);
}
const fade = (i, n, sz) => Math.min(1, i / sz, (n - 1 - i) / sz);
export function render(
  a,
  {
    duration = 10,
    rate = 24000,
    channels = [true, true],
    markers = true,
    mono = false,
  } = {},
) {
  if (
    duration < 0.1 ||
    duration > 60 ||
    !Number.isFinite(duration) ||
    !Number.isInteger(rate) ||
    rate < 8000 ||
    rate > 48000
  )
    throw Error("Unsupported duration or rate.");
  const n = Math.round(duration * rate),
    left = new Float32Array(n),
    right = new Float32Array(n);
  const index = (x) => Math.round(((x - a.start) / (a.end - a.start)) * n);
  for (let j = 1; j <= 2; j++) {
    if (!channels[j - 1]) continue;
    const dst = j === 1 ? left : right;
    let phase = 0;
    for (let i = 1; i < a.rows.length; i++) {
      const prev = a.rows[i - 1],
        cur = a.rows[i];
      if (prev[j] === null || cur[j] === null) continue;
      const i0 = index(prev[0]),
        i1 = index(cur[0]);
      const lower = hz(a, prev[j]),
        upper = hz(a, cur[j]);
      const ratio = Math.pow(upper / lower, 1 / Math.max(1, i1 - i0));
      const attack = i === 1 || a.rows[i - 2][j] === null;
      const release = i === a.rows.length - 1 || a.rows[i + 1][j] === null;
      let pitch = lower;
      for (let k = i0; k < i1; k++, pitch *= ratio) {
        phase = (phase + (tau * pitch) / rate) % tau;
        const level = Math.min(
          1,
          attack ? (k - i0) / (0.012 * rate) : 1,
          release ? (i1 - 1 - k) / (0.014 * rate) : 1,
        );
        const tone =
          j === 1
            ? Math.sin(phase) + 0.11 * Math.sin(2 * phase)
            : 0.87 * Math.sin(phase) +
              0.25 * Math.sin(3 * phase) +
              0.08 * Math.sin(4 * phase);
        dst[k] = 0.23 * level * tone;
      }
    }
  }
  if (markers) {
    for (const e of events(a)) {
      const begin = index(e.x),
        len = Math.round(rate * (e.kind === "cross" ? 0.15 : 0.08));
      for (let i = 0; i < len && begin + i < n; i++) {
        const t = i / rate;
        const chime =
          0.13 *
          Math.sin(tau * (e.kind === "cross" ? 1080 : 830) * t) *
          Math.exp(-20 * t) *
          Math.min(1, t * 300);
        if (channels[0]) left[begin + i] += chime;
        if (channels[1]) right[begin + i] += chime;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    left[i] = Math.tanh(left[i]) * fade(i, n, rate * 0.012);
    right[i] = Math.tanh(right[i]) * fade(i, n, rate * 0.012);
    if (mono) left[i] = right[i] = (left[i] + right[i]) * 0.66;
  }
  return { left, right, rate };
}
export function wav({ left, right, rate }) {
  const size = left.length * 4,
    out = new Uint8Array(44 + size),
    v = new DataView(out.buffer);
  const s = (p, str) => out.set(new TextEncoder().encode(str), p);
  const u = (p, n) => v.setUint32(p, n, true);
  const h = (p, n) => v.setUint16(p, n, true);
  s(0, "RIFF");
  u(4, 36 + size);
  s(8, "WAVE");
  s(12, "fmt ");
  u(16, 16);
  h(20, 1);
  h(22, 2);
  u(24, rate);
  u(28, rate * 4);
  h(32, 4);
  h(34, 16);
  s(36, "data");
  u(40, size);
  for (let i = 0; i < left.length; i++) {
    v.setInt16(44 + 4 * i, Math.round(32767 * left[i]), true);
    v.setInt16(46 + 4 * i, Math.round(32767 * right[i]), true);
  }
  return out;
}
export class Player {
  async ready() {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state !== "running") await this.ctx.resume();
  }
  stop() {
    if (this.src) {
      this.src.onended = null;
      this.src.stop();
      this.src = null;
    }
    cancelAnimationFrame(this.id);
  }
  play({ left, right, rate }, pos, callback) {
    this.stop();
    const ctx = this.ctx;
    const b = ctx.createBuffer(2, left.length, rate);
    b.copyToChannel(left, 0);
    b.copyToChannel(right, 1);
    const src = (this.src = ctx.createBufferSource());
    const gain = ctx.createGain();
    src.buffer = b;
    src.connect(gain);
    gain.connect(ctx.destination);
    const start = ctx.currentTime;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.84, start + 0.018);
    src.onended = () => {
      this.stop();
      callback(1, true);
    };
    src.start(0, pos * b.duration);
    const update = () => {
      if (src !== this.src) return;
      callback(
        Math.min(1, pos + (ctx.currentTime - start) / b.duration),
        false,
      );
      this.id = requestAnimationFrame(update);
    };
    update();
  }
  ping(a, values, channels, mono) {
    this.stop();
    for (let j = 0; j < 2; j++) {
      if (!channels[j] || values[j] === null) continue;
      const c = this.ctx,
        osc = c.createOscillator(),
        g = c.createGain(),
        pan = c.createStereoPanner();
      const t = c.currentTime + j * 0.1;
      osc.frequency.value = hz(a, values[j]);
      osc.type = j ? "triangle" : "sine";
      pan.pan.value = mono ? 0 : j ? 1 : -1;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.17, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(g);
      g.connect(pan);
      pan.connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.53);
    }
  }
}
