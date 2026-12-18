import synth from "../lab/timing.json" with { type: "json" };
import natural from "../lab/external-final.json" with { type: "json" };
import repeat from "../lab/repeat-final.json" with { type: "json" };
import interval from "../lab/intervals.json" with { type: "json" };
import frames from "../lab/frames.json" with { type: "json" };
const names = {
  all: "All cases",
  aligned: "Aligned",
  offset: "Offset",
  drift: "Drift",
  cut: "Cut",
  earlyEnds: "Loose edges",
};
const table = (rows) =>
  '<table><thead><tr><th scope="col">Timing</th><th scope="col">Cases</th><th scope="col">Input</th><th scope="col">Shift</th><th scope="col">Slipcut</th></tr></thead><tbody>' +
  rows
    .map(
      (v) =>
        '<tr><th scope="row">' +
        names[v.name] +
        "</th><td>" +
        v.n +
        "</td><td>" +
        (v.raw ?? v.before) +
        "</td><td>" +
        (v.shift ?? v.offsetOnly) +
        "</td><td>" +
        (v.repaired ?? v.after) +
        "</td></tr>",
    )
    .join("") +
  "</tbody></table>";
export function showBenchmarks(el) {
  const all = natural.summary[0];
  el.innerHTML =
    "<p>Mean absolute error in milliseconds across start and end times. Lower is better. Shift uses the same speech scores with one offset and no pause gate. A hold keeps the input, so it still counts.</p>" +
    "<h3>Unseen speakers · LibriSpeech dev-other</h3><p>We joined 330 recordings from 33 new readers, then applied five timing conditions per reel. Loose edges also change cue duration. We froze the models and decision rules before this test.</p>" +
    table(natural.summary) +
    "<p>Mean error was " +
    all.repaired +
    " ms. A 95% bootstrap interval over readers spans " +
    interval.mae.p025 +
    " to " +
    interval.mae.p975 +
    " ms. The 95th percentile boundary error was " +
    all.p95 +
    " ms. The reviewer held " +
    all.held +
    " of " +
    all.n +
    " cases. Each reader supplied one reel.</p>" +
    "<p>The first model alone averaged " +
    all.single +
    " ms. A second listener recovered " +
    all.recovered +
    " held proposals. The reviewer blocked " +
    natural.mismatches.blocked +
    " of " +
    natural.mismatches.n +
    " unrelated timing tracks. On a separate development set it missed " +
    (repeat.mismatches.n - repeat.mismatches.blocked) +
    " of " +
    repeat.mismatches.n +
    ". It cannot detect swapped words with identical timing.</p>" +
    "<h3>Development · harder mixes</h3>" +
    table(repeat.summary) +
    "<p>Forty extra reels, using disjoint clips from the calibration speakers. These guided the recovery policy. All three studies use constructed clip boundaries and controlled timing errors.</p>" +
    "<h3>Generated voices · 12 mixes</h3>" +
    table(synth.summary) +
    "<p>We trained 48 small trees on " +
    frames.train_frames.toLocaleString("en-US") +
    " generated frames. On four held-out Kokoro voices, speech detection F1 was " +
    frames.tree.f1.toFixed(3) +
    " versus " +
    frames.relative_db.f1.toFixed(3) +
    " for a relative volume threshold.</p>" +
    "<p>The tests do not cover every language, sound mix or editing pattern. See the source for the exact perturbations, licenses and individual results.</p>";
}
