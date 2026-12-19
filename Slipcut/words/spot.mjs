/** Optional pinpointing of one doubtful word. Features never include the
 * token, its position, its frequency, other transcripts or the decoded string.
 * The resulting span is only for an editor's listening shortcut. */
import { align, edit } from "./compare.mjs";
import { alphabet, readLetters } from "./phonetics.mjs";
const vocab = alphabet.length;
const only = (s) => s.replace(/[^A-Z]+/g, "");
const assert = (v) => {
  if (!v) throw Error("Invalid word pointer.");
};
const ratio = (a, b) => a / Math.max(1, b);
const maximum = (x) => Math.max(0, ...x);
const sum = (x) => x.reduce((a, b) => a + b, 0);
export const featureNames = Object.freeze([
  "length",
  "loss",
  "costPerLetter",
  "rest",
  "edgePressure",
  "worst",
  "best",
  "totalGap",
  "direct",
  "near",
  "unseen",
  "excess",
  "edits",
  "editCount",
  "matches",
  "lcs",
  "signedLength",
  "clipLength",
  "seconds",
  "peakSpan",
  "spacing",
  "mass",
  "altMass",
  "altPeak",
  "weakPeaks",
  "confidence",
  "globalMissing",
  "otherCost",
  "localFraction",
  "neighbors",
  "nextWorst",
  "relativeLoss",
  "boundary",
  "boundaryPeaks",
  "lostEdges",
  "isolation",
  "sharpness",
  "unsupportedRun",
  "otherWords",
  "skips",
  "foreignEvidence",
]);
export function spots(obs, text) {
  const line = align(obs, text, true);
  if (line.impossible || line.words.some((w) => w.letters < 1)) return [];
  const tokens = text.split(" "),
    { gap, path, frames } = obs;
  const { when, peaks, costByFrame, words } = line;
  let at = 0;
  const caps = Array.from({ length: frames }, (_, t) => {
    let norm = 0;
    for (let v = 0; v < vocab; v++) norm += Math.exp(-gap[t * vocab + v]);
    return 1 / norm;
  });
  const pieces = tokens.map((part, index) => {
    const n = part.length,
      word = only(part),
      m = words[index];
    const previous = at ? when[at - 1] : null;
    const next = at + n < text.length ? when[at + n] : null;
    const start = previous === null ? 0 : previous + 1;
    const stop = next === null ? frames : next;
    const target = readLetters(path.subarray(start, stop));
    const alt = only(target);
    const used = stop - start,
      k = word.length;
    const errors = edit(alt, word);
    const losses = [],
      cheap = [],
      mass = [],
      ids = [];
    let run = 0,
      worst = 0;
    for (let i = 0; i < n; i++) {
      if (part[i] === "'") continue;
      const id = alphabet.indexOf(part[i]);
      const peak = peaks[at + i];
      run = peak < 1 ? 0 : run + 1;
      worst = Math.max(worst, run);
      ids.push(id);
      losses.push(peak);
      cheap.push(gap[when[at + i] * vocab + id]);
      mass.push(caps[when[at + i]] * Math.exp(-peak));
    }
    let unobserved = 0,
      missing = 0,
      bestInSpan = 0;
    for (const id of ids) {
      let low = 16;
      for (let i = start; i < stop; i++) low = Math.min(low, gap[i * vocab + id]);
      unobserved += low > 1.5 ? 1 : 0;
      missing += low > 3.5 ? 1 : 0;
      bestInSpan += low;
    }
    let confidence = 0,
      members = 0,
      outside = 0;
    for (let i = start; i < stop; i++) {
      if (path[i] > 1) {
        confidence += caps[i];
        members++;
        if (!ids.includes(path[i])) outside += caps[i];
      }
    }
    const loss = sum(costByFrame.subarray(start, stop));
    const boundary =
      (previous === null ? 0 : peaks[at - 1]) + (next === null ? 0 : peaks[at + n]);
    const span = m.endFrame - m.frame + 1;
    const edge = losses[0] + losses.at(-1);
    const rate = loss / k;
    const hits = losses.filter((v) => v === 0).length;
    // Independent best letter support can overcount repeated letters.
    // Add a longest-common-subsequence feature to demand order as well.
    const lcs = new Int16Array(alt.length + 1);
    for (const c of word) {
      let diag = 0;
      for (let j = 1; j <= alt.length; j++) {
        const prev = lcs[j];
        lcs[j] = c === alt[j - 1] ? diag + 1 : Math.max(lcs[j - 1], prev);
        diag = prev;
      }
    }
    const a = {
      start: m.frame,
      end: m.endFrame,
      loss,
      rate,
      k,
      first: m.hits / k,
      x: [
        k,
        loss,
        rate,
        (loss - sum(cheap)) / k,
        edge,
        maximum(losses),
        Math.min(...losses),
        sum(losses),
        hits / k,
        m.close / k,
        unobserved / k,
        missing / k,
        errors / Math.max(k, alt.length),
        errors,
        hits,
        lcs.at(-1) / k,
        (alt.length - k) / k,
        alt.length,
        used / 50,
        span / k,
        used / k,
        sum(mass) / k,
        bestInSpan / k,
        maximum(mass),
        Math.min(...mass),
        ratio(confidence, members),
      ],
      tail: [
        boundary,
        peakMass(m.frame) + peakMass(m.endFrame),
        Number(losses[0] > 1.5) + Number(losses.at(-1) > 1.5),
        Math.max(0, used - span) / k,
        ratio(loss, used),
        worst,
        Math.min(5, tokens.length - 1),
        Math.max(0, target.split(" ").length - 1),
        ratio(outside, members),
      ],
    };
    at += n + 1;
    return a;
    function peakMass(t) {
      return caps[t];
    }
  });
  const total = sum(pieces.map((x) => x.loss));
  const n = pieces.length;
  return pieces.map((item, i) => {
    const { start, end, x, tail, rate, k, loss } = item;
    const others = pieces.filter((_, j) => j !== i);
    const next = maximum(others.map((o) => o.rate));
    const neighbors = [pieces[i - 1], pieces[i + 1]].filter(Boolean);
    const values = x.concat(
      [
        1 - line.hits / line.letters,
        ratio(total - loss, line.letters - k),
        ratio(loss, total),
        ratio(sum(neighbors.map((t) => t.first)), neighbors.length),
        next,
        rate - next,
      ],
      tail,
    );
    assert(values.length === featureNames.length && values.every(Number.isFinite) && n > 0);
    return { start, end, x: values };
  });
}

