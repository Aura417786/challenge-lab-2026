// A second signal for rejection: do the *interior gaps* actually sound different?
// Exclude leading and trailing silence. Those are easy to match by accident.
import { STEP } from "./features.mjs";
export function gapEvidence(cues, prob) {
  const mean = (a, b) => {
    const left = Math.max(0, Math.ceil(a / STEP)),
      right = Math.min(prob.length, Math.floor(b / STEP));
    let sum = 0;
    for (let j = left; j < right; j++) sum += prob[j];
    return right > left ? sum / (right - left) : 0;
  };
  const silence = [];
  let voice = 0,
    hits = 0;
  for (let i = 0; i < cues.length; i++) {
    const { start, end } = cues[i];
    const trim = Math.min(80, (end - start) * 0.14);
    voice += mean(start + trim, end - trim);
    if (i && start - cues[i - 1].end >= 210) {
      const left = cues[i - 1].end;
      const edge = Math.min(90, (start - left) * 0.2);
      const activity = mean(left + edge, start - edge);
      silence.push(activity);
      hits += Number(activity < 0.36);
    }
  }
  voice /= cues.length;
  const noise =
    silence.reduce((s, x) => s + x, 0) / Math.max(1, silence.length);
  return {
    voice,
    noise,
    n: silence.length,
    contrast: voice - noise,
    hits: hits / Math.max(1, silence.length),
  };
}
