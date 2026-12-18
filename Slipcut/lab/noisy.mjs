import { estimateSpeech } from "../src/noise.mjs";
import { extract } from "../src/features.mjs";
import fs from "node:fs";
for (const { file } of JSON.parse(fs.readFileSync(".scratch/noisy.json"))) {
  const b = fs.readFileSync(".scratch/" + file);
  const audio = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const matrix = extract(estimateSpeech(audio));
  fs.writeFileSync(
    ".scratch/" + file + ".n2",
    new Uint8Array(Float32Array.from(matrix.flat()).buffer),
  );
}
