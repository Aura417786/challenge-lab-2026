import { build } from "esbuild";
import {
  mkdir,
  copyFile,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { zipSync } from "fflate";
await mkdir("dist", { recursive: true });
const worker = await build({
  entryPoints: ["src/worker.mjs"],
  write: false,
  bundle: true,
  minify: true,
  target: "es2022",
  format: "iife",
});
await build({
  entryPoints: ["src/main.mjs"],
  outfile: "dist/slip.js",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  define: { WORKER_TEXT: JSON.stringify(worker.outputFiles[0].text) },
  loader: { ".wav": "binary", ".srt": "text", ".woff2": "file" },
});
const pub = ["index.html", "THIRD_PARTY.txt"];
for (const f of pub) await copyFile(f, "dist/" + f);
const source = {},
  sample = {};
const top = [
  ...pub,
  "LICENSE",
  ".gitignore",
  "README.md",
  "build.mjs",
  "serve.mjs",
  "package.json",
  "package-lock.json",
];
for (const f of top) source[f] = await readFile(f);
for (const dir of ["assets", "lab", "src", "test"])
  for (const name of (await readdir(dir)).sort()) {
    if (!/^[a-z0-9._-]+\.(mjs|css|wav|py|srt|json|txt)$/i.test(name)) continue;
    const f = dir + "/" + name;
    const bytes = await readFile(f);
    if (dir === "assets") sample[name] = bytes;
    source[f] = bytes;
  }
await writeFile("dist/source.zip", zipSync(source, { level: 8 }));
await writeFile("dist/sample.zip", zipSync(sample, { level: 8 }));
