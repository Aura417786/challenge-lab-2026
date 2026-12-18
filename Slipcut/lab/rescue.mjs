import fs from "node:fs";
import model from "../src/model.json" with { type: "json" };
import { extract, scoreFrames } from "../src/features.mjs";
import { analyze } from "../src/engine.mjs";
import { secondOpinion } from "../src/noise.mjs";
import { requestReview, reconcile } from "../src/decision.mjs";
const raw = JSON.parse(fs.readFileSync(".scratch/repeat.json"));
const groups = [];
for (const [i, row] of raw.entries()) {
  const { file, offset, cut, shift, drift, truth } = row;
  const b = fs.readFileSync(".scratch/" + file);
  const audio = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const duration = Math.round(audio.length / 16),
    prob = scoreFrames(extract(audio), model);
  let filtered;
  const modes = {
    aligned: (i, t) => t,
    offset: (i, t) => t + offset,
    drift: (i, t) => Math.round(t * (1 + drift)) + shift,
    cut: (i, t) => t + shift + (i < 5 ? 0 : cut),
    loose: (i, t, start) => t + offset + (start ? -120 : 90),
  };
  for (const [id, map] of Object.entries(modes)) {
    const cues = truth.map((c, i) => ({
      ...c,
      start: map(i, c.start, true),
      end: map(i, c.end, false),
    }));
    const fit = analyze({ cues, duration, prob });
    if (requestReview(fit, prob, cues)) {
      if (!filtered) filtered = secondOpinion({ cues, duration, audio }).prob;
      const newer = reconcile(
        fit,
        { ...analyze({ cues, duration, prob: filtered }), prob: filtered },
        prob,
      );
      const mae = (d) =>
        d.reduce(
          (s, c, k) =>
            s +
            Math.abs(c.start - truth[k].start) +
            Math.abs(c.end - truth[k].end),
          0,
        ) /
        2 /
        truth.length;
      groups.push({
        name: file,
        id,
        snr: row.snr,
        original: fit.reason,
        now: newer.kind,
        after: mae(newer.corrected),
        before: mae(cues),
      });
    }
  }
}
const actions = groups.filter((g) => g.now !== "hold");
console.log(
  groups.length,
  actions.length,
  actions.filter((g) => g.after > g.before).length,
);
console.log(
  "MAE changed",
  actions.reduce((s, g) => s + g.before, 0) / actions.length,
  actions.reduce((s, g) => s + g.after, 0) / actions.length,
);
console.log(
  groups
    .filter((g) => g.now === "hold")
    .map((g) => g.name + " " + g.id + " " + g.original.slice(0, 14)),
);
fs.writeFileSync(".scratch/recovery.json", JSON.stringify(groups, null, 2));
