import { random, design, shoot } from "./plates.mjs";
import { scan } from "../src/scan.mjs";
import { fit, register } from "../src/align.mjs";
import { describe } from "../src/measure.mjs";
import { writeFileSync, readFileSync } from "node:fs";
const max = Number(process.argv[2]) || 120;
const original = readFileSync("scratch/train.jsonl", "utf8")
  .trim()
  .split("\n")
  .slice(0, 480 * 2)
  .map(JSON.parse);
const set = original
  .filter((r) => r.different && r.features.correlation < 0.78)
  .slice(0, max);
const log = [];
for (const row of set) {
  const { seed, qA, qB } = row;
  const { img, copy, x, y } = design(seed);
  const a = scan(await shoot(img, seed * 409 + 86223, qA));
  const b = scan(await shoot(copy, seed * 563 + 4613441, qB));
  const m = register(a, b);
  const z = describe(a, b, m);
  log.push({
    seed,
    orig: row.features.correlation,
    after: z.features.correlation,
    previousHit: row.distance <= 30,
    nowHit:
      z.hot.length > 0 && Math.hypot(z.hot[0].x - x, z.hot[0].y - y) <= 30,
  });
  img.width = copy.width = 1;
}
console.log(log.length, "failed alignments revisited");
console.log("correlation>.78", log.filter((r) => r.after > 0.78).length);
console.log(
  "markers within 30",
  log.filter((r) => r.previousHit).length,
  log.filter((r) => r.nowHit).length,
);
writeFileSync("scratch/align-more.json", JSON.stringify(log, null, 2));
