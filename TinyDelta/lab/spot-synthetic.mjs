import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { scan } from "../src/scan.mjs";
import { describe } from "../src/measure.mjs";
import { magnify } from "../src/spot.mjs";
import { design, shoot } from "./plates.mjs";
import { checkFreeze } from "./freeze.mjs";
import { verifyLens } from "./verify-lens.mjs";
checkFreeze();
verifyLens();
for (const name of ["locked", "stress"]) {
  const info = gunzipSync(readFileSync("evidence/" + name + ".jsonl.gz"))
    .toString()
    .trim()
    .split("\n")
    .map(JSON.parse);
  const rows = [];
  for (const r of info) {
    if (!r.different) continue;
    const { img, copy } = design(r.seed);
    const a = scan(
      await shoot(r.reverse ? copy : img, r.seed * 409 + 86223, r.qA),
    );
    const b = scan(
      await shoot(!r.reverse ? copy : img, r.seed * 563 + 4613441, r.qB),
    );
    const markers = describe(a, b, r.map).hot;
    const base = markers.length ? markers : r.marker ? [r.marker] : [];
    const { hot } = magnify(a, b, { map: r.map, advice: r.advice, hot: base });
    const dist = hot[0]
      ? Math.hypot(hot[0].x - r.truth[0], hot[0].y - r.truth[1])
      : 10000;
    rows.push({
      seed: r.seed,
      kind: r.kind,
      first: r.distance <= 30,
      second: dist <= 30,
    });
    img.width = copy.width = 1;
    if (rows.length % 100 === 0) console.log(name, rows.length);
  }
  const summary = {
    set: name,
    n: rows.length,
    original: rows.filter((s) => s.first).length,
    updated: rows.filter((s) => s.second).length,
  };
  console.log(summary);
  writeFileSync(
    "evidence/spot-" + name + ".json",
    JSON.stringify(
      {
        summary,
        at: new Date(),
        misses: rows.filter((s) => !s.second || !s.first),
      },
      null,
      2,
    ),
  );
}
