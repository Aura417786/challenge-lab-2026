// This policy can ask an editor to listen. It never changes time or text.
import { clean, readLetters } from "./phonetics.mjs";
import { align, prior, edit, scope, lineWindow } from "./compare.mjs";
export const names = Object.freeze([
  "lettersMissing",
  "peaksMissing",
  "supportMissing",
  "cost",
  "fork",
  "confidence",
  "strength",
  "error",
  "density",
  "ratio",
  "length",
  "forceBlank",
]);
const stripped = (s) => s.replace(/[^A-Z]/g, "");
const finite = (v) => Number.isFinite(v) && Math.abs(v) < 1e4;
const assert = (t) => {
  if (!t) throw Error("Word evidence is unavailable for this review.");
};
const skip = (reason) => ({ state: "skip", reason, partner: null });

export function validateRule(r) {
  assert(
    r &&
      r.revision === 1 &&
      Array.isArray(r.names) &&
      r.names.length === names.length &&
      names.every((v, i) => v === r.names[i]),
  );
  for (const k of ["center", "weights"])
    assert(Array.isArray(r[k]) && r[k].length === names.length && r[k].every(finite));
  for (const k of ["bias", "threshold", "better", "margin"]) assert(finite(r[k]));
  assert(r.margin > 0 && r.better < r.threshold);
}

export function listenToLine(model, audio, raw, seconds = audio.length / 16000) {
  const reason = scope(raw, seconds);
  if (reason) return { reason };
  const text = clean(raw);
  if (text.split(" ").some((x) => !stripped(x).length)) return { reason: "format" };
  if (!(audio instanceof Float32Array) || audio.length < 8200 || audio.length > 300000)
    return { reason: "window" };
  let total = 0,
    power = 0;
  for (const v of audio) {
    total += v;
    power += v * v;
  }
  const variance = power / audio.length - (total / audio.length) ** 2;
  if (!Number.isFinite(variance) || variance < 1e-7) return { reason: "quiet" };
  const obs = prior(model.score(audio));
  if (obs.confidence < 0.3 || obs.active < 4) return { reason: "weak" };
  return { obs, text };
}

export function take(model, pcm, cues, i) {
  let window;
  try {
    window = lineWindow(cues, i, pcm.length);
  } catch {
    return { reason: "window" };
  }
  const c = cues[i];
  return listenToLine(model, pcm.subarray(...window), c.text, (c.end - c.start) * 0.001);
}

export function profile(obs, text) {
  const m = align(obs, text);
  if (m.impossible) return { reason: "crowded" };
  if (m.read < 4 || m.confidence < 0.3 || m.letters < 8) return { reason: "weak" };
  const n = m.letters;
  const half = Math.floor(m.words.length / 2);
  const split = text.split(" ");
  const counter = [...split.slice(half), ...split.slice(0, half)].join(" ");
  const rotated = align(obs, counter);
  const features = [
    1 - m.hits / n,
    1 - m.near / n,
    1 - m.evidence,
    Math.log1p(m.cost),
    Math.log1p(m.cost) - Math.log1p(rotated.cost),
    m.confidence,
    obs.active / m.frames,
    m.edits / Math.max(n, m.read),
    n / m.frames,
    Math.min(2, Math.abs(Math.log(m.read / n))),
    Math.log(n),
    Math.log1p(m.rests),
  ];
  assert(features.every(finite));
  return { features, letters: n, hits: m.hits };
}
export function measure(row, raw) {
  if (row.reason) return { reason: row.reason };
  const reason = scope(raw, 1);
  return reason ? { reason } : profile(row.obs, clean(raw));
}

export function classify(r, p) {
  if (p.reason) return skip(p.reason);
  let score = r.bias;
  for (let i = 0; i < names.length; i++) score += (p.features[i] - r.center[i]) * r.weights[i];
  assert(Number.isFinite(score));
  return {
    score,
    letters: p.letters,
    hits: p.hits,
    state: score >= r.threshold ? "flag" : "clear",
    partner: null,
  };
}
// The reference only competes with other flagged, unique lines. Compare the
// best lexical candidates a second time on the full sequence. Duplicate
// text, asymmetric evidence or a marginal change cannot create a pairing.
function alternative(rows, decisions, candidates, i, r) {
  const row = rows[i];
  const audio = stripped(readLetters(row.obs.path));
  const dist = [];
  for (const [j, s] of candidates) {
    if (i === j || s.length > audio.length * 2.4 || s.length * 2.4 < audio.length) continue;
    dist.push([j, edit(audio, s) / Math.max(audio.length, s.length)]);
  }
  dist.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const fits = [];
  for (const [j] of dist.slice(0, 5)) {
    const f = classify(r, profile(row.obs, rows[j].text));
    if (f.state !== "skip") fits.push([j, f.score]);
  }
  fits.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const [first, second] = fits;
  if (!first || first[1] > r.better || decisions[i].score - first[1] < r.margin) return null;
  if (second && second[1] - first[1] < r.margin * 0.25) return null;
  return first[0];
}

export function compareGroup(rows, r) {
  validateRule(r);
  assert(Array.isArray(rows) && rows.length > 0 && rows.length <= 600);
  const decisions = rows.map((x) => classify(r, measure(x, x.text)));
  const count = new Map();
  for (const x of rows)
    if (x.text) {
      const s = stripped(x.text);
      count.set(s, 1 + (count.get(s) || 0));
    }
  const candidates = [];
  rows.forEach((x, i) => {
    if (decisions[i].state !== "flag") return;
    const s = stripped(x.text);
    if (count.get(s) === 1) candidates.push([i, s]);
  });
  const links = new Map();
  for (const [i] of candidates) links.set(i, alternative(rows, decisions, candidates, i, r));
  return decisions.map(({ score, ...d }, i) => {
    const j = links.get(i);
    if (j != null && links.get(j) === i) d.partner = j;
    return d;
  });
}
