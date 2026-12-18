import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { extract, scoreFrames } from "../src/features.mjs";
import { parse, serialize } from "../src/captions.mjs";
import { analyze, apply } from "../src/engine.mjs";
import model from "../src/model.json" with { type: "json" };
import ref from "../lab/demo-reference.json" with { type: "json" };

const bytes = readFileSync(
  new URL("../assets/second-tape.wav", import.meta.url),
);
const audio = Float32Array.from(
  new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2),
  (v) => v / 32768,
);
const prob = scoreFrames(extract(audio), model);
test("mismatched example with unrelated timing is held", () => {
  const cues = parse(readFileSync("assets/wrong.srt", "utf8"));
  const fit = analyze({ cues, prob, duration: audio.length / 16 });
  assert.equal(fit.kind, "hold");
});
for (const name of ["cut", "late", "drift", "aligned"]) {
  test("shipped audio · " + name, () => {
    const cues = parse(
      readFileSync(
        new URL("../assets/" + name + ".srt", import.meta.url),
        "utf8",
      ),
    );
    const fit = analyze({ cues, prob, duration: audio.length / 16 });
    assert.equal(fit.kind, name === "late" ? "offset" : name);
    const out = apply(cues, fit, audio.length / 16);
    assert.equal(out.length, ref.length);
    if (name === "cut") assert.equal(fit.split, 6);
    for (const [i, c] of out.entries()) {
      assert.equal(ref[i].text, c.text);
      assert.ok(Math.abs(ref[i].start - c.start) < 125);
      assert.ok(Math.abs(ref[i].end - c.end) < 125);
    }
    const changed = structuredClone(cues);
    changed[0].text = "Another reel";
    assert.throws(() => apply(changed, fit, audio.length / 16));
    assert.deepEqual(parse(serialize(out, "vtt")), out);
  });
}
