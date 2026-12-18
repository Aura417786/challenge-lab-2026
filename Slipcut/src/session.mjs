import { requestReview, reconcile } from "./decision.mjs";
import { validate } from "./captions.mjs";
export class Retryable extends Error {}
export async function coordinate(job, evaluate, observe = () => {}) {
  const { cues, duration, audio } = job;
  const log = [];
  let retries = 0;
  const tell = (agent, tool, detail, flag = "ok") => {
    const item = { agent, tool, detail, flag };
    log.push(item);
    observe(item);
  };
  const dispatch = async (type, payload) => {
    let attempt = 0;
    while (true) {
      const t = performance.now();
      try {
        const res = await evaluate(type, payload, attempt);
        tell(
          type === "listen"
            ? "Listener"
            : type === "recover"
              ? "Restorer"
              : "Aligner",
          type === "listen"
            ? "Save acoustic checkpoint"
            : type === "recover"
              ? "Run Reed-72 on the cleaned copy"
              : "Search candidate edits",
          Math.round(performance.now() - t) + " ms · attempt " + (attempt + 1),
        );
        return res;
      } catch (e) {
        if (!(e instanceof Retryable) || attempt !== 0) throw e;
        tell(
          "Coordinator",
          "Retry " + type,
          e.message +
            (type === "align"
              ? " · reuse speech scores"
              : " · use retained audio"),
          "retry",
        );
        retries++;
        attempt++;
      }
    }
  };
  const checkpoint = await dispatch("listen", { audio });
  let proposal = await dispatch("align", {
    cues,
    duration,
    prob: checkpoint.prob,
  });
  if (requestReview(proposal, checkpoint.prob, cues)) {
    const extra = await dispatch("recover", { audio, cues, duration });
    proposal = reconcile(proposal, extra, checkpoint.prob);
  }
  return {
    ...checkpoint,
    ...proposal,
    log: [...log, ...proposal.log],
    retries,
  };
}
export function history(cues, digest) {
  return {
    format: "slipcut-1",
    digest,
    times: cues.map(({ start, end }) => [start, end]),
  };
}
export function restore(data, cues, digest, duration) {
  if (!digest || data?.format !== "slipcut-1" || data.digest !== digest)
    throw Error(
      "This edit list belongs to a different audio and caption pair.",
    );
  if (!Array.isArray(data.times) || data.times.length !== cues.length)
    throw Error("The edit list has a different cue count.");
  const out = data.times.map((v, i) => {
    if (!Array.isArray(v) || v.length !== 2)
      throw Error("Invalid edit list row.");
    return { ...cues[i], start: v[0], end: v[1] };
  });
  const check = validate(out, duration, cues);
  if (!check.ok) throw Error(check.issues[0]);
  return out;
}
export async function fingerprint(bytes, captions) {
  const sha = async (b) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", b));
  const media = await sha(bytes);
  const raw = new TextEncoder().encode(JSON.stringify(captions));
  const all = new Uint8Array(32 + raw.length);
  all.set(media);
  all.set(raw, 32);
  return Array.from(await sha(all), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
