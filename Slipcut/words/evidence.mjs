/** Cross-check both parts of a recording before showing a swap.
 * A line spliced halfway can be a better fit overall even when the
 * beginning belongs to the original. Split by observed speech, not letters
 * in the proposed caption. Never use this check to turn a miss into a hit.
 */
import { align, scope, edit } from "./compare.mjs";
import { compareGroup, measure, classify } from "./review.mjs";
import { rankSpot, spots, validSpot } from "./spot.mjs";
import { clean, readLetters } from "./phonetics.mjs";

export function improvesBoth(row, candidate) {
  if (!row.obs || !candidate || !row.text) return false;
  const { obs } = row;
  const speech = [];
  for (let t = 0; t < obs.frames; t++) if (obs.path[t] > 1) speech.push(t);
  if (speech.length < 6) return false;
  const original = align(obs, row.text, true);
  const cross = align(obs, candidate, true);
  if (original.impossible || cross.impossible) return false;
  const boundary = speech[Math.floor(speech.length / 2)];
  let left = 0,
    right = 0;
  for (let t = 0; t < obs.frames; t++) {
    const gain = original.costByFrame[t] - cross.costByFrame[t];
    if (t < boundary) left += gain;
    else right += gain;
  }
  return left > 0 && right > 0;
}
// Is a partial exchange a substantially better explanation?
// Match each caption prefix against every possible split of a decoded
// sequence. A reversed table gives suffix distances. Taking the minimum
// over audio splits gives the edit distance for a join, without constructing
// the proposed text. The same two *text* boundaries must explain both clips.
const plain = (s) => s.replace(/[^A-Z]/g, "");
const reverse = (s) => s.split("").reverse().join("");
function prefixes(words, audio) {
  const table = [];
  const n = audio.length;
  let r = Uint16Array.from({ length: n + 1 }, (_, i) => i),
    t = new Uint16Array(n + 1);
  for (const word of words.slice(0, -1)) {
    for (const letter of word) {
      t[0] = r[0] + 1;
      for (let i = 1; i <= n; i++)
        t[i] = Math.min(r[i] + 1, t[i - 1] + 1, r[i - 1] + Number(letter !== audio[i - 1]));
      const old = r;
      r = t;
      t = old;
    }
    table.push(r.slice());
  }
  return table;
}
function sides(words, audio) {
  return {
    pre: prefixes(words, audio),
    post: prefixes([...words].reverse().map(reverse), reverse(audio)).reverse(),
  };
}
export function joined(left, right) {
  const n = left.length - 1;
  let best = Infinity;
  for (let k = 0; k <= n; k++) best = Math.min(best, left[k] + right[n - k]);
  return best;
}
export function partialWins(textA, textB, heardA, heardB) {
  const a = textA.split(" ").map(plain),
    b = textB.split(" ").map(plain);
  const A = plain(heardA),
    B = plain(heardB);
  const full = edit(A, b.join("")) + edit(B, a.join(""));
  const guard = Math.max(4, Math.ceil(0.1 * (A.length + B.length)));
  if (full < guard) return false;
  // Cap the amount of work a very dense caption can request. If the test
  // cannot be run cheaply, omit the exchange proposal and keep the warning.
  if ((A.length + B.length) * a.length * b.length > 2400000) return true;
  const aa = sides(a, A),
    ab = sides(b, A),
    ba = sides(a, B),
    bb = sides(b, B);
  const better = full - guard;
  for (let i = 0; i < a.length - 1; i++)
    for (let j = 0; j < b.length - 1; j++) {
      const first = joined(aa.pre[i], ab.post[j]);
      if (first <= better && first + joined(bb.pre[j], ba.post[i]) <= better) return true;
      const second = joined(ab.pre[j], aa.post[i]);
      if (second <= better && second + joined(ba.pre[i], bb.post[j]) <= better) return true;
    }
  return false;
}
export function paired(rows, rule) {
  const decisions = compareGroup(rows, rule);
  for (const [i, d] of decisions.entries()) {
    const j = d.partner;
    if (j === null || j <= i) continue;
    if (
      !improvesBoth(rows[i], rows[j].text) ||
      !improvesBoth(rows[j], rows[i].text) ||
      partialWins(
        rows[i].text,
        rows[j].text,
        readLetters(rows[i].obs.path),
        readLetters(rows[j].obs.path),
      )
    ) {
      d.partner = decisions[j].partner = null;
    }
  }
  return decisions;
}
export function point(row, decision, model) {
  if (!model || !row.obs || decision.state !== "clear") return null;
  return rankSpot(spots(row.obs, row.text), model);
}
// Only the designated word index and its approximate frame range are
// exposed. Guesses about an alternative word stay out of the editor.
export function examine(rows, rule) {
  if (rule.pointer) validSpot(rule.pointer);
  const decisions = paired(rows, rule);
  for (const [i, d] of decisions.entries()) {
    const pin = point(rows[i], d, rule.pointer);
    if (pin) d.pin = pin;
  }
  return decisions;
}

// Use the same suppression for a whole-line warning or an unassessed line
// in the paired evaluation as in the browser editor.
export function probe(row, raw, truth, rule) {
  const text = clean(raw);
  const count = text.split(" ").length;
  const decision = scope(raw, 1) ? { state: "skip" } : classify(rule, measure(row, raw));
  const chosen = point({ ...row, text }, decision, rule.pointer);
  return [
    truth,
    chosen?.index ?? -1,
    count,
    ["clear", "flag", "skip"].indexOf(decision.state),
  ];
}
