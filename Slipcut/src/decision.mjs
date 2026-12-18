import { measure } from "./engine.mjs";
export function requestReview(fit, prob, cues) {
  if (fit.kind !== "hold" || cues.length < 3) return false;
  let lo = 1,
    hi = 0;
  for (const p of prob) {
    lo = Math.min(p, lo);
    hi = Math.max(p, hi);
  }
  return hi - lo > 0.1;
}
export function reconcile(primary, other, prob) {
  if (primary.kind !== "hold") return { ...primary, prob, filtered: false };
  const originalAfter = measure(other.corrected, prob);
  const ok = other.kind !== "hold" && originalAfter + 0.008 >= primary.before;
  const item = {
    agent: "Reviewer",
    tool: "Recheck with stationary noise reduced",
    detail: ok
      ? "A second fit passed both checks. Playback stays original."
      : "No supported second fit. Preserve the input.",
    flag: ok ? "ok" : "hold",
  };
  if (ok) {
    const { before, after, ...plan } = other;
    // The displayed comparison uses one unchanged scale: raw probability on both tracks.
    return {
      ...plan,
      before: primary.before,
      after: originalAfter,
      prob,
      filtered: true,
      noiseFit: { before, after },
      log: [...primary.log, item, ...other.log],
    };
  }
  return {
    ...primary,
    prob,
    filtered: true,
    log: [...primary.log, item, ...other.log],
  };
}
