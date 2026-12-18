import { build } from "esbuild";
import {
  readFile,
  readdir,
  writeFile,
  mkdir,
  copyFile,
} from "node:fs/promises";
import { zipSync } from "fflate";
await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["src/main.mjs"],
  outfile: "dist/press.js",
  bundle: true,
  format: "esm",
  minify: true,
  loader: { ".csv": "text", ".woff2": "file" },
});
await copyFile("replay.json", "dist/replay.json");
await copyFile("index.html", "dist/index.html");
await copyFile("THIRD_PARTY.txt", "dist/THIRD_PARTY.txt");
const files = [
  "README.md",
  "LICENSE",
  "THIRD_PARTY.txt",
  ".gitignore",
  "index.html",
  "build.mjs",
  "serve.mjs",
  "package.json",
  "package-lock.json",
  "requirements.txt",
  "press.py",
  "ledger.py",
  "experiment.py",
  "test_ledger.py",
  "test_press.py",
  "test_wire.py",
  "replay.json",
];
for (const dir of ["src", "test"])
  for (const name of await readdir(dir))
    if (/^[\w.-]+\.(csv|mjs|css)$/.test(name)) files.push(dir + "/" + name);
const source = {};
for (const name of files.sort()) source[name] = await readFile(name);
await writeFile("dist/source.zip", zipSync(source, { level: 8 }));
