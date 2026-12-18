/** The comparison highlights English observations. It never judges ASL quality. */
export const days =
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
export const fields = [
  { key: "day", label: "Day" },
  { key: "time", label: "Start" },
  { key: "room", label: "Room" },
  { key: "price", label: "Admission" },
  { key: "booking", label: "Sign-up" },
];
const fail = (
  message = "The invitation and reply do not match. Check the revision.",
) => {
  throw new Error(message);
};
const isTitle = (t) =>
  typeof t === "string" &&
  /^[\p{L}][\p{L}\p{M}'’ -]{1,49}$/u.test(t) &&
  t.trim() === t;
export function valueOk(k, v) {
  if (typeof v !== "string") return false;
  switch (k) {
    case "title":
      return isTitle(v);
    case "day":
      return days.includes(v);
    case "time":
      return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
    case "room":
      return /^[A-Z]?\d{1,3}$/.test(v);
    case "price":
      return /^(?:0|[1-9]\d?)$/.test(v);
    case "booking":
      return ["open", "required"].includes(v);
  }
  return false;
}
export function check(f) {
  const result = {};
  for (const k of ["title", ...fields.map((x) => x.key)]) {
    if (!valueOk(k, f?.[k])) fail("Check the " + k + " field.");
    result[k] = f[k];
  }
  return result;
}
export function validateReply(raw, ref) {
  if (
    !/^[a-f0-9]{64}$/.test(ref) ||
    raw?.schema !== "showback/1" ||
    raw.ref !== ref
  )
    fail();
  const { note, decision } = raw;
  if (
    !["read", "revise"].includes(decision) ||
    typeof note !== "string" ||
    note.length > 480 ||
    /[\p{Cf}\u0000-\u0008]/u.test(note)
  )
    fail("Check the response note or decision.");
  const answers = {};
  for (const { key } of fields) {
    const value = raw.answers?.[key];
    if (value !== "" && !valueOk(key, value))
      fail("Check the answer for " + key + ".");
    answers[key] = value;
  }
  return { schema: "showback/1", ref, answers, note, decision };
}
