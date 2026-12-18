import fs from "node:fs";
import { design, shoot } from "./plates.mjs";
import { scan } from "../src/scan.mjs";
import { mass } from "../src/mass.mjs";
const label = process.argv[2] || "train";
if (!["train", "validation", "smoke"].includes(label))
  throw Error("Only development splits");
const preview = Number(process.argv[3]) || 0;
const rows = fs
  .readFileSync("scratch/v2-" + label + ".jsonl", "utf8")
  .trim()
  .split("\n")
  .filter((r) => r.endsWith("}"))
  .map(JSON.parse);
const total = preview || { train: 1980, validation: 450, smoke: 12 }[label];
const begin = Date.now();
const start = Number(process.argv[4]) || 0;
const file = "scratch/v3-" + label + ".jsonl";
const prev = start
  ? fs.readFileSync(file, "utf8").trim().split("\n").map(JSON.parse)
  : [];
if (
  prev.length !== start * 2 ||
  prev.some(
    (r, i) => r.seed !== rows[i].seed || r.different !== rows[i].different,
  )
)
  throw Error("resume mismatch");
const out = fs.openSync(file, start ? "a" : "w");
let hits = prev.filter(
  (r) =>
    r.different &&
    r.inkMarker &&
    Math.hypot(r.inkMarker.x - r.truth[0], r.inkMarker.y - r.truth[1]) <= 30,
).length;
for (let i = start; i < total; i++) {
  if (!rows[2 * i + 1]) throw Error("waiting for pair " + i);
  const { seed, reverse, qA, qB } = rows[2 * i];
  const { img, copy } = design(seed);
  const a = scan(await shoot(reverse ? copy : img, seed * 409 + 86223, qA));
  for (let j = 0; j < 2; j++) {
    const row = rows[i * 2 + j];
    const b = scan(
      await shoot(
        row.different !== reverse ? copy : img,
        seed * 563 + 4613441,
        qB,
      ),
    );
    const { features, hot } = mass(a, b, row.map);
    row.features = { ...row.features, ...features };
    row.inkMarker = hot[0] || null;
    if (
      row.different &&
      hot[0] &&
      Math.hypot(hot[0].x - row.truth[0], hot[0].y - row.truth[1]) <= 30
    )
      hits++;
    fs.writeSync(out, JSON.stringify(row) + "\n");
  }
  img.width = copy.width = 1;
  if ((i + 1) % 100 === 0 || i + 1 === total) {
    const status = {
      label,
      done: i + 1,
      total,
      hits,
      seconds: (Date.now() - begin) / 1000,
    };
    console.log(status);
    fs.writeFileSync(
      "scratch/v3-" + label + "-progress.json",
      JSON.stringify(status),
    );
  }
}
fs.closeSync(out);
