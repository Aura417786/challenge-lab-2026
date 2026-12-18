import test from "node:test";
import assert from "node:assert/strict";
import { inspectTracks, trackSummary } from "../src/tracks.mjs";
const word = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const atom = (tag, ...data) => {
  const raw = Buffer.concat(data);
  return Buffer.concat([word(raw.length + 8), Buffer.from(tag), raw]);
};
const track = (type) =>
  atom("trak", atom("mdia", atom("hdlr", Buffer.alloc(8), Buffer.from(type))));
const movie = (...tracks) =>
  Buffer.concat([
    atom("ftyp", Buffer.from("isom")),
    atom("moov", ...tracks),
    atom("mdat", Buffer.from("sounclcp")),
  ]);
test("reads only the movie structure and never infers tracks from media bytes", () => {
  const r = inspectTracks(movie(track("vide"), atom("udta")));
  assert.deepEqual(r, {
    video: 1,
    audio: 0,
    text: 0,
    other: 0,
    metadata: true,
    complete: true,
    review: false,
  });
  assert.match(trackSummary(r), /metadata/);
});
test("voice, captions, multiple angles and other tracks ask for review", () => {
  const r = inspectTracks(
    movie(
      track("vide"),
      track("soun"),
      track("text"),
      track("subt"),
      track("sbtl"),
      track("clcp"),
      track("meta"),
    ),
  );
  assert.deepEqual([r.video, r.audio, r.text, r.other], [1, 1, 4, 1]);
  assert.equal(r.review, true);
  assert.equal(inspectTracks(movie(track("vide"), track("vide"))).review, true);
  assert.equal(inspectTracks(movie(track("vide"), track("auxv"))).review, true);
  assert.match(trackSummary(r), /1 audio/);
});
test("a missing track, box bombs and impossible extents give a visible caution", () => {
  const normal = movie(track("vide"));
  for (const bytes of [
    Buffer.alloc(0),
    normal.subarray(0, -1),
    Buffer.concat([normal, word(1), Buffer.from("test"), Buffer.alloc(8, 255)]),
    movie(),
    movie(atom("trak")),
    movie(track("vide"), atom("trak")),
    Buffer.concat([
      normal,
      ...Array.from({ length: 2001 }, () => atom("free")),
    ]),
  ]) {
    const r = inspectTracks(bytes);
    assert.ok(!r.complete && r.review);
    assert.match(trackSummary(r), /cannot determine/);
  }
});
test("honours extended boxes, final size zero, and array views", () => {
  const raw = movie(track("vide"));
  const extended = Buffer.concat([
    word(1),
    Buffer.from("free"),
    word(0),
    word(16),
  ]);
  const assembled = Buffer.concat([
    Buffer.alloc(2),
    extended,
    raw,
    word(0),
    Buffer.from("free"),
    Buffer.alloc(7),
  ]).subarray(2);
  assert.equal(inspectTracks(assembled).review, false);
});
