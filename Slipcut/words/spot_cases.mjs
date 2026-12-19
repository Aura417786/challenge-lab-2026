// Development-only collection. No text or audio in the output.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listen } from "./reader.mjs";
import { listenToLine } from "./review.mjs";
import { spots, featureNames } from "./spot.mjs";
const [, , path, weight] = process.argv;
const model = listen(new Uint8Array(readFileSync(weight)));
const lines = JSON.parse(readFileSync(join(path, "meta.json")));
const a = readFileSync(join(path, "pcm.f32"));
const wave = new Float32Array(a.buffer, a.byteOffset, a.length / 4);
const data = [];
let cursor = 0;
for (let channel = 0; channel < 2; channel++) {
  for (const [i, line] of lines.entries()) {
    const { obs } = listenToLine(
      model,
      wave.subarray(cursor, cursor + line.n),
      line.variants[0][1],
    );
    cursor += line.n;
    for (const [sample, [gold, text]] of line.variants.entries()) {
      const set = obs ? spots(obs, text) : [];
      data.push({ i, noise: channel, sample, gold, values: set.map((t) => t.x) });
    }
  }
}
if (cursor !== wave.length) throw Error("Frame shape");
process.stdout.write(JSON.stringify({ names: featureNames, data }));
