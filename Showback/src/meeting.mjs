import { reconcile } from "./desk.mjs";
import { fields } from "./schema.mjs";
const visualOnly = (reply) =>
  Boolean(reply?.signed || reply?.marks?.length) &&
  Object.values(reply.answers).every((answer) => answer === "");
export function decision(rows, reply) {
  const hasMarks = Boolean(reply?.marks?.length);
  const hasSigned = Boolean(reply?.signed);
  const visual = visualOnly(reply);
  const result = reconcile(rows, visual ? null : reply);
  const status =
    reply?.decision === "revise" || result.status === "revision"
      ? "revision"
      : hasMarks || hasSigned
        ? "followup"
        : result.status;
  return {
    ...result,
    status,
    wording: visual ? "visual" : reply ? "fields" : "none",
    hasMarks,
    hasSigned,
  };
}
export function appendReply(items, reply) {
  if (items.some((r) => r.ref !== reply.ref))
    throw Error("Choose a reply to this exact copy.");
  if (items.some((r) => JSON.stringify(r) === JSON.stringify(reply)))
    throw Error(
      "This exact response is already open. Identical copies cannot be counted separately.",
    );
  if (items.length >= 3)
    throw Error(
      "Three replies are open. Keep each original file before removing a reply.",
    );
  return [...items, reply];
}
export function compareReplies(items) {
  const text = items.filter((r) => !visualOnly(r));
  const disputed = [],
    unanswered = [];
  for (const { key } of fields) {
    const values = new Set(text.map((r) => r.answers[key]));
    if (values.delete("")) unanswered.push(key);
    if (values.size > 1) disputed.push(key);
  }
  return { disputed, unanswered, visual: items.length - text.length };
}
/** No identifying tokens, free text, times, actual values, scores or majority decision. */
export function aggregate(rows, items) {
  const answers = items.map((r) => decision(rows, r));
  const status =
    ["revision", "followup", "investigate", "compare"].find((s) =>
      answers.some((r) => r.status === s),
    ) ?? "waiting";
  return {
    status,
    count: items.length,
    ...compareReplies(items),
    marks: items.reduce((sum, r) => sum + r.marks.length, 0),
    separateFilms: items.filter((r) => r.signed).length,
    requests: items.filter((r) => r.decision === "revise").length,
  };
}
