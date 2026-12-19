// Replay complete recordings with the shipped JS front end and acoustic model.
// A private temporary directory supplies raw PCM and captions for one reader.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listen } from "./reader.mjs";
import { clean } from "./phonetics.mjs";
import { paired as compareGroup, probe } from "./evidence.mjs";
import { validSpot } from "./spot.mjs";
import { listenToLine, measure, names, validateRule } from "./review.mjs";
import { align } from "./compare.mjs";

const [, , path, weights, policy] = process.argv;
const rule = policy ? JSON.parse(readFileSync(policy)) : null;
if (rule) validateRule(rule);
const model = listen(new Uint8Array(readFileSync(weights)));
const meta = JSON.parse(readFileSync(join(path, "lines.json")));
const file = readFileSync(join(path, "pcm.raw"));
const x = new Float32Array(file.buffer, file.byteOffset, file.byteLength / 4);
const span = x.length / 2;
if (!Number.isSafeInteger(span) || meta.reduce((n, a) => n + a.n, 0) !== span)
  throw Error("PCM shape");
const start = performance.now();
const latencies = [];
function batch(offset) {
  let pos = offset;
  return meta.map((v) => {
    const at = performance.now();
    const row = listenToLine(model, x.subarray(pos, pos + v.n), v.text);
    latencies.push(Math.round((performance.now() - at) * 1000));
    pos += v.n;
    return row;
  });
}
const dry = batch(0);
const wet = batch(span);
const track = (rows, field) =>
  rows.map((v, i) => {
    const item = meta[i];
    const raw = ["swap", "mixed"].includes(field) ? meta[item[field]].text : item[field];
    return { ...v, text: clean(raw) };
  });
const data = {
  original: dry,
  swap: track(dry, "swap"),
  mixed: track(dry, "mixed"),
  splice: track(dry, "splice"),
  fragment: track(dry, "fragment"),
  noiseFragment: track(wet, "fragment"),
  word: track(dry, "word"),
  noise: wet,
  noiseSwap: track(wet, "swap"),
  orphan: track(dry, "swap"),
  noiseOrphan: track(wet, "swap"),
};
// Withhold the counterpart. Split each pair in opposite directions, then
// let a line compete only with others on its own side. No true link exists.
function withoutPartners(rows) {
  const scores = Array(rows.length);
  for (const side of [true, false]) {
    const members = rows.flatMap((_, i) => (i < meta[i].swap === side ? [i] : []));
    if (
      members.length * 2 !== rows.length ||
      members.some((i) => members.includes(meta[i].swap))
    )
      throw Error("Pair split");
    const tested = compareGroup(
      members.map((i) => rows[i]),
      rule,
    );
    members.forEach((i, pos) => {
      const hit = tested[pos];
      scores[i] = { ...hit, partner: hit.partner == null ? null : members[hit.partner] };
    });
  }
  return scores;
}
const result = {};
for (const [k, rows] of Object.entries(data)) {
  const evidence = !rule
    ? rows.map((r) => measure(r, r.text))
    : k === "orphan" || k === "noiseOrphan"
      ? withoutPartners(rows)
      : compareGroup(rows, rule);
  result[k] = evidence.map((item, i) => {
    let partner = null;
    if (k === "swap" || k === "noiseSwap") partner = meta[i].swap;
    if (k === "mixed" && meta[i].mixed !== i) partner = meta[i].mixed;
    return { ...item, expected: partner };
  });
}
const pins = {};
if (rule?.pointer) {
  validSpot(rule.pointer);
  for (const [axis, rows] of [
    ["clean", dry],
    ["noise", wet],
  ]) {
    for (const key of ["text", "word", "uniform"]) {
      const cond = axis + "-" + key;
      pins[cond] = rows.map((r, i) => {
        const m = meta[i];
        const truth =
          key === "text"
            ? -1
            : key === "word"
              ? Math.floor(m.text.split(" ").length / 2)
              : m.index;
        return probe(r, m[key], truth, rule);
      });
    }
  }
}
const base = meta.map((v, i) => {
  const letters = v.text.replace(/[^A-Z]/g, "").length;
  const other = meta[v.swap].text.replace(/[^A-Z]/g, "").length;
  const edits = dry[i].obs ? align(dry[i].obs, dry[i].text).edits : letters;
  return { letters, other, samples: v.n, edits };
});
process.stdout.write(
  JSON.stringify({
    names,
    base,
    result,
    latencies,
    pins,
    mode: model.mode,
    ms: Math.round(performance.now() - start),
  }),
);
