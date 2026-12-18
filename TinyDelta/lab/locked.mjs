// Use exactly the browser feature and scoring path. Contains no threshold fitting.
import fs from "node:fs";
import { design, shoot, random } from "./plates.mjs";
import { scan } from "../src/scan.mjs";
import { measurePair } from "../src/compare.mjs";
import { baseline } from "../src/measure.mjs";
import { checkFreeze } from "./freeze.mjs";
checkFreeze();
const label = process.argv[2] || "locked";
const profiles = { locked: [31001, 540], stress: [41001, 270] };
if (!Object.hasOwn(profiles, label)) throw Error("unknown evaluation split");
const [start, take] = profiles[label];
const end = start + take;
fs.mkdirSync("scratch", { recursive: true });
const sink = fs.openSync("scratch/" + label + "-eval.jsonl", "w");
const runAt = Date.now();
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
  for (const different of [false, true]) {
    const b = scan(
      await shoot(different !== reverse ? copy : img, seed * 563 + 4613441, qB),
    );
    const { map, features, hot, advice, risk } = measurePair(a, b);
    const distance = hot.length
      ? Math.hypot(hot[0].x - mark.x, hot[0].y - mark.y)
      : 10000;
    const row = {
      seed,
      different,
      kind,
      qA,
      qB,
      scale: s,
      baseRepeat: baseline(a, b),
      map,
      truth: [mark.x, mark.y],
      reverse,
      marker: hot[0] || null,
      distance,
      features,
      advice,
      risk,
    };
    fs.writeSync(sink, JSON.stringify(row) + "\n");
  }
  img.width = copy.width = 1;
  if ((seed - start + 1) % 30 === 0 || seed + 1 === end) {
    const log = {
      label,
      documents: seed - start + 1,
      total: take,
      seconds: (Date.now() - runAt) / 1000,
    };
    console.log(JSON.stringify(log));
    fs.writeFileSync(
      "scratch/" + label + "-eval-progress.json",
      JSON.stringify(log),
    );
  }
}
fs.closeSync(sink);
