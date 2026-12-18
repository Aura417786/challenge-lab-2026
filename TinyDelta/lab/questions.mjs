import fs from "node:fs";
import crypto from "node:crypto";
import { before } from "../src/intent.mjs";
import { check, count } from "../src/challenges.mjs";
const save = process.argv[2] || "before";
if (!["before", "after"].includes(save)) throw Error("use before or after");
const route =
  save === "before" ? before : (await import("../src/route.mjs")).route;
const rows = check(route);
const stats = {};
for (const group of new Set(rows.map((r) => r.group))) {
  const set = rows.filter((r) => r.group === group);
  stats[group] = count(set);
  console.log(group, ...stats[group]);
  for (const r of set) if (!r.pass) console.log(r.goal, r.got, r.q);
}
const names = [
  "src/intent.mjs",
  "src/challenges.mjs",
  ...(save === "after" ? ["src/route.mjs"] : []),
];
const hashes = Object.fromEntries(
  names.map((n) => [
    n,
    crypto.createHash("sha256").update(fs.readFileSync(n)).digest("hex"),
  ]),
);
fs.mkdirSync("evidence", { recursive: true });
const target = "evidence/tricks-" + save + ".json";
if (!fs.existsSync(target) || process.argv.includes("--save"))
  fs.writeFileSync(
    target,
    JSON.stringify({ testedAt: new Date(), hashes, stats, rows }, null, 2) +
      "\n",
  );
