import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import study from "../lab/external-final.json" with { type: "json" };
import cal from "../lab/readers-final.json" with { type: "json" };
import repeat from "../lab/repeat-final.json" with { type: "json" };
import freeze from "../lab/external-freeze.json" with { type: "json" };
const speakers = (set) =>
  new Set(
    set.provenance.flatMap((x) => x.utterances).map((t) => t.split("-")[0]),
  );
test("production model and decision rules match the frozen protocol", () => {
  for (const [path, digest] of Object.entries(freeze.sha256)) {
    const text = readFileSync(
      new URL("../" + path, import.meta.url),
      "utf8",
    ).replaceAll("\r", "");
    assert.equal(createHash("sha256").update(text).digest("hex"), digest, path);
  }
});
test("the final benchmark holds out all speakers", () => {
  const prior = new Set([...speakers(cal), ...speakers(repeat)]);
  assert.equal(speakers(study).size, 33);
  assert.deepEqual(
    [...speakers(study)].filter((i) => prior.has(i)),
    [],
  );
  assert.equal(study.cases.length, 165);
  assert.equal(study.wrong.length, 99);
  for (const i of new Set(study.cases.map((c) => c.i))) {
    assert.equal(study.cases.filter((c) => c.i === i).length, 5);
  }
});
test("external aggregate includes holds, controls and mistakes", () => {
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  for (const group of [cal, repeat, study]) {
    const first = group.summary[0];
    assert.equal(group.cases.length, first.n);
    for (const key of ["raw", "shift", "single", "repaired"]) {
      const vals = group.cases.flatMap((x) => x[key]);
      assert.equal(Math.round(mean(vals) * 10) / 10, first[key]);
    }
    assert.equal(
      first.held,
      group.cases.filter((r) => r.decision === "hold").length,
    );
    assert.equal(
      first.regressed,
      group.cases.filter((r) => mean(r.repaired) > mean(r.raw)).length,
    );
    for (const row of group.cases)
      if (row.decision === "hold") assert.deepEqual(row.repaired, row.raw);
    assert.equal(
      group.mismatches.blocked,
      group.wrong.filter((r) => r.decision === "hold").length,
    );
  }
});
