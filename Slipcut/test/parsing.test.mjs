import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, serialize, validate, stamp } from "../src/captions.mjs";
const sample =
  "\ufeff1\r\n00:00:01,020 --> 00:00:02,300\r\nFirst line\r\n第二行\r\n\r\n2\r\n00:00:02,300 --> 00:00:04,005\r\n<time> literal\r\n";
test("SRT and WebVTT carry Unicode and exact milliseconds", () => {
  const input = parse(sample);
  assert.equal(input[0].text, "First line\n第二行");
  assert.equal(input[0].start, 1020);
  assert.equal(input[1].end, 4005);
  for (const fmt of ["srt", "vtt"])
    assert.deepEqual(parse(serialize(input, fmt)), input);
  assert.equal(stamp(3600102), "01:00:00.102");
  assert.equal(
    parse("WEBVTT\n\n00:10.500 --> 00:13.000\nCard")[0].start,
    10500,
  );
});
test("no silent stripping of VTT styling, metadata or invalid input", () => {
  for (const f of [
    "",
    "00:60.999 --> 00:65.000\nabc",
    "00:03.000 --> 00:02.000\nt",
    "00:01.000 --> 00:03.000 align:end\nt",
    "WEBVTT\n\nNOTE CUE\n\n00:00.000 --> 00:03.000\nt",
    sample.replace("02,300 -->", "01,300 -->"),
    sample.replace("First line", "\0"),
  ]) {
    assert.throws(() => parse(f));
  }
  assert.throws(() =>
    parse("1\n00:00:00,123 --> 00:00:01,456\n" + "x".repeat(2001)),
  );
  assert.throws(() => serialize(parse(sample), "html"));
});
test("output review checks ordering, timing and text correspondence", () => {
  const a = parse(sample);
  assert.equal(validate(a, 5000, a).ok, true);
  assert.equal(validate(a, 3100, a).ok, false);
  const b = structuredClone(a);
  b[1].text = "changed";
  assert.equal(validate(b, 5000, a).ok, false);
  b[1].text = a[1].text;
  b[0].start = -100;
  assert.equal(validate(b, 5000, a).ok, false);
});
