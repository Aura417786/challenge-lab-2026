// One group per document, two matched trials with identical camera perturbations.
import fs from "node:fs";
import { design, shoot, random } from "./plates.mjs";
import { W, H, scan } from "../src/scan.mjs";
import { register } from "../src/align.mjs";
import { describe, baseline } from "../src/measure.mjs";
const label = process.argv[2] || "smoke";
const profiles = {
  smoke: [99, 12],
  train: [1100, 1980],
  validation: [11001, 450],
};
if (!Object.hasOwn(profiles, label)) throw Error("unknown fixture split");
const [start, take] = profiles[label];
const end = start + take;
fs.mkdirSync("scratch", { recursive: true });
const file = "scratch/" + "v2-" + label + ".jsonl";
const sink = fs.openSync(file, "w");
const runAt = Date.now();
let baseOK = 0,
  tiny = 0,
  correctHot = 0;
for (let seed = start; seed < end; seed++) {
  const { img, copy, x, y, kind, s } = design(seed);
  const rng = random(671069 + seed * 65537);
  const qA = label === "stress" ? 2 : rng() < 0.57 ? 0 : rng() < 0.7 ? 1 : 2;
  const qB = label === "stress" ? 3 : rng() < 0.12 ? 0 : rng() < 0.35 ? 1 : 2;
  const reverse = rng() < 0.5;
  const mark = { x, y };
  const a = scan(
    await shoot(reverse ? copy : img, seed * 409 + 86223, qA, mark),
  );
  const saved = { x: mark.x, y: mark.y };
  for (const different of [false, true]) {
    const b = scan(
      await shoot(different !== reverse ? copy : img, seed * 563 + 4613441, qB),
    );
    const map = register(a, b);
    const { features, hot } = describe(a, b, map);
    const score = baseline(a, b);
    const distance = hot.length
      ? Math.hypot(hot[0].x - saved.x, hot[0].y - saved.y)
      : 10000;
    const row = {
      seed,
      different,
      kind,
      qA,
      qB,
      scale: s,
      baseRepeat: score,
      map,
      truth: [saved.x, saved.y],
      reverse,
      marker: hot[0] || null,
      distance,
      features,
    };
    fs.writeSync(sink, JSON.stringify(row) + "\n");
    if (score !== different) baseOK++;
    if (different) {
      tiny++;
      if (distance <= 30) correctHot++;
    }
  }
  img.width = copy.width = 1;
  if ((seed - start + 1) % 40 === 0 || seed + 1 === end) {
    const log = {
      label,
      documents: tiny,
      total: take,
      trials: tiny * 2,
      seconds: (Date.now() - runAt) / 1000,
      baseOK,
      correctHot,
      memory: Math.round(process.memoryUsage().rss / 1048576),
    };
    console.log(JSON.stringify(log));
    fs.writeFileSync(
      "scratch/v2-" + label + "-progress.json",
      JSON.stringify(log),
    );
  }
}
fs.closeSync(sink);