const finite = (n) => Number.isFinite(n) && Math.abs(n) < 1e8;
export function validSpot(rule) {
  assert(rule && rule.revision === 1 && finite(rule.threshold) && finite(rule.offset));
  assert(
    Array.isArray(rule.names) &&
      rule.names.length === featureNames.length &&
      rule.names.every((n, i) => n === featureNames[i]),
  );
  assert(Array.isArray(rule.trees) && rule.trees.length && rule.trees.length <= 160);
  for (const tree of rule.trees) {
    assert(Array.isArray(tree) && tree.length && tree.length <= 127);
    const seen = new Set([0]);
    tree.forEach((node, i) => {
      assert(seen.has(i) && Array.isArray(node) && node.length === 4);
      const [left, right, feature, value] = node;
      assert(finite(value));
      if (feature === -1) assert(left === -1 && right === -1);
      else {
        assert(Number.isSafeInteger(feature) && feature >= 0 && feature < featureNames.length);
        for (const child of [left, right]) {
          assert(
            Number.isSafeInteger(child) && child > i && child < tree.length && !seen.has(child),
          );
          seen.add(child);
        }
      }
    });
  }
}
export function scoreToken(x, rule) {
  assert(Array.isArray(x) && x.length === featureNames.length && x.every(finite));
  let s = rule.offset;
  for (const tree of rule.trees) {
    let j = 0;
    for (let depth = 0; depth < tree.length; depth++) {
      const [l, r, f, t] = tree[j];
      if (f === -1) {
        s += t;
        break;
      }
      j = Math.fround(x[f]) <= t ? l : r;
    }
  }
  return s;
}
export function rankSpot(tokens, rule) {
  let best = -Infinity,
    index = -1;
  tokens.forEach(({ x }, i) => {
    const value = scoreToken(x, rule);
    if (value > best) {
      best = value;
      index = i;
    }
  });
  if (index < 0 || best < rule.threshold) return null;
  const { start, end } = tokens[index];
  return { index, start, end };
}
