import { build } from "esbuild";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  readdir,
} from "node:fs/promises";
await mkdir("dist", { recursive: true });
const review = await build({
  entryPoints: ["src/packet.mjs"],
  bundle: true,
  write: false,
  format: "iife",
  minify: true,
  charset: "utf8",
});
const code = review.outputFiles[0].text.trim();
if (
  /B12|B21|Print fair|Bike workshop|Meet in room|Film club|Open studio|slg\.3|iris\.5/.test(
    code,
  )
)
  throw Error("Organizer information entered the blind bundle");
const hash = createHash("sha256").update(code).digest("base64");
const template = (await readFile("reader.html", "utf8"))
  .replace("__CODE__", () => code)
  .replace("__DIGEST__", hash);
await build({
  entryPoints: ["src/main.mjs"],
  outfile: "dist/desk.js",
  bundle: true,
  format: "esm",
  minify: true,
  define: { READER_TEMPLATE: JSON.stringify(template) },
  loader: { ".woff2": "file" },
});
const targets = ["index.html", "THIRD_PARTY.txt"];
for (const f of targets) await copyFile(f, "dist/" + f);
const release = {};
for (const file of [
  ...targets,
  "LICENSE",
  ".gitignore",
  "README.md",
  "reader.html",
  "serve.mjs",
  "package.json",
  "package-lock.json",
  "build.mjs",
  "EVIDENCE.md",
])
  release[file] = await readFile(file);
for (const dir of ["src", "test", "server", "lab"])
  for (const n of (await readdir(dir)).sort()) {
    if (!/^[\w.-]+\.(mjs|css|json|csv)$/.test(n)) continue;
    release[dir + "/" + n] = await readFile(dir + "/" + n);
  }
await writeFile("dist/source.zip", zipSync(release, { level: 8 }));
