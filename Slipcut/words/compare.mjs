// Test one supplied line in its own audio window. The decoder and any
// intermediate character stream stay inside this worker.
import { alphabet, clean, readLetters } from "./phonetics.mjs";
const V = alphabet.length;
const blank = 0;
const space = 1;
const quote = alphabet.indexOf("'");
const isLetter = (k) => k > space && k !== quote;
const check = (v) => {
  if (!v) throw Error("Cannot compare this line with the audio.");
};
const letters = (s) => s.replace(/[^A-Z]/g, "");
export function scope(raw, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0.62 || seconds > 18) return "duration";
  if (typeof raw !== "string" || raw.length > 600 || /[\p{N}\[\]<>♪♫]/u.test(raw))
    return "format";
  if (/[\p{L}\p{M}]/u.test(raw.replace(/[A-Za-z]/g, ""))) return "language";
  const t = clean(raw);
  if (letters(t).length < 8 || t.split(" ").length < 2 || t.length > 270) return "length";
  return null;
}
export function lineWindow(cues, i, size) {
  const cue = cues[i];
  check(
    cue &&
      Number.isSafeInteger(size) &&
      cue.start >= 0 &&
      cue.end > cue.start &&
      Number.isFinite(cue.end),
  );
  const left = i > 0 ? Math.round(8 * (cues[i - 1].end + cue.start)) : 0;
  const right = i + 1 < cues.length ? Math.round(8 * (cues[i + 1].start + cue.end)) : size;
  const lo = Math.max(0, left, Math.round(cue.start * 16) - 2240);
  const hi = Math.min(size, right, Math.round(cue.end * 16) + 2240);
  check(
    lo < hi &&
      lo <= Math.round(cue.start * 16) &&
      hi >= Math.min(size, Math.round(cue.end * 16)),
  );
  return [lo, hi];
}

export function edit(a, b) {
  const m = b.length;
  let p = new Uint16Array(m + 1),
    q = new Uint16Array(m + 1);
  for (let i = 0; i <= m; i++) p[i] = i;
  for (let i = 1; i <= a.length; i++) {
    q[0] = i;
    for (let j = 1; j <= m; j++)
      q[j] = Math.min(p[j - 1] + Number(a[i - 1] !== b[j - 1]), p[j] + 1, q[j - 1] + 1);
    const tmp = p;
    p = q;
    q = tmp;
  }
  return p[m];
}

export function prior(z) {
  check(
    z instanceof Float32Array &&
      z.length >= V &&
      z.length % V === 0 &&
      z.length <= V * 1100 &&
      z.every(Number.isFinite),
  );
  const n = z.length / V;
  const path = new Uint8Array(n),
    gap = new Float32Array(z.length);
  let confidence = 0,
    active = 0;
  for (let i = 0; i < n; i++) {
    const pos = i * V;
    let best = pos;
    for (let j = 1; j < V; j++) if (z[pos + j] > z[best]) best = pos + j;
    const k = best - pos;
    path[i] = k;
    let norm = 0;
    for (let j = 0; j < V; j++) {
      const d = Math.max(0, z[best] - z[pos + j]);
      gap[pos + j] = Math.min(16, d);
      norm += Math.exp(-d);
    }
    if (isLetter(k)) {
      confidence += 1 / norm;
      active++;
    }
  }
  return { frames: n, path, gap, confidence: active ? confidence / active : 0, active };
}

// Dynamic program for negative log probability relative to the unconstrained
// best path. A repeated letter needs an intervening blank. Backtrack only
// through reachable states to count direct acoustic support per reference word.
export function align(obs, text, details = false) {
  const { frames: n, path, gap } = obs;
  check(
    typeof text === "string" && text.length > 0 && text.length <= 270 && clean(text) === text,
  );
  const ids = Array.from(text, (c) => (c === " " ? space : alphabet.indexOf(c)));
  check(ids.every((v) => v > 0));
  const direct = letters(readLetters(path));
  const written = letters(text);
  const edits = edit(written, direct);
  const common = {
    letters: written.length,
    read: direct.length,
    edits,
    confidence: obs.confidence,
    frames: n,
  };
  const size = ids.length * 2 + 1;
  const states = new Uint8Array(size);
  let need = ids.length;
  for (let j = 0; j < ids.length; j++) {
    states[2 * j + 1] = ids[j];
    if (j && ids[j] === ids[j - 1]) need++;
  }
  if (n < need) return { ...common, impossible: true, hits: 0, cost: 16, words: [] };
  const back = new Uint8Array(size * n);
  let a = new Float32Array(size).fill(Infinity),
    b = new Float32Array(size);
  a[0] = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < size; j++) {
      let best = a[j],
        jump = 0;
      if (j > 0 && a[j - 1] < best) {
        best = a[j - 1];
        jump = 1;
      }
      if (j >= 2 && states[j] !== blank && states[j] !== states[j - 2] && a[j - 2] < best) {
        best = a[j - 2];
        jump = 2;
      }
      b[j] = best + gap[i * V + states[j]];
      back[i * size + j] = jump;
    }
    const tmp = a;
    a = b;
    b = tmp;
  }
  let j = a[size - 1] <= a[size - 2] ? size - 1 : size - 2;
  const total = a[j];
  check(Number.isFinite(total));
  const peaks = new Float32Array(ids.length).fill(Infinity);
  const when = new Int16Array(ids.length).fill(-1);
  const costByFrame = details ? new Float32Array(n) : null;
  let forcedRest = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (details) costByFrame[i] = gap[i * V + states[j]];
    if (j & 1) {
      const code = j >> 1,
        p = gap[i * V + states[j]];
      if (p <= peaks[code]) {
        peaks[code] = p;
        when[code] = i;
      }
    } else forcedRest += gap[i * V];
    j -= back[i * size + j];
  }
  check(j === 0 && peaks.every(Number.isFinite));
  let hit = 0,
    close = 0,
    prob = 0;
  const words = [];
  let at = 0;
  for (const part of text.split(" ")) {
    const entry = {
      letters: 0,
      hits: 0,
      close: 0,
      frame: when[at],
      endFrame: when[at + part.length - 1],
    };
    for (let k = 0; k < part.length; k++) {
      if (!isLetter(ids[at + k])) continue;
      entry.letters++;
      const amount = peaks[at + k];
      if (amount === 0) {
        hit++;
        entry.hits++;
      }
      if (amount <= 1.5) {
        close++;
        entry.close++;
      }
      prob += Math.exp(-amount);
    }
    words.push(entry);
    at += part.length + 1;
  }
  return {
    ...common,
    impossible: false,
    words,
    ...(details ? { costByFrame, when, peaks } : {}),
    hits: hit,
    near: close,
    evidence: prob / Math.max(1, written.length),
    cost: total / Math.max(1, written.length),
    rests: forcedRest / Math.max(1, written.length),
  };
}
