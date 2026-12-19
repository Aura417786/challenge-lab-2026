// Generate known, synthetic loads. These measure processing limits only.
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { parse, serialize } from "../src/captions.mjs";
const locator = path.resolve("assets");
const read = (x) => fs.readFile(path.join(locator, x));
const demo = await read("second-tape.wav");
const header = demo.indexOf("data") + 8;
assert.equal(demo.readUInt16LE(22), 1);
assert.equal(demo.readUInt32LE(24), 16000);
assert.equal(demo.readUInt16LE(34), 16);
const pcm = demo.subarray(header);
const aligned = parse(String(await read("aligned.srt")));
const duration = pcm.length / 32;
function chunk(samples, ms) {
  const bytes = ms * 32;
  const file = Buffer.alloc(header + bytes);
  demo.copy(file, 0, 0, header);
  file.writeUInt32LE(file.length - 8, 4);
  file.writeUInt32LE(bytes, header - 4);
  for (let p = header; p < file.length; p += samples.length)
    samples.copy(file, p);
  return file;
}
const max = chunk(pcm, 600000);
const cues = Array.from({ length: 18 }, (_, i) =>
  aligned.map(({ start, end, text }) => ({
    text,
    start: start + i * duration,
    end: end + i * duration,
  })),
)
  .flat()
  .filter((c) => c.end <= 600000);
const dense = Array.from({ length: 600 }, (_, i) => ({
  start: 1000 * i + 100,
  end: 1000 * i + 920,
  text: "I still have the key.",
}));
const short = Buffer.alloc(32000);
pcm.copy(short, 3200, Math.round(25471 * 32), Math.round(26291 * 32));
const six = chunk(short, 600000);
const pair = (name, media, sub) => [
  { name: name + ".wav", mimeType: "audio/wav", buffer: media },
  {
    name: name + ".srt",
    mimeType: "text/plain",
    buffer: Buffer.from(serialize(sub)),
  },
];
const boundary = [...pair("Ten", max, cues), ...pair("Dense", six, dense)];
const twelve = Array.from({ length: 12 }, (_, i) =>
  pair("Mix" + i, demo, aligned),
).flat();

const home = path.resolve(".scratch", "batch");
for (const [group, files] of [
  ["limits", boundary],
  ["twelve", twelve],
]) {
  const dir = path.join(home, group);
  await fs.mkdir(dir, { recursive: true });
  for (const f of files)
    await fs.writeFile(path.join(dir, f.name), f.buffer, { flag: "wx" });
  console.log(group, files.length, "files");
}
