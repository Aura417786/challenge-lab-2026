import { test } from "node:test";
import { ok, throws, equal } from "node:assert/strict";
import { Product, listen } from "./reader.mjs";

test("native SIMD and scalar products agree with the reference", () => {
  for (const route of ["js", "simd"]) {
    const p = new Product(4096, route);
    equal(p.mode, route);
    const m = 7,
      n = 32;
    const w = p.space(m * n),
      b = p.space(m);
    for (let k = 0; k < m * n; k++) w[k] = Math.cos(k * 0.453);
    for (let j = 0; j < m; j++) b[j] = j * 0.6;
    const u = Float32Array.from({ length: n }, (_, i) => Math.sin(i / 10));
    const z = new Float32Array(m);
    p.run(w, b, u, z);
    for (let j = 0; j < m; j++) {
      let s = b[j];
      for (let i = 0; i < n; i++) s += w[j * n + i] * u[i];
      ok(Math.abs(z[j] - s) < 0.00002);
    }
    throws(() => p.run(w, b, u.slice(1), z));
    throws(() => p.space(4097));
  }
});
test("reject malformed weights before inference", () => {
  for (const input of [[], null, new Uint8Array(400), new Uint8Array([22, 33, 44])])
    throws(() => listen(input));
  const a = new Uint8Array(40);
  a.set(new TextEncoder().encode("SCLETT01"));
  new Uint16Array(a.buffer, 8, 4).set([160, 3, 128, 29]);
  throws(() => listen(a));
});
