/** Shared with the blind card. No references to notices, model or expected facts. */
import { validateReply } from "./schema.mjs";
export const reasons = Object.freeze({
  unclear: "Unclear",
  pacing: "Pacing",
  framing: "View blocked",
  meaning: "Meaning",
  discuss: "Discuss",
});
const limit = 16777216;
const fail = (
  message = "Check the feedback marks and the copy you opened.",
) => {
  throw Error(message);
};
const whole = (value, min, max) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
const keys = (object, names) =>
  object !== null &&
  typeof object === "object" &&
  !Array.isArray(object) &&
  Object.keys(object).length === names.length &&
  names.every((name) => Object.hasOwn(object, name));
export function fmt(ms) {
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}
/** Include some lead-in and preserve the whole window at both boundaries. */
export function findWindow(now, length) {
  if (!whole(length, 1, 180040) || !whole(now, 0, length)) fail();
  const width = Math.min(3200, length);
  const from = Math.max(0, Math.min(now - 2000, length - width));
  return { from, to: from + width };
}
function markInCopy(point, context) {
  const { kind, length } = context;
  if (
    !point ||
    typeof point.reason !== "string" ||
    !Object.hasOwn(reasons, point.reason)
  )
    fail();
  if (
    kind === "text" &&
    whole(length, 1, 150) &&
    keys(point, ["cue", "reason"]) &&
    whole(point.cue, 0, length - 1)
  )
    return { cue: point.cue, reason: point.reason };
  if (
    kind === "video" &&
    whole(length, 1, 180040) &&
    keys(point, ["from", "to", "reason"]) &&
    whole(point.from, 0, length - 1) &&
    whole(point.to, point.from + 1, length)
  )
    return { from: point.from, to: point.to, reason: point.reason };
  fail();
}
function signature(meta) {
  if (
    !keys(meta, ["bytes", "sha256"]) ||
    !whole(meta.bytes, 16, limit) ||
    typeof meta.sha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(meta.sha256)
  )
    fail("Check the reference for the separate video.");
  return { bytes: meta.bytes, sha256: meta.sha256 };
}
export async function bindMedia(file) {
  if (!whole(file?.size, 16, limit)) fail("Choose a short MP4 up to 16 MiB.");
  const data = await file.arrayBuffer();
  if (
    data.byteLength !== file.size ||
    String.fromCharCode(...new Uint8Array(data, 4, 4)) !== "ftyp"
  )
    fail("MP4 header required.");
  const hash = await crypto.subtle.digest("SHA-256", data);
  return {
    bytes: file.size,
    sha256: Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join(""),
  };
}
export async function checkMedia(file, desired) {
  const expected = signature(desired);
  const actual = await bindMedia(file);
  if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256)
    fail(
      "Different file. Ask for the original MP4 without compression or edits.",
    );
}
export function parseCard(raw, context) {
  const { ref } = context;
  if (raw?.schema === "showback/1") {
    if (Object.hasOwn(raw, "signed") || Object.hasOwn(raw, "marks")) fail();
    return {
      ...validateReply(raw, ref),
      schema: "showback/2",
      marks: [],
      signed: null,
    };
  }
  if (raw?.schema !== "showback/2") fail("Check the reply format.");
  const base = validateReply({ ...raw, schema: "showback/1" }, ref);
  if (
    !keys(raw, [
      "ref",
      "schema",
      "note",
      "decision",
      "answers",
      "marks",
      "signed",
    ]) ||
    !Array.isArray(raw.marks) ||
    raw.marks.length > 6
  )
    fail();
  const marks = raw.marks.map((x) => markInCopy(x, context));
  const ids = new Set(marks.map((m) => JSON.stringify(m)));
  if (ids.size !== marks.length) fail("This spot is already marked.");
  const signed = raw.signed === null ? null : signature(raw.signed);
  return { ...base, schema: "showback/2", marks, signed };
}
