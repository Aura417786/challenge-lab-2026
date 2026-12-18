import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const json = (leaf) =>
  JSON.parse(
    readFileSync(new URL("../lab/" + leaf + ".json", import.meta.url)),
  );
test("inference code and weights match the frozen validation protocol", () => {
  const locked = json("repeat-freeze").sha256;
  const first = json("validation-freeze").sha256;
  for (const [file, hash] of Object.entries(locked)) {
    const text = readFileSync(
      new URL("../" + file, import.meta.url),
      "utf8",
    ).replaceAll("\r", "");
    assert.equal(createHash("sha256").update(text).digest("hex"), hash, file);
    if (file.startsWith("src/")) assert.equal(first[file], hash);
  }
});
test("second set of reels uses separate speech clips and contains all conditions", () => {
  const train = json("reader-results"),
    test = json("repeat-results");
  const ids = new Set(train.data.flatMap((d) => d.utterances));
  const repeat = new Set(test.data.flatMap((d) => d.utterances));
  assert.equal(ids.size, 400);
  assert.equal(repeat.size, 400);
  assert.deepEqual(
    [...repeat].filter((v) => ids.has(v)),
    [],
  );
  for (const s of [train, test]) {
    assert.equal(s.data.length, 200);
    for (const row of s.summary) {
      const g = s.data.filter((d) => row.name === "all" || row.name === d.name);
      assert.equal(row.n, g.length);
      for (const k of ["raw", "shift", "repaired"]) {
        const ms = g.flatMap((d) => d[k]);
        assert.equal(
          row[k],
          Math.round((10 * ms.reduce((a, b) => a + b, 0)) / ms.length) / 10,
        );
      }
    }
  }
});
test("negative pairs and held cases remain in the published denominator", () => {
  for (const group of [json("negative-results"), json("negative-repeat")]) {
    assert.equal(group.length, 120);
    assert.equal(new Set(group.map((x) => x.i + " " + x.gap)).size, 120);
  }
  for (const row of json("repeat-results").data) {
    if (row.selected === "hold") assert.deepEqual(row.raw, row.repaired);
  }
});
