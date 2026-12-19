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
const demo = JSON.parse(await readFile("demo.json", "utf8"));
const { auditCapture } = await import("./src/live-audit.mjs");
if (
  demo.setup.pair !== "tour" ||
  demo.setup.transport !== "local only" ||
  demo.rows.some((t) =>
    t.spans.some((s) => s.kind === "chat" && s.name !== "qwen35"),
  )
)
  throw Error("Use the verified separate local demonstration");
console.log("Separate tour", auditCapture(demo));
await build({
  entryPoints: ["src/watch.mjs"],
  outfile: "dist/watch.js",
  bundle: true,
  minify: true,
  format: "esm",
  loader: { ".woff2": "file" },
});
await copyFile("demo.json", "dist/demo.json");
await copyFile("watch.html", "dist/watch.html");
await copyFile("replay.json", "dist/replay.json");
const study = JSON.parse(await readFile("isolation.json", "utf8"));
const { auditTrials } = await import("./src/recovery.mjs");
if (
  study.preview ||
  study.runtime !== "llama.cpp" ||
  study.transport !== "local only" ||
  study.trials.some((t) =>
    t.spans.some((s) => s.kind === "chat" && s.name !== "qwen35"),
  )
)
  throw Error("Expected a local SDK capture for the public example");
console.log(auditTrials(study));
await copyFile("isolation.json", "dist/isolation.json");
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
  "isolation.py",
  "isolation.json",
  "test_isolation.py",
  "watch.html",
  "demo.json",
  "live.py",
  "test_live.py",
  "show.py",
  "test_show.py",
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
await writeFile(
  "dist/source.zip",
  zipSync(source, { level: 8, mtime: new Date(2000, 0, 1) }),
);
