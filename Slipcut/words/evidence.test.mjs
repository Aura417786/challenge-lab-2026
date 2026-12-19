import test from "node:test";
import assert from "node:assert/strict";
import { alphabet } from "./phonetics.mjs";
import { prior, edit } from "./compare.mjs";
import { featureNames } from "./spot.mjs";

function voice(sentence) {
  const path = [0, 0, 0];
  for (const c of sentence.replaceAll(" ", "|")) path.push(alphabet.indexOf(c), 0, 0);
  return prior(
    Float32Array.from({ length: path.length * alphabet.length }, (_, i) =>
      i % alphabet.length === path[Math.floor(i / alphabet.length)] ? 6 : -2,
    ),
  );
}
const obs = voice("THE GREEN BOAT HAS GONE");
const make = () => ({
  names: featureNames,
  revision: 1,
  offset: 0,
  trees: [
    [
      [1, 2, featureNames.indexOf("loss"), 0.1],
      [-1, -1, -1, -4],
      [-1, -1, -1, 2],
    ],
  ],
  threshold: 1,
});

import { partialWins, improvesBoth, paired, point, examine, probe } from "./evidence.mjs";
import { names } from "./review.mjs";

const a = "THE GREEN BOAT HAS GONE";
const b = "HIS FRESH MINT WAS GOOD";
const hearing = (s, text) => ({ obs: voice(s), text });
const rule = {
  names,
  revision: 1,
  center: names.map(() => 0),
  weights: names.map((n) => Number(n === "error")),
  bias: 0,
  threshold: 0.52,
  margin: 0.12,
  better: 0.1,
  pointer: make(),
};

test("reciprocal proposals must improve the alignment in both parts", () => {
  assert.equal(improvesBoth(hearing(a, b), a), true);
  assert.equal(improvesBoth(hearing(a, "THE GREEN BOAT WAS LOST"), a), false);
  assert.equal(improvesBoth(hearing(a, a), a), false);
  assert.equal(improvesBoth({ reason: "quiet" }, b), false);
  const rows = [hearing(a, b), hearing(b, a)];
  assert.deepEqual(
    paired(rows, rule).map((d) => d.partner),
    [1, 0],
  );
  assert.deepEqual(
    examine(rows, rule).map((d) => d.pin),
    [undefined, undefined],
  );
});
test("pointer follows the browser suppression rule even in the analysis", () => {
  const row = { obs, text: "THE GREEN SHIP HAS GONE" };
  assert.equal(point(row, { state: "skip" }, make()), null);
  assert.equal(point(row, { state: "flag" }, make()), null);
  assert.equal(point(row, { state: "clear" }, null), null);
  const [result] = examine([row], rule);
  assert.equal(result.state, "clear");
  assert.equal(result.pin.index, 2);
  assert.deepEqual(probe(row, row.text, 2, rule), [2, 2, 5, 0]);
  assert.deepEqual(probe(row, a, -1, rule), [-1, -1, 5, 0]);
  assert.deepEqual(probe(row, b, -1, rule), [-1, -1, 5, 1]);
  assert.deepEqual(probe({ reason: "format" }, a, -1, rule), [-1, -1, 5, 2]);
  assert.throws(() => examine([row], { ...rule, pointer: {} }));
});
test("ambient speech and repeated captions never imply permission to rewrite text", () => {
  const rows = [hearing(a, b), hearing(b, a), hearing(b, a)];
  const data = JSON.stringify(rows);
  const v = examine(rows, rule);
  assert.ok(v.every((d) => !d.pin && d.partner == null));
  assert.equal(JSON.stringify(rows), data);
  assert.ok(!JSON.stringify(v).includes("MINT"));
});

test("a two-piece repair can veto a swap even for unequal clause lengths", () => {
  const a = "MOVE THE PIANO BACK TO THE HALL";
  const b = "CALL FOR A DOCTOR";
  const c = "MOVE THE DOCTOR",
    d = "CALL FOR A PIANO BACK TO THE HALL";
  assert.equal(partialWins(b, a, a, b), false);
  assert.equal(partialWins(b, a, "MOVETHEPIANOBAKTOHTEHALL", "CALFORDOCTOR"), false);
  assert.equal(partialWins(c, d, a, b), true);
  assert.equal(partialWins(d, c, a, b), true);
  assert.equal(partialWins(c, d, b, a), true);
  assert.equal(partialWins("NO", "YES", "YES", "NO"), false);
});
test("partial exchange veto agrees with brute force over text cuts", () => {
  const letters = (s) => s.replace(/[^A-Z]/g, "");
  for (let k = 0; k < 24; k++) {
    const a = ["WHEN", "DID", "YOU", "ARRIVE", "HERE"].slice(k % 3);
    const b = ["NO", "MORE", "COLD", "SILVER", "FISH", "TODAY"].slice(k % 4);
    const x = letters(
      ["DIDARRIVEHERE", "WHENMORECOLDSILVER", "HEREFISHTODAY", "HERE", "TODAY"][k % 5],
    );
    const y = ["NOFISHTODAY", "MOREFISHHRE", "WITHNOMORESILVER", "HERE"][k % 4];
    const score = (f, g) => edit(x, f.join("")) + edit(y, g.join(""));
    let best = Infinity;
    for (let i = 1; i < a.length; i++)
      for (let j = 1; j < b.length; j++) {
        const left = a.slice(0, i).concat(b.slice(j)),
          right = b.slice(0, j).concat(a.slice(i));
        best = Math.min(best, score(left, right), score(right, left));
      }
    const expected =
      score(b, a) - best >= Math.max(4, Math.ceil(0.1 * (x.length + y.length)));
    assert.equal(partialWins(a.join(" "), b.join(" "), x, y), expected);
  }
});
