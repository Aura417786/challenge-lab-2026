import test from "node:test";
import assert from "node:assert/strict";
import { digest, practice, fingerprint } from "../src/desk.mjs";
import { createCase, restoreCase } from "../src/casefile.mjs";
test("a private practice copy restores the exact revision, excluding any reply", async () => {
  const sample = {
    ...practice[1],
    number: 1,
    nonce: crypto.randomUUID(),
    reply: { note: "Never transmit this" },
  };
  sample.ref = await fingerprint(
    sample.facts,
    await digest(JSON.stringify(sample.segments)),
    sample.nonce,
  );
  const snapshot = await createCase(sample);
  assert.equal(snapshot.content.includes("Never transmit this"), false);
  const resumed = await restoreCase(snapshot);
  assert.deepEqual(resumed.facts, sample.facts);
  assert.equal(resumed.nonce, sample.nonce);
  await assert.rejects(
    restoreCase({ ...snapshot, content: snapshot.content + "x" }),
  );
  await assert.rejects(
    restoreCase(await createCase({ ...sample, ref: "0".repeat(64) })),
  );
});
test("restored video cannot acquire API provenance", async () => {
  const sample = {
    facts: practice[0].facts,
    mode: "api",
    segments: [],
    file: new Blob([Buffer.from("0000ftyp0123456789")]),
    nonce: crypto.randomUUID(),
  };
  sample.ref = await fingerprint(
    sample.facts,
    await digest(await sample.file.arrayBuffer()),
    sample.nonce,
  );
  const data = await createCase(sample);
  const res = await restoreCase(data);
  assert.equal(res.mode, "restored");
  assert.equal(await res.file.text(), "0000ftyp0123456789");
});
