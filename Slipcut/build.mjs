import { build } from "esbuild";
import {
  mkdir,
  copyFile,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
const card = JSON.parse(await readFile("words/word-freeze.json", "utf8"));
for (const [name, expected] of Object.entries({
  ...card.source,
  "letters.slp": card.weights,
  "policy.json": card.policy,
  "reference.json": card.reference,
  "learn.json": card.training,
})) {
  if (!/^[\w.-]+$/.test(name)) throw Error("Bad model filename");
  const h = createHash("sha256")
    .update(await readFile("words/" + name))
    .digest("hex");
  if (h !== expected) throw Error("Word experiment changed: " + name);
}
await mkdir("dist", { recursive: true });
const worker = await build({
  entryPoints: ["src/worker.mjs"],
  write: false,
  bundle: true,
  minify: true,
  target: "es2022",
  format: "iife",
});
const words = await build({
  entryPoints: ["src/word-worker.mjs"],
  write: false,
  bundle: true,
  minify: true,
  target: "es2022",
  format: "iife",
  loader: { ".slp": "binary" },
});
await build({
  entryPoints: ["src/main.mjs"],
  outfile: "dist/slip.js",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  define: {
    WORD_WORKER: JSON.stringify(words.outputFiles[0].text),
    WORKER_TEXT: JSON.stringify(worker.outputFiles[0].text),
  },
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
  ".gitattributes",
  "README.md",
  "build.mjs",
  "serve.mjs",
  "package.json",
  "package-lock.json",
];
for (const f of top) source[f] = await readFile(f);
for (const dir of ["assets", "lab", "src", "test", "words"])
  for (const name of (await readdir(dir)).sort()) {
    if (
      !/^[a-z0-9._-]+\.(mjs|css|wav|py|srt|json|txt|slp|wat|md)$/i.test(name)
    )
      continue;
    const f = dir + "/" + name;
    const bytes = await readFile(f);
    if (dir === "assets") sample[name] = bytes;
    source[f] = bytes;
  }
await writeFile("dist/source.zip", zipSync(source, { level: 8 }));
await writeFile("dist/sample.zip", zipSync(sample, { level: 8 }));
