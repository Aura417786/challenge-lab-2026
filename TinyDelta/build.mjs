import { build, transform } from "esbuild";
import {
  readFile,
  readdir,
  writeFile,
  mkdir,
  copyFile,
} from "node:fs/promises";
import { zipSync } from "fflate";
await mkdir("dist", { recursive: true });
const vision = await build({
  entryPoints: ["src/worker.mjs"],
  write: false,
  bundle: true,
  format: "iife",
  minify: true,
});
const pdf = (
  await transform(
    await readFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "utf8"),
    {
      format: "iife",
      define: { "import.meta.url": "globalThis.location.href" },
      minify: true,
      legalComments: "inline",
    },
  )
).code;
await build({
  entryPoints: ["src/main.mjs"],
  outfile: "dist/delta.js",
  bundle: true,
  format: "esm",
  minify: true,
  loader: { ".woff2": "file" },
  define: {
    __PDF_WORKER__: JSON.stringify(pdf),
    __VISION__: JSON.stringify(vision.outputFiles[0].text),
  },
});
for (const n of ["index.html", "THIRD_PARTY.txt"])
  await copyFile(n, "dist/" + n);
if (!process.argv.includes("--preview")) {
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
  ];
  for (const dir of ["src", "test", "evidence", "record", "lab"])
    for (const name of await readdir(dir))
      if (/^[\w.-]+\.(?:mjs|css|json|jsonl\.gz|py|md|txt)$/.test(name))
        files.push(dir + "/" + name);
  const source = {};
  for (const name of files.sort()) source[name] = await readFile(name);
  await writeFile(
    "dist/source.zip",
    zipSync(source, { level: 8, mtime: new Date(2000, 0, 1) }),
  );
}
