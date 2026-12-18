// A separate layout family. No change to the classifier. Chapter 1 has already been inspected.
import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { W, H, scan } from "../src/scan.mjs";
import { shoot, random } from "./plates.mjs";
import { baseline } from "../src/measure.mjs";
import { measurePair } from "../src/compare.mjs";
import { checkFreeze } from "./freeze.mjs";
import { magnify } from "../src/spot.mjs";
import { verifyLens } from "./verify-lens.mjs";
checkFreeze();
const ch = process.argv[2] || "1";
if (!["1", "2"].includes(ch)) throw Error("Use chapter 1 or 2");
if (ch === "2") verifyLens();
const root = ch === "1" ? "scratch/field/" : "scratch/field2/";
const meta = JSON.parse(readFileSync(root + "metadata.json", "utf8"));
const rows = [],
  adj = [];
let prev;
for (let i = 1; i <= meta.adjacent.length + 1; i++) {
  const image = await loadImage(root + i + ".png");
  const img = createCanvas(W, H),
    c = img.getContext("2d");
  c.imageSmoothingQuality = "high";
  c.drawImage(image, 0, 0, W, H);
  const copy = createCanvas(W, H),
    p = copy.getContext("2d");
  p.drawImage(img, 0, 0);
  const rng = random(i * 10941 + (ch === "1" ? 2026 : 9063));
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
  for (const different of [true]) {
    const b = scan(
      await shoot(
        different ? copy : img,
        i * 290113 + (ch === "1" ? 59231 : 98009),
        qB,
      ),
    );
    const result = measurePair(a, b);
    const { hot } = magnify(a, b, result);
    const { map } = result;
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
      advice: result.advice,
      original: result.hot.length
        ? Math.hypot(result.hot[0].x - x, result.hot[0].y - y)
        : 10000,
      previous: result.hot[0] || null,
    };
    rows.push(row);
  }

  img.width = copy.width = 1;
}
const hits = (which) => rows.filter((r) => r[which] <= 30).length;
console.log(
  "chapter",
  ch,
  rows.length,
  "first marker",
  hits("original"),
  "new",
  hits("distance"),
);
console.log(
  "new misses",
  rows.filter((r) => r.distance > 30).map((r) => [r.seed, r.kind, r.marker]),
);
if (ch === "2")
  writeFileSync(
    "evidence/spot-independent.json",
    JSON.stringify({ source: meta.source, at: new Date(), rows }, null, 2),
  );
else
  writeFileSync(
    "evidence/spot-development.json",
    JSON.stringify({ source: meta.source, at: new Date(), rows }, null, 2),
  );
