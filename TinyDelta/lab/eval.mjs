import fs from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { judge } from "../src/judge.mjs";
import { random } from "./plates.mjs";
import model from "../src/model.json" with { type: "json" };
import { checkFreeze } from "./freeze.mjs";
const frozen = checkFreeze();
const names = ["locked", "stress", "field"];
const limits = { locked: 540, stress: 270, field: 85 };
const write = process.argv.includes("--save");
const pick = Number;
const round = (x) => Number(x.toFixed(6));
function interval(k, n) {
  const z = 1.959964,
    p = k / n,
    den = 1 + (z * z) / n;
  const m = (p + (z * z) / (2 * n)) / den,
    d = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [round(Math.max(0, m - d)), round(Math.min(1, m + d))];
}
function blocks(scores) {
  const random01 = random(876231);
  const list = [];
  for (let i = 0; i < 4000; i++) {
    let sum = 0;
    for (let j = 0; j < scores.length; j++)
      sum += scores[Math.floor(random01(scores.length))];
    list.push(sum / scores.length);
  }
  list.sort((a, b) => a - b);
  return [round(list[100]), round(list[3899])];
}
function auc(positives, negatives) {
  let u = 0;
  for (const p of positives)
    for (const n of negatives) u += p > n ? 1 : p === n ? 0.5 : 0;
  return round(u / positives.length / negatives.length);
}
function report(name, rows) {
  const n = limits[name];
  assert.equal(n * 2, rows.length);
  const b = rows.map((r) => ({ ...r, ...judge(r.features, model) }));
  const changes = b.filter((r) => r.different),
    copies = b.filter((r) => !r.different);
  assert.equal(new Set(b.map((r) => r.seed)).size, n);
  assert.equal(changes.length, n);
  assert.ok(
    copies.every(
      (r, i) => r.seed === changes[i].seed && r.kind === changes[i].kind,
    ),
  );
  assert.ok(
    rows.every(
      (r, i) =>
        r.risk == null ||
        (Math.abs(r.risk - b[i].risk) < 1e-10 && r.advice === b[i].advice),
    ),
  );
  const any = (set) => ({
    repeat: set.filter((t) => t.advice === "repeat").length,
    review: set.filter((t) => t.advice === "review").length,
    change: set.filter((t) => t.advice === "change").length,
  });
  const errors = (rows) => ({
    edits: any(rows.filter((t) => t.different)),
    copies: any(rows.filter((t) => !t.different)),
  });
  const classification = errors(b);
  const hits = changes.filter((r) => r.distance <= 30).length;
  const details = {};
  for (const kind of [...new Set(b.map((r) => r.kind))].sort())
    details[kind] = errors(b.filter((r) => r.kind === kind));
  const learned = (r) => r.risk >= 0.5;
  const correct = (r, rule) => pick(rule(r) === r.different);
  const candidates = {
    thumbnail: {
      prediction: (r) => !r.baseRepeat,
      rank: (r) => 1 - r.features.affinity,
    },
    alignment: {
      prediction: (r) => r.features.correlation < 0.97,
      rank: (r) => 1 - r.features.correlation,
    },
    trees: { prediction: learned, rank: (r) => r.risk },
  };
  const baselines = {};
  for (const [key, { prediction, rank }] of Object.entries(candidates)) {
    const ok = b.filter((r) => correct(r, prediction)).length;
    const gap = changes.map((a, i) =>
      [a, copies[i]].reduce(
        (v, r) => v + (correct(r, learned) - correct(r, prediction)) / 2,
        0,
      ),
    );
    baselines[key] = {
      correct: ok,
      missed: changes.filter((r) => !prediction(r)).length,
      accuracy: round(ok / b.length),
      auc: auc(changes.map(rank), copies.map(rank)),
      gainCI: blocks(gap),
    };
  }
  const examples = changes
    .filter((r) => r.advice === "repeat" || r.risk < 0.5 || r.distance > 30)
    .map((r) => ({
      sheet: r.seed,
      kind: r.kind,
      advice: r.advice,
      score: round(r.risk),
      distance: round(r.distance),
    }));
  return {
    name,
    documents: n,
    rows: b.length,
    threshold: model.threshold,
    baselines,
    classification,
    editMissCI: interval(classification.edits.repeat, n),
    repeatCoverageCI: interval(classification.copies.repeat, n),
    hits,
    hitCI: interval(hits, n),
    details,
    examples,
  };
}
const reports = {};
for (const name of names) {
  const f = "evidence/" + name + ".jsonl.gz";
  let rows;
  if (write) {
    const data = fs.readFileSync("scratch/" + name + "-eval.jsonl", "utf8");
    rows = data.trim().split("\n").map(JSON.parse);
    assert.equal(rows.length, limits[name] * 2);
    fs.writeFileSync(f, gzipSync(data, { level: 8 }));
  } else
    rows = gunzipSync(fs.readFileSync(f))
      .toString()
      .trim()
      .split("\n")
      .map(JSON.parse);
  const r = report(name, rows);
  const { details, examples, ...main } = r;
  console.log(JSON.stringify(main));
  reports[name] = r;
}
const path = "evidence/benchmarks.json";
if (write)
  fs.writeFileSync(
    path,
    JSON.stringify({ frozen, measured: new Date(), reports }, null, 2) + "\n",
  );
else
  assert.deepStrictEqual(
    reports,
    JSON.parse(fs.readFileSync(path, "utf8")).reports,
  );
