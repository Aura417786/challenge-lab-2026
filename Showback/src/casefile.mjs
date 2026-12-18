import { check, practice, digest, fingerprint } from "./desk.mjs";
export const pack64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  if (bytes.toBase64) return bytes.toBase64();
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 12288)
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 12288))));
  return chunks.join("");
};
const from64 = (s) =>
  Uint8Array.fromBase64
    ? Uint8Array.fromBase64(s)
    : Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function createCase({
  ref,
  nonce,
  facts,
  segments,
  file,
  number,
}) {
  const file64 = file ? pack64(await file.arrayBuffer()) : null;
  const content = JSON.stringify({
    ref,
    nonce,
    facts,
    segments,
    number,
    file64,
  });
  return {
    schema: "showback-private/1",
    content,
    checksum: await digest(content),
  };
}
const invalid = () => {
  throw Error("Check the organizer copy. This file is invalid or incomplete.");
};
export async function restoreCase(raw) {
  if (
    raw?.schema !== "showback-private/1" ||
    typeof raw.content !== "string" ||
    raw.content.length > 24500000 ||
    (await digest(raw.content)) !== raw.checksum
  )
    invalid();
  const data = JSON.parse(raw.content);
  const { ref, nonce, file64, number } = data;
  const facts = check(data.facts);
  if (typeof nonce !== "string" || !/^[0-9a-f-]{36}$/.test(nonce)) invalid();
  let file, segments, mode, kind;
  if (file64 === null) {
    if (
      !Number.isInteger(number) ||
      !practice[number] ||
      JSON.stringify(facts) !== JSON.stringify(practice[number].facts)
    )
      invalid();
    mode = "practice";
    ({ kind, segments } = practice[number]);
  } else {
    if (
      typeof file64 !== "string" ||
      file64.length > 22369624 ||
      !/^[a-zA-Z0-9+/]+=*$/.test(file64)
    )
      invalid();
    const bytes = from64(file64);
    if (
      bytes.length > 16777216 ||
      bytes.length < 16 ||
      String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp"
    )
      invalid();
    file = new Blob([bytes], { type: "video/mp4" });
    mode = "restored";
    if (!Array.isArray(data.segments) || data.segments.length > 150) invalid();
    segments = data.segments.map(({ text, start, end }) => {
      if (
        typeof text !== "string" ||
        text.length > 2400 ||
        /[\p{Cf}]/u.test(text)
      )
        invalid();
      if (
        !(start === null && end === null) &&
        (!Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          end <= start ||
          end > 180)
      )
        invalid();
      return { text, start, end };
    });
  }
  const hash = await digest(
    file ? await file.arrayBuffer() : JSON.stringify(segments),
  );
  if ((await fingerprint(facts, hash, nonce)) !== ref) invalid();
  return { facts, segments, mode, kind, number, file, nonce };
}
