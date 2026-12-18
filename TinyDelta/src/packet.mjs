import { affinity } from "./scan.mjs";
const row = (...ids) => ({
  ids: ids.sort((a, b) => a - b),
  choice: null,
  result: null,
});
function ordered(rows) {
  return rows.sort((a, b) => a.ids[0] - b.ids[0]);
}
export function pairing(pages, how = "similar") {
  if (!pages.length) throw Error("Empty packet");
  const free = new Set(pages.map((_, i) => i)),
    rows = [];
  if (how === "similar") {
    const edges = [];
    for (let i = 0; i < pages.length; i++)
      for (let j = i + 1; j < pages.length; j++) {
        const a = pages[i],
          b = pages[j];
        const bonus = 0.01 / (j - i);
        const score = affinity(a, b) + bonus;
        if (score > 0.48) edges.push({ i, j, score });
      }
    for (const { i, j } of edges.sort((a, b) => b.score - a.score)) {
      if (free.has(i) && free.has(j)) {
        rows.push(row(i, j));
        free.delete(i);
        free.delete(j);
      }
    }
  }
  const rest = Array.from(free);
  for (let i = 0; i < rest.length; i += 2)
    rows.push(row(...rest.slice(i, i + 2)));
  return ordered(rows);
}
export function rewire(rows, a, b) {
  const first = rows.find((r) => r.ids.includes(a)),
    second = rows.find((r) => r.ids.includes(b));
  if (!first || !second || a === b) throw Error("Choose two different pages");
  if (first === second) return rows;
  const rest = [...first.ids, ...second.ids].filter((i) => i !== a && i !== b);
  const result = rows.filter((r) => r !== first && r !== second);
  result.push(row(a, b));
  if (rest.length) result.push(row(...rest));
  return ordered(result);
}
export function changeChoice(rows, i, value, history) {
  const r = rows[i];
  if (!r || r.ids.length !== 2 || !["A", "B", "both", null].includes(value))
    throw Error("Invalid review");
  if (r.choice === value) return;
  history.push({ i, choice: r.choice });
  if (history.length > 250) history.shift();
  r.choice = value;
}
export function undo(rows, history) {
  const prior = history.pop();
  if (!prior) return -1;
  rows[prior.i].choice = prior.choice;
  return prior.i;
}
export function packet(rows, length) {
  const seen = new Set(),
    keep = [];
  for (const r of rows) {
    if (
      r.ids.length < 1 ||
      r.ids.length > 2 ||
      ![null, undefined, "A", "B", "both"].includes(r.choice)
    )
      throw Error("Incomplete packet");
    for (const [j, id] of r.ids.entries()) {
      if (seen.has(id) || !Number.isInteger(id) || id < 0 || id >= length)
        throw Error("Bad page sequence");
      seen.add(id);
      if (
        r.ids.length < 2 ||
        !r.choice ||
        r.choice === "both" ||
        r.choice === "AB"[j]
      )
        keep.push(id);
    }
  }
  if (seen.size !== length) throw Error("Missing source page");
  return keep.sort((a, b) => a - b);
}
const clean = (t) =>
  String(t || "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
export function metadata(a, b) {
  const A = clean(a.text),
    B = clean(b.text);
  return {
    ratioGap: Math.abs(Math.log((a.width * b.height) / b.width / a.height)),
    shortEdge: Math.min(a.width, b.width, a.height, b.height),
    textConflict: Boolean(A && B && A !== B),
    textUnavailable: Boolean(
      a.textFailure || b.textFailure || Boolean(A) !== Boolean(B),
    ),
  };
}
