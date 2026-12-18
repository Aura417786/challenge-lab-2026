// A separate layout family. Never use this file to choose model parameters.
import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { W, H, scan } from "../src/scan.mjs";
import { shoot, random } from "./plates.mjs";
import { baseline } from "../src/measure.mjs";
import { measurePair } from "../src/compare.mjs";
import { checkFreeze } from "./freeze.mjs";
checkFreeze();
const meta = JSON.parse(readFileSync("scratch/field/metadata.json", "utf8"));
const rows = [],
  adj = [];
let prev;
for (let i = 1; i <= 85; i++) {
  const image = await loadImage("scratch/field/" + i + ".png");
  const img = createCanvas(W, H),
    c = img.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(image, 0, 0, W, H);
  const copy = createCanvas(W, H),
    p = copy.getContext("2d");
  p.drawImage(img, 0, 0);
  const rng = random(i * 10941 + 2026);
  // Insert one visible local mark. Avoid an already dark background.
  const a0 = c.getImageData(0, 0, W, H).data;
  let x = 0,
    y = 0;
  for (let j = 0; j < 500; j++) {
    x = Math.round(40 + rng(W - 80));
    y = Math.round(30 + rng(H - 60));
    let sum = 0;
    for (let v = -3; v <= 3; v++)
      for (let u = -3; u <= 3; u++) sum += a0[((y + v) * W + x + u) * 4 + 1];
    if (sum > 49 * 224) break;
  }
  const kind = ["point", "line", "tint", "question"][i % 4];
  p.fillStyle = "#171a26";
  if (kind === "point") {
    p.beginPath();
    p.arc(x, y, 1.9, 0, 2 * Math.PI);
    p.fill();
  }
  if (kind === "line") {
    p.fillRect(x - 9, y - 1, 18, 2);
  }
  if (kind === "tint") {
    p.fillStyle = "#ef4913";
    p.fillRect(x - 5, y - 4, 10, 8);
  }
  if (kind === "question") {
    p.font = "bold 16px Georgia";
    p.fillText("?", x - 4, y + 5);
  }
  const a = scan(a0),
    qB = (i % 2) + 1;
  for (const different of [false, true]) {
    const b = scan(await shoot(different ? copy : img, i * 290113 + 59231, qB));
    const result = measurePair(a, b);
    const { features, map, hot } = result;
    const row = {
      seed: i,
      different,
      kind,
      qA: 0,
      qB,
      baseRepeat: baseline(a, b),
      map,
      truth: [x, y],
      distance: hot.length ? Math.hypot(hot[0].x - x, hot[0].y - y) : 10000,
      marker: hot[0] || null,
      features,
    };
    rows.push(row);
  }
  if (prev) {
    const r = measurePair(prev, a);
    const info = meta.adjacent[i - 2];
    adj.push({
      ...info,
      raw: r.advice,
      thumb: baseline(prev, a),
      corr: r.features.correlation,
      withText: info.textDiff ? "change" : r.advice,
    });
  }
  prev = a;
  img.width = copy.width = 1;
  if (i % 10 === 0) console.log("Processed", i);
}
writeFileSync(
  "scratch/field-eval.jsonl",
  rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
);
writeFileSync(
  "evidence/adjacent.json",
  JSON.stringify(
    { source: meta.source, renderer: meta.renderer, rows: adj },
    null,
    2,
  ),
);
console.log(
  "External",
  rows.length,
  "paired trials and",
  adj.length,
  "unlabelled adjacent pairs.",
);
