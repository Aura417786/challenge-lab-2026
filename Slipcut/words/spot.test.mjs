import test from "node:test";
import assert from "node:assert/strict";
import { alphabet } from "./phonetics.mjs";
import { prior } from "./compare.mjs";
import { spots, rankSpot, scoreToken, validSpot, featureNames } from "./spot.mjs";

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

test("a clean forced path gives no local loss and ordered point estimates", () => {
  const v = spots(obs, "THE GREEN BOAT HAS GONE");
  assert.equal(v.length, 5);
  for (const [index, x] of v.entries()) {
    assert.equal(x.x.length, featureNames.length);
    assert.ok(x.x.every(Number.isFinite));
    assert.equal(x.x[featureNames.indexOf("loss")], 0);
    assert.ok(x.end >= x.start);
    if (index > 0) assert.ok(v[index - 1].end < x.start);
  }
  assert.equal(rankSpot(v, make()), null);
});
test("find a word unsupported by the letter path without returning text or overriding captions", () => {
  const v = spots(obs, "THE GREEN SHIP HAS GONE");
  const c = make();
  validSpot(c);
  const p = rankSpot(v, c);
  assert.equal(p.index, 2);
  assert.deepEqual(Object.keys(p).sort(), ["end", "index", "start"]);
  assert.equal(scoreToken(v[2].x, c), 2);
  assert.equal(JSON.stringify(v).includes("SHIP"), false);
  assert.equal(rankSpot([], c), null);
});
test("an impossible or punctuation-only token is not localized", () => {
  assert.deepEqual(spots(obs, "BOOK ".repeat(34).trim()), []);
  assert.deepEqual(spots(obs, "THE ' BOAT HAS GONE"), []);
});
test("refuse bad trees and nonfinite evidence", () => {
  for (const change of [
    { threshold: NaN },
    { trees: [] },
    { trees: [[[1, 2, 0, 1]]] },
    {
      trees: [
        [
          [1, 1, 0, 1],
          [-1, -1, -1, 1],
        ],
      ],
    },
    { trees: [[[-1, -1, -1, NaN]]] },
    {
      trees: [
        [
          [0, 2, 0, 0],
          [-1, -1, -1, 1],
          [-1, -1, -1, -1],
        ],
      ],
    },
    { names: ["other"] },
  ]) {
    assert.throws(() => validSpot({ ...make(), ...change }));
  }
  assert.throws(() => scoreToken([NaN], make()));
});
