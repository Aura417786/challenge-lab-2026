import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const filenames = [
  "src/scan.mjs",
  "src/align.mjs",
  "src/measure.mjs",
  "src/mass.mjs",
  "src/model.json",
  "src/judge.mjs",
  "src/compare.mjs",
  "lab/plates.mjs",
  "lab/model.py",
  "lab/paired.mjs",
  "lab/rescore.mjs",
  "lab/locked.mjs",
  "lab/field.mjs",
  "lab/field.py",
  "lab/eval.mjs",
];
const file = "evidence/freeze.json";
function hash(name) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(name, "utf8").replaceAll("\r\n", "\n"))
    .digest("hex");
}
export function checkFreeze() {
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const name of filenames)
    if (manifest.sha256[name] !== hash(name))
      throw Error("Evaluation source changed in " + name);
  return manifest.at;
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--freeze")) {
    const sha256 = Object.fromEntries(filenames.map((k) => [k, hash(k)]));
    fs.writeFileSync(
      file,
      JSON.stringify({ at: new Date(), lineEndings: "LF", sha256 }, null, 2) +
        "\n",
      { flag: "wx" },
    );
  }
  console.log("Source freeze verified", checkFreeze());
}
