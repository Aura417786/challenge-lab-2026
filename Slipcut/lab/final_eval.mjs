// Apply the same deployment policy, keeping the first stage, single-shift and full outputs.
import fs from "node:fs";
import model from "../src/model.json" with { type: "json" };
import { extract, scoreFrames } from "../src/features.mjs";
import { analyze, apply } from "../src/engine.mjs";
import { secondOpinion } from "../src/noise.mjs";
import { requestReview, reconcile } from "../src/decision.mjs";
import { validate } from "../src/captions.mjs";
import assert from "node:assert/strict";
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const round = (x) => Math.round(x * 10) / 10;
const read = (f) => JSON.parse(fs.readFileSync(f));
const vector = (cues, truth) =>
  cues.flatMap(({ start, end }, j) => [
    Math.abs(start - truth[j].start),
    Math.abs(end - truth[j].end),
  ]);
function run(split) {
  const rows = read(".scratch/" + split + ".json");
  const cases = [],
    wrong = [];
  for (const [i, row] of rows.entries()) {
    const { truth, offset, shift, cut, drift, file, snr } = row;
    const b = fs.readFileSync(".scratch/" + file);
    const audio = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    const duration = Math.round(audio.length / 16);
    const prob = scoreFrames(extract(audio), model);
    let otherProb = null;
    function fit(cues) {
      const first = analyze({ cues, prob, duration });
      if (!requestReview(first, prob, cues)) return [first, first];
      // Only the noise-reduced frame vector depends on the audio, so reuse it within this reel.
      if (!otherProb) otherProb = secondOpinion({ audio, cues, duration }).prob;
      const candidate = analyze({ cues, prob: otherProb, duration });
      return [first, reconcile(first, candidate, prob)];
    }
    const variants = {
      aligned: (j, t) => t,
      offset: (j, t) => t + offset,
      drift: (j, t) => Math.round(t * (1 + drift)) + shift,
      cut: (j, t) => t + shift + (j < (row.split ?? 5) ? 0 : cut),
      earlyEnds: (j, t, start) => t + offset + (start ? -120 : 90),
    };
    for (const [name, transform] of Object.entries(variants)) {
      const cues = truth.map((r, j) => ({
        ...r,
        start: transform(j, r.start, true),
        end: transform(j, r.end, false),
      }));
      assert(validate(cues, duration, truth).ok);
      const [base, plan] = fit(cues);
      const global = analyze({ cues, prob, duration, limit: "shift" });
      const out = plan.kind === "hold" ? cues : apply(cues, plan, duration);
      assert(validate(out, duration, truth).ok);
      cases.push({
        i,
        name,
        snr,
        first: base.kind,
        decision: plan.kind,
        rerun: !!plan.filtered,
        raw: vector(cues, truth),
        shift: vector(global.corrected, truth),
        single: vector(base.corrected, truth),
        repaired: vector(out, truth),
      });
    }
    for (const gap of [2, 7, 13]) {
      const other = rows[(i + gap) % rows.length].truth;
      const scale = (truth.at(-1).end - 2200) / (other.at(-1).end - 2200);
      const stretch = (t) => Math.round((t - 2200) * scale + 2200);
      const cues = other.map((c) => ({
        ...c,
        start: stretch(c.start),
        end: stretch(c.end),
      }));
      const [a, b] = fit(cues);
      wrong.push({ i, gap, first: a.kind, decision: b.kind });
    }
  }
  function stats(group, name) {
    const vals = (key) => group.flatMap((d) => d[key]);
    const p = vals("repaired").sort((a, b) => a - b);
    const out = { name, n: group.length };
    for (const key of ["raw", "shift", "single", "repaired"])
      out[key] = round(mean(vals(key)));
    return {
      ...out,
      p95: p[Math.ceil(p.length * 0.95) - 1],
      under200: round((100 * p.filter((v) => v <= 200).length) / p.length),
      held: group.filter((v) => v.decision === "hold").length,
      regressed: group.filter((v) => mean(v.repaired) > mean(v.raw)).length,
      recovered: group.filter(
        (v) => v.first === "hold" && v.decision !== "hold",
      ).length,
    };
  }
  const summary = [
    stats(cases, "all"),
    ...Object.keys(Object.groupBy(cases, (r) => r.name)).map((k) =>
      stats(
        cases.filter((v) => v.name === k),
        k,
      ),
    ),
  ];
  const noise = [...new Set(cases.map((d) => d.snr))].map((k) =>
    stats(
      cases.filter((v) => v.snr === k),
      k,
    ),
  );
  const mismatches = {
    n: wrong.length,
    blocked: wrong.filter((d) => d.decision === "hold").length,
  };
  console.log(split, summary[0], mismatches);
  const provenance = rows.map(({ utterances, snr }) => ({ utterances, snr }));
  fs.writeFileSync(
    "lab/" + split + "-final.json",
    JSON.stringify(
      { summary, noise, mismatches, provenance, cases, wrong },
      null,
      2,
    ),
  );
}
for (const split of process.argv.slice(2)) {
  if (!["readers", "repeat", "external"].includes(split))
    throw Error("Unknown suite");
  run(split);
}
