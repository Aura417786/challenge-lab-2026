import { build } from "esbuild";
import { zipSync } from "fflate";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { publication } from "./src/publication.mjs";
const peer = process.argv[2] || "http://127.0.0.1:4330";
const self = process.argv[3] || "http://127.0.0.1:4329";
function origin(s) {
  const u = new URL(s);
  if (s !== u.origin || !/^https:|^http:\/\/127\.0\.0\.1:/.test(s))
    throw Error("Specify origin only");
  return s;
}
const partner = origin(peer);
origin(self);
if (self === peer) throw Error("Use two origins.");
const dir = "dist";
await mkdir(dir, { recursive: true });
const text = async (f) => await readFile(f, "utf8");
const files = {};
for (const name of [
  ".gitignore",
  "README.md",
  "EVIDENCE.md",
  "LICENSE",
  "THIRD_PARTY.txt",
  "package.json",
  "package-lock.json",
  "index.html",
  "loft.html",
  "site-actions.js",
  "build.mjs",
  "serve.mjs",
])
  files[name] = await readFile(name);
for (const d of ["src", "test", "server", "lab"]) {
  for (const file of (await readdir(d)).sort())
    if (/^[a-z0-9._-]+\.(css|json|js|mjs|md|py)$/i.test(file))
      files[d + "/" + file] = await readFile(d + "/" + file);
}
const source = zipSync(files, { level: 8, mtime: new Date(2000,0,1,0,0,0) });
await writeFile(dir + "/source.zip", source);
for (const loft of [true, false]) {
  const name = loft ? "loft" : "worker";
  const assetTable = {
    "index.html": { text: await text(loft ? "loft.html" : "index.html") },
    "source.zip": { encoded: Buffer.from(source).toString("base64") },
    "THIRD_PARTY.txt": { text: await text("THIRD_PARTY.txt") },
  };
  if (!loft)
    for (const f of [
      "site-actions.js",
      "src/protocol.mjs",
      "src/publication.mjs",
    ])
      assetTable[f] = { text: await text(f) };
  const app = await build({
    entryPoints: [loft ? "src/lantern.mjs" : "src/app.mjs"],
    outfile: dir + "/app.js",
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    target: "es2022",
    loader: { ".woff2": "file" },
    legalComments: "none",
  });
  for (const f of app.outputFiles) {
    const k = relative(resolve(dir), f.path);
    if (!/^[\w.-]+$/.test(k)) throw Error("Nonportable asset path");
    assetTable[k] = k.endsWith("woff2")
      ? { encoded: Buffer.from(f.contents).toString("base64") }
      : { text: f.text };
  }
  // All assets are embedded into one worker, with no network access at module initialization.
  const stub =
    "import {createSite} from './server/site.mjs'; export default createSite({assets:" +
    JSON.stringify(assetTable) +
    ",partner:" +
    JSON.stringify(partner) +
    ",loft:" +
    JSON.stringify(loft) +
    "});";
  const out = await build({
    stdin: {
      contents: stub,
      resolveDir: process.cwd(),
      sourcefile: "entry.mjs",
    },
    write: false,
    bundle: true,
    format: "esm",
    platform: "browser",
    minify: true,
    legalComments: "none",
    target: "es2022",
  });
  await writeFile(dir + "/" + name + ".js", out.outputFiles[0].contents);
  const data = publication({ origin: loft ? peer : self, partner, loft });
  const inspect = dir + "/" + name + "-public";
  await mkdir(inspect + "/.well-known", { recursive: true });
  for (const [file, value] of Object.entries(data.files))
    await writeFile(inspect + "/" + file, JSON.stringify(value, null, 2));
  console.log(
    name,
    out.outputFiles[0].contents.length,
    "bytes,",
    Object.keys(data.files).length,
    "public artifacts",
  );
}
