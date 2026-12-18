// Scenario analysis only. Equal scenario weights do not estimate real-world demand.
import { brief, home, vehicles, eras } from "../src/stock.mjs";
import { solve } from "../src/planner.mjs";
import { loft } from "../src/loft.mjs";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const score = (plan) => (plan.ok ? plan.best.match : -1);
const result = {
  dates: ["2027-02-04", "2027-02-09", "2027-02-12", "2027-02-14"],
  days: 3,
  caps: [35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85],
  comparison: [],
};
for (const extra of [0, 2, 5, 10, 20, 30]) {
  const r = {
    extra,
    briefs: 0,
    houseFit: 0,
    loftFit: 0,
    oneFit: 0,
    eitherFit: 0,
    houseEra: 0,
    loftEra: 0,
    oneEra: 0,
    eitherEra: 0,
    upgraded: 0,
    split: 0,
  };
  for (const from of result.dates)
    for (const van of Object.keys(vehicles))
      for (const scene of Object.keys(eras))
        for (const cap of result.caps) {
          const q = {
            ...brief,
            extra,
            van,
            scene,
            cap,
            from,
            to: new Date(Date.parse(from) + 2 * 86400000)
              .toISOString()
              .slice(0, 10),
          };
          const ours = solve(home, q),
            theirs = solve(loft, q),
            combined = solve([...home, ...loft], q);
          const one = Math.max(score(ours), score(theirs));
          assert.ok(score(combined) >= one);
          r.briefs++;
          r.houseFit += Number(ours.ok);
          r.loftFit += Number(theirs.ok);
          r.oneFit += Number(one >= 0);
          r.eitherFit += Number(combined.ok);
          r.houseEra += Number(score(ours) === 4);
          r.loftEra += Number(score(theirs) === 4);
          r.oneEra += Number(one === 4);
          r.eitherEra += Number(score(combined) === 4);
          r.upgraded += Number(one >= 0 && score(combined) > one);
          r.split += Number(combined.ok && combined.best.stops === 2);
        }
  result.comparison.push(r);
}
console.table(result.comparison);
if (process.argv.includes("--check"))
  assert.deepEqual(
    result,
    JSON.parse(await readFile("lab/field.json", "utf8")),
  );
else await writeFile("lab/field.json", JSON.stringify(result, null, 2) + "\n");
