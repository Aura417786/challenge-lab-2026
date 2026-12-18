import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { practice } from "../src/desk.mjs";
import { review } from "../src/context.mjs";
import { inspect as initial } from "./first.mjs";
import { evaluate } from "./contrasts.mjs";
const get = async (f) => JSON.parse(await readFile(f, "utf8"));
const initialLab = await get("lab/first.json");
const current = await get("lab/result.json");
const second = await get("lab/probes.json");
assert.deepEqual(current.rows, evaluate().rows);
assert.equal(current.cases, initialLab.cases);
assert.equal(current.code, second.src);
assert.equal(
  initialLab.code,
  createHash("sha256")
    .update((await readFile("lab/first.mjs", "utf8")).replaceAll("\r\n", "\n"))
    .digest("hex"),
);
for (const r of initialLab.rows) {
  const v = initial(practice[0].facts, [
    { text: r.text, start: 0, end: 1 },
  ]).find((v) => v.key === r.key);
  assert.equal(v.state, r.state);
}
const run = (dataset) => {
  const confusion = { changed: 0, misses: 0, same: 0, unnecessary: 0 };
  for (const r of dataset) {
    const v = review(practice[0].facts, [
      { text: r.text, start: 0, end: 1 },
    ]).find((v) => v.key === r.key);
    if (r.shouldFlag) {
      confusion.changed++;
      if (v.state === "echo") {
        confusion.misses++;
        console.log("miss", r.key, r.text);
      }
    } else {
      confusion.same++;
      if (v.state !== "echo") {
        confusion.unnecessary++;
        console.log("extra", r.key, r.text);
      }
    }
    assert.ok(r.state === "echo" || v.state !== "echo");
  }
  return confusion;
};
console.log(
  "before",
  initialLab.summary,
  "development",
  current.summary,
  "later",
  second.summary,
);
console.log("development replay", run(current.rows));
console.log("later replay", run(second.rows));
