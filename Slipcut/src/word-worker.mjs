import { examine } from "../words/evidence.mjs";
import { take, validateRule } from "../words/review.mjs";
import { listen } from "../words/reader.mjs";
import weights from "../words/letters.slp";
import rule from "../words/policy.json";
import { validate } from "./captions.mjs";

self.onmessage = ({ data }) => {
  try {
    const start = performance.now();
    const { cues, pcm } = data;
    if (
      !(pcm instanceof Float32Array) ||
      pcm.length > 9600000 ||
      pcm.length < 9000 ||
      !validate(cues, Math.ceil(pcm.length / 16) + 1).ok
    )
      throw Error();
    validateRule(rule);
    const model = listen(weights);
    const state = [];
    for (let i = 0; i < cues.length; i++) {
      state.push(take(model, pcm, cues, i));
      if (i === 0 || (i + 1) % 4 === 0 || i === cues.length - 1)
        postMessage({ stage: "line", processed: i + 1 });
    }
    const rows = examine(state, rule);
    postMessage({
      stage: "done",
      result: {
        rows,
        mode: model.mode,
        ms: Math.round(performance.now() - start),
      },
    });
  } catch {
    postMessage({ stage: "error" });
  }
};
