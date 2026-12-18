import { test } from "node:test";
import assert from "node:assert/strict";
import { judge, score, reason } from "../src/judge.mjs";
const model = {
  fields: ["peak"],
  offset: 0,
  trees: [[[0, 20, 1, 2], [-5], [6]]],
  threshold: 0.02,
};
const one = {
  peak: 0,
  texture: 0.13,
  contrast: 200,
  correlation: 0.95,
  lostInk: 0.0005,
  areaLost: 0.02,
  sharpRatio: 0.8,
  distortion: 14,
  shift: 11,
  boundary: 0.003,
  sharpness: 0.4,
};
test("a transparent tree reproduces both sigmoid leaves and the split direction", () => {
  assert.ok(
    Math.abs(score({ ...one, peak: 20 }, model) - 1 / (1 + Math.exp(5))) <
      1e-10,
  );
  assert.ok(score({ ...one, peak: 21 }, model) > 0.99);
  assert.equal(judge(one, model).advice, "repeat");
  assert.equal(judge({ ...one, peak: 21 }, model).advice, "change");
});
test("blank, cropped, misaligned, low resolution, poor contrast and aspect mismatches always abstain from repeat", () => {
  assert.equal(judge(one, model, { textConflict: true }).advice, "change");
  for (const data of [
    { texture: 0 },
    { lostInk: 0.05 },
    { shift: 37 },
    { contrast: 19 },
    { correlation: 0.67 },
    { sharpRatio: 0.1 },
    { areaLost: 0.1 },
    { distortion: 30 },
  ]) {
    const r = judge({ ...one, ...data }, model);
    assert.equal(r.advice, "review");
    assert.ok(reason(r).length > 15);
  }
  for (const meta of [
    { ratioGap: 0.3 },
    { shortEdge: 120 },
    { textUnavailable: true },
  ]) {
    assert.equal(judge(one, model, meta).advice, "review");
  }
});
test("abstain on missing and nonfinite inputs and near threshold", () => {
  for (const bad of [undefined, NaN, Infinity]) {
    assert.equal(judge({ ...one, peak: bad }, model).advice, "review");
  }
  assert.equal(
    judge({ ...one }, { ...model, threshold: 0.001 }).advice,
    "review",
  );
});
