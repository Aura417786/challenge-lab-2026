import { extract, scoreFrames, waveBins } from "./features.mjs";
import model from "./model.json" with { type: "json" };
import { secondOpinion } from "./noise.mjs";
import { analyze } from "./engine.mjs";
self.onmessage = ({ data: { type, payload } }) => {
  try {
    if (type === "listen") {
      const prob = scoreFrames(extract(payload.audio), model);
      const wave = waveBins(
        payload.audio,
        Math.min(2400, payload.audio.length),
      );
      self.postMessage({ out: { prob, wave } }, [prob.buffer, wave.buffer]);
    } else if (type === "align") {
      self.postMessage({ out: analyze(payload) });
    } else if (type === "recover") {
      self.postMessage({ out: secondOpinion(payload) });
    } else throw Error("Unknown worker task.");
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
