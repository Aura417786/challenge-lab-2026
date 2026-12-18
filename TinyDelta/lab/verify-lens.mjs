import crypto from "node:crypto";
import fs from "node:fs";
const file = "evidence/spot-freeze.json";
const list = [
  "lab/spot.mjs",
  "src/spot.mjs",
  "lab/field2.py",
  "lab/spot-synthetic.mjs",
];
function digest(n) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(n, "utf8").replaceAll("\r\n", "\n"))
    .digest("hex");
}
if (process.argv.includes("--seal-spot"))
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        when: new Date(),
        sha256: Object.fromEntries(list.map((n) => [n, digest(n)])),
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
export function verifyLens() {
  const seal = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of list)
    if (seal.sha256[k] !== digest(k)) throw Error("Lens code changed");
  return seal.when;
}
