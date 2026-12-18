import { before } from "../src/intent.mjs";
import { fixtures } from "../src/challenges.mjs";
import { route } from "../src/route.mjs";
import { writeFileSync } from "node:fs";
const group = (g) => fixtures.filter((t) => t.group === g);
const set = group("Tricks").flatMap((a) =>
  group("Controls").flatMap((b) =>
    [
      [a, b],
      [b, a],
    ].map(([x, y]) => ({ goal: a.goal, q: x.q + " Also, " + y.q })),
  ),
);
const stats = [];
const errors = new Map();
for (const func of [before, route]) {
  const mistakes = set.filter((t) => func(t.q) !== t.goal);
  const tags = {};
  for (const t of mistakes) {
    const tag = t.goal + " / " + func(t.q);
    tags[tag] = 1 + (tags[tag] || 0);
    if (func === route && !errors.has(tag)) errors.set(tag, t.q);
  }
  const score = {
    name: func.name,
    n: set.length,
    matched: set.length - mistakes.length,
    confusions: tags,
  };
  stats.push(score);
  console.log(func.name, set.length - mistakes.length, "/", set.length);
}
console.log([...errors].slice(0, 10));
if (process.argv.includes("--save"))
  writeFileSync(
    "evidence/compounds.json",
    JSON.stringify(
      { testedAt: new Date(), stats, examples: [...errors] },
      null,
      2,
    ),
  );
