// Compile the single optional SIMD dot product. Node and wabt are build-time only.
import wabt from "wabt";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const w = await wabt();
const src = process.argv[2] || "dot.wat";
const dest = process.argv[3] || "dot.mjs";
const m = w.parseWat("dot.wat", await readFile(src, "utf-8"), { simd: true });
m.resolveNames();
m.validate({ simd: true });
const { buffer } = m.toBinary({ write_debug_names: false, log: false });
const wasm = Buffer.from(buffer);
const code =
  '// Generated from dot.wat. No external imports.\nexport const vector = "' +
  wasm.toString("base64") +
  '";\n';
if (process.argv.includes("--check")) {
  if ((await readFile(resolve(dest), "utf8")) !== code) throw Error("dot product changed");
} else await writeFile(resolve(dest), code);
console.log("verified", wasm.length, "bytes");
m.destroy();
