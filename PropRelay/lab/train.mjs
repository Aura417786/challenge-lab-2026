import { features, classify } from "../src/features.mjs";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const examples = JSON.parse(await readFile("lab/utterances.json", "utf8"));
const labels = Object.keys(examples);
const inputs = labels.flatMap((y, j) =>
  examples[y].flatMap((t) =>
    [t, "please " + t, "could you " + t + " for these dates"].map((text) => ({
      label: j,
      vector: features(text),
    })),
  ),
);
let seed = 92746;
const next = () =>
  (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32;
const weights = {};
for (const item of inputs)
  for (const key of item.vector.keys()) weights[key] ??= labels.map(() => 0);
for (let epoch = 0; epoch < 35; epoch++) {
  for (let i = inputs.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [inputs[i], inputs[j]] = [inputs[j], inputs[i]];
  }
  for (const { label, vector } of inputs) {
    const scores = labels.map(() => 0);
    for (const [k, v] of vector)
      for (let i = 0; i < labels.length; i++) scores[i] += weights[k][i] * v;
    const ex = scores.map((z) => Math.exp(z / 1.08)),
      total = ex.reduce((a, b) => a + b, 0);
    const step = 0.91 / (1 + epoch * 0.05);
    for (const [k, v] of vector)
      for (let i = 0; i < labels.length; i++)
        weights[k][i] += step * v * ((label === i ? 1 : 0) - ex[i] / total);
  }
}
for (const row of Object.values(weights))
  for (let i = 0; i < row.length; i++) row[i] = Number(row[i].toFixed(4));
const model = {
  labels,
  training: inputs.length,
  features: Object.keys(weights).length,
  weights,
};
const body = JSON.stringify(model);
if (process.argv.includes("--check"))
  assert.equal(body, (await readFile("src/intent.json", "utf8")).trim());
else await writeFile("src/intent.json", body + "\n");
console.log(
  model.labels,
  model.features,
  inputs.length,
  "rows",
  body.length,
  "bytes",
);
for (const t of [
  "Quote the current plan",
  "Show a cheaper option",
  "Check the partner room",
  "Bring the cost down to $50",
  "What is the lightest load",
  "Hold the kit",
  "Which lamps are on loan?",
  "Hello",
])
  console.log(t, classify(t, model));
