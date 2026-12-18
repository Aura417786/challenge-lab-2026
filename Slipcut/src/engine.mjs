import { gapEvidence } from "./contrast.mjs";
import { validate } from "./captions.mjs";
import { STEP } from "./features.mjs";

const radius = 400; // +/- 8 s in 20 ms frames
const slots = radius * 2 + 1;
const toShift = (j) => (j - radius) * STEP;
const index = (ms) => Math.round(ms / STEP);
const key = (cues) => JSON.stringify(cues.map((c) => [c.start, c.end, c.text]));
const windows = (rows) => rows.map((c) => [index(c.start), index(c.end)]);
function integral(prob) {
  const sums = new Float64Array(prob.length + 1);
  for (let i = 0; i < prob.length; i++) {
    const p = prob[i];
    if (!Number.isFinite(p) || p < 0 || p > 1)
      throw Error("Invalid speech scores.");
    sums[i + 1] = sums[i] + p;
  }
  const mass = sums[prob.length];
  const inside = (a, b) =>
    sums[Math.max(0, Math.min(b, prob.length))] -
    sums[Math.max(0, Math.min(a, prob.length))];
  return { mass, inside };
}
export function measure(cues, prob) {
  const { mass, inside } = integral(prob);
  let common = 0,
    total = mass;
  for (const [a, b] of windows(cues)) {
    total += b - a;
    common += inside(a, b);
  }
  return total ? (2 * common) / total : 0;
}
export function perCue(cues, prob) {
  const { inside } = integral(prob);
  return windows(cues).map(([a, b]) => inside(a, b) / Math.max(b - a, 1));
}
function resolved(cues, fit) {
  const adjust = (i, t) =>
    Math.round(t * fit.rate) + (i < fit.split ? fit.first : fit.second);
  return cues.map((c, i) => ({
    ...c,
    start: adjust(i, c.start),
    end: adjust(i, c.end),
  }));
}
const identity = { kind: "aligned", rate: 1, first: 0, second: 0, split: 0 };
function compare(cues, duration, ev, rate, lo, hi, step = 1) {
  // Fit the whole reel at a single playback rate and translation.
  const n = cues.length;
  const starts = new Int32Array(n),
    ends = new Int32Array(n);
  let total = ev.mass;
  for (let i = 0; i < n; i++) {
    starts[i] = index(Math.round(cues[i].start * rate));
    ends[i] = index(Math.round(cues[i].end * rate));
    total += ends[i] - starts[i];
  }
  const earliest = Math.max(
    lo,
    Math.ceil(-Math.round(cues[0].start * rate) / STEP),
  );
  const latest = Math.min(
    hi,
    Math.floor((duration - Math.round(cues[n - 1].end * rate)) / STEP),
  );
  let best = -1,
    offset = 0;
  const peaks = rate === 1 ? new Float64Array(slots).fill(-1) : null;
  for (let u = earliest; u <= latest; u += step) {
    let overlap = 0;
    for (let i = 0; i < n; i++)
      overlap += ev.inside(starts[i] + u, ends[i] + u);
    const score = (2 * overlap) / total;
    if (peaks) peaks[u + radius] = score;
    if (
      score > best + 1e-9 ||
      (Math.abs(score - best) < 1e-9 && Math.abs(u) < Math.abs(offset))
    ) {
      best = score;
      offset = u;
    }
  }
  let alternate = -1;
  if (peaks)
    for (let i = 0; i < slots; i++)
      if (Math.abs(i - radius - offset) > 25)
        alternate = Math.max(alternate, peaks[i]);
  return {
    kind: rate === 1 ? "offset" : "drift",
    rate,
    first: offset * STEP,
    second: offset * STEP,
    split: 0,
    fit: best,
    alternate,
  };
}
function scanDrift(cues, duration, ev) {
  let best = { fit: -1 };
  // Coarse search then refine a local rectangle. No filename, reference or text access.
  for (let i = -30; i <= 30; i++) {
    if (i === 0) continue;
    const trial = compare(
      cues,
      duration,
      ev,
      1 + i * 0.002,
      -radius,
      radius,
      2,
    );
    if (trial.fit > best.fit) best = trial;
  }
  if (!best.rate) return best;
  const mid = best.rate,
    u = index(best.first);
  const width = Math.ceil((0.003 * duration) / STEP) + 6;
  for (let j = -12; j <= 12; j++) {
    const rate = mid + 0.00015 * j;
    if (rate < 0.94 || rate > 1.06) continue;
    const trial = compare(
      cues,
      duration,
      ev,
      rate,
      Math.max(-radius, u - width),
      Math.min(radius, u + width),
    );
    if (trial.fit > best.fit) best = trial;
  }
  return best;
}
function scanSplice(cues, duration, ev) {
  // Prefix and suffix likelihoods permit one edit without an O(cues * shifts²) search.
  // At a boundary, precompute the highest-scoring later shift for each lower bound.
  const n = cues.length;
  let total = ev.mass,
    best = { fit: -1 };
  const sums = new Float64Array(slots),
    left = new Float64Array(slots);
  const spans = windows(cues);
  for (const [a, b] of spans) {
    total += b - a;
    for (let j = 0; j < slots; j++)
      sums[j] += ev.inside(a + j - radius, b + j - radius);
  }
  const later = new Int32Array(slots);
  const firstAllowed = Math.max(0, radius + Math.ceil(-cues[0].start / STEP));
  const lastAllowed = Math.min(
    slots - 1,
    radius + Math.floor((duration - cues[n - 1].end) / STEP),
  );
  for (let k = 1; k <= n - 3; k++) {
    const [a, b] = spans[k - 1];
    for (let j = 0; j < slots; j++)
      left[j] += ev.inside(a + j - radius, b + j - radius);
    if (k < 3) continue;
    let at = -1,
      top = -Infinity;
    for (let j = slots - 1; j >= 0; j--) {
      const value = sums[j] - left[j];
      if (j <= lastAllowed && value > top) {
        at = j;
        top = value;
      }
      later[j] = at;
    }
    const gap = Math.floor((cues[k].start - cues[k - 1].end) / STEP);
    for (let j = firstAllowed; j < slots; j++) {
      const m = later[Math.max(0, j - gap)];
      if (m < 0) continue;
      const score = (2 * (left[j] + sums[m] - left[m])) / total;
      if (score > best.fit) {
        best = {
          kind: "cut",
          rate: 1,
          first: toShift(j),
          second: toShift(m),
          split: k,
          fit: score,
        };
      }
    }
  }
  return best;
}
const pct = (x) => Math.round(100 * x) + "%";
function entry(agent, tool, detail, flag = "ok") {
  return { agent, tool, detail, flag };
}
export function analyze({ cues, prob, duration, limit = "auto" }) {
  const source = key(cues);
  if (
    !cues.length ||
    cues.length > 600 ||
    !Number.isFinite(duration) ||
    !duration ||
    duration > 600000
  )
    throw Error("Use up to 600 cues and ten minutes of audio.");
  if (Math.abs(duration - prob.length * STEP) > STEP)
    throw Error("Speech clock does not match the audio.");
  const evidence = integral(prob);
  const log = [],
    trials = [];
  const before = measure(cues, prob);
  const hold = (reason) => {
    log.push(entry("Reviewer", "Hold for review", reason, "hold"));
    return {
      kind: "hold",
      source,
      before,
      after: before,
      log,
      trials,
      reason,
      weak: [],
      corrected: cues,
    };
  };
  const occupied = evidence.mass / prob.length;
  log.push(
    entry(
      "Listener",
      "Inspect speech",
      prob.length + " frames · " + pct(occupied) + " mean activity",
    ),
  );
  if (
    occupied < 0.025 ||
    occupied > 0.965 ||
    !prob.some((p) => p > 0.7) ||
    !prob.some((p) => p < 0.24)
  )
    return hold(
      "No reliable contrast between speech and gaps. Try dialogue with distinct pauses.",
    );
  if (cues.length < 3)
    return hold("At least three cues are needed to identify the clock.");
  const keep = (fit) => {
    if (fit.fit < 0) return;
    log.push(
      entry(
        "Aligner",
        {
          offset: "Search one shift",
          cut: "Locate a cut",
          drift: "Fit clock speed",
        }[fit.kind],
        pct(fit.fit) + " speech overlap",
      ),
    );
    trials.push(fit);
  };
  const rigid = compare(cues, duration, evidence, 1, -radius, radius);
  keep(rigid);
  let pick = rigid;
  if (limit === "auto" && (rigid.fit < 0.94 || rigid.fit < 0)) {
    if (cues.length >= 5) {
      const drift = scanDrift(cues, duration, evidence);
      keep(drift);
      if (drift.fit > pick.fit + 0.014) pick = drift;
    }
    if (cues.length >= 6) {
      const splice = scanSplice(cues, duration, evidence);
      keep(splice);
      if (
        splice.fit > pick.fit + 0.021 &&
        Math.abs(splice.second - splice.first) >= 200
      )
        pick = splice;
    }
  }
  if (pick.fit < 0.62)
    return hold(
      "Speech and captions disagree too much. Check that they belong to the same edit.",
    );
  if (
    pick.kind === "offset" &&
    pick.alternate > 0 &&
    pick.fit - pick.alternate < 0.018
  )
    return hold(
      "Two distant shifts explain this audio equally well. A human needs to choose.",
    );
  if (pick.fit - before < 0.018 && validate(cues, duration, cues).ok) {
    if (before < 0.71)
      return hold(
        "The improvement is too small to justify changing this file.",
      );
    pick = { ...identity, fit: before };
  }
  const corrected = resolved(cues, pick);
  const review = validate(corrected, duration, cues);
  if (!review.ok) return hold(review.issues[0]);
  const after = measure(corrected, prob);
  const gaps = gapEvidence(corrected, prob);
  const gapPass =
    gaps.n >= 2 &&
    (gaps.contrast >= 0.52 || (gaps.voice >= 0.91 && gaps.contrast >= 0.4));
  log.push(
    entry(
      "Reviewer",
      "Interior gap check",
      gaps.n + " pauses · " + pct(gaps.contrast) + " voice-to-pause contrast",
      gapPass ? "ok" : "hold",
    ),
  );
  if (limit !== "shift" && gaps.n < 2)
    return hold(
      "Too few internal pauses to verify the timing. Choose at least two gaps of 210 ms or longer.",
    );
  if (limit !== "shift" && !gapPass)
    return hold(
      "Predicted pauses still contain too much speech. Check the recording and subtitle pairing.",
    );
  const weak = perCue(corrected, prob).flatMap((r, i) => (r < 0.46 ? [i] : []));
  if (weak.length > Math.max(1, Math.floor(cues.length * 0.16)))
    return hold("Too many proposed cues fall outside the detected speech.");
  if (after + 1e-4 < before)
    return hold("Independent scoring found a regression.");
  log.push(
    entry(
      "Reviewer",
      "Check the edit",
      cues.length +
        " texts preserved · no overlaps · " +
        weak.length +
        " weak cues",
      weak.length ? "hold" : "ok",
    ),
  );
  const reason =
    pick.kind === "aligned"
      ? "The current timing fits. No automatic edit is justified."
      : weak.length
        ? "Listen to the marked cues before export."
        : "Ready for an A/B listen. Every caption retains its original text.";
  return {
    ...pick,
    source,
    before,
    after,
    corrected,
    weak,
    trials,
    reason,
    log,
    gaps,
  };
}
export function apply(cues, result, duration) {
  if (result.kind === "hold") throw Error("This proposal is on hold.");
  if (key(cues) !== result.source)
    throw Error("The captions have changed. Run the agents again.");
  const out = resolved(cues, result);
  const check = validate(out, duration, cues);
  if (!check.ok) throw Error(check.issues[0]);
  return out;
}
export function changeTime(cues, i, start, end, duration) {
  if (!cues[i]) throw Error("Select a cue first.");
  const changed = cues.map((c, j) => (i === j ? { ...c, start, end } : c));
  const check = validate(changed, duration, cues);
  if (!check.ok) throw Error(check.issues[0]);
  return changed;
}
