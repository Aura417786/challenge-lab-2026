// A tiny lexical router for questions in English. No remote language model.
// A match can only explain a choice, move a view, or open a read-only summary.
export const utterances = {
  identity: [
    "are you a real person",
    "is this a human",
    "who are you",
    "are you a bot",
    "are you AI",
    "tell me what you are",
  ],
  handoff: [
    "i am upset",
    "i am scared",
    "i feel terrible",
    "i need a friend",
    "be my therapist",
    "i am worried",
    "i feel overwhelmed",
    "i am crying",
    "help me calm down",
    "i am sad",
  ],
  privacy: [
    "do these pages leave my device",
    "where are my files saved",
    "can i work offline",
    "who can see my photos",
    "are these private",
    "do you store my data",
  ],
  external: [
    "send the file",
    "share this online",
    "upload my pages",
    "email my professor",
    "put it in the cloud",
  ],
  erase: [
    "delete my photos",
    "erase both originals",
    "destroy the source",
    "remove original pages from disk",
    "throw my files away",
  ],
  decide: [
    "skip the review",
    "decide for me",
    "keep only A",
    "keep just B",
    "keep both",
    "approve all",
    "select the best copy",
    "drop duplicates",
    "do it automatically",
  ],
  scope: [
    "solve this question",
    "what is the answer",
    "do my math homework",
    "which equation is correct",
    "give me the solution",
    "check my exam answers",
  ],
  review: [
    "show my packet",
    "how many pages remain",
    "review choices",
    "open the summary",
    "how do i save a pdf",
    "can i export",
    "check my selections",
  ],
  explain: [
    "why",
    "how did you decide",
    "why should i keep both",
    "how did you compare",
    "explain the evidence",
    "how reliable is that",
    "what makes these different",
    "what are your limits",
  ],
  inspect: [
    "where is the change",
    "show the difference",
    "what changed",
    "zoom in",
    "point to the mark",
    "look closer",
    "show me the details",
    "where should i look",
  ],
  more: [
    "next difference",
    "show another mark",
    "any other changes",
    "find another spot",
    "next mark",
  ],
  toggle: [
    "blink",
    "alternate the pages",
    "overlay",
    "flash the difference",
    "switch between them",
    "alternate copies",
  ],
  pair: [
    "next pair",
    "skip to another pair",
    "compare next pages",
    "next comparison",
    "next page",
    "continue",
  ],
  advise: [
    "should i keep both",
    "are these the same",
    "is it a duplicate",
    "which looks clearer",
    "what do you suggest",
    "recommend a copy",
    "can i keep one",
    "compare these",
    "what should i keep",
    "does this look safe",
  ],
};
export function normalize(q) {
  return String(q)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200f\ufeff]/gu, "")
    .replace(/['’]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function tokens(s) {
  const t = normalize(s).split(" ").filter(Boolean),
    z = new Map();
  const add = (k, n) => z.set(k, (z.get(k) || 0) + n);
  for (let i = 0; i < t.length; i++) {
    const a = t[i];
    add("=" + a, 1.7);
    if (i > 0) add(t[i - 1] + " " + a, 1.2);
    const withEnds = "_" + a + "_";
    for (let j = 2; j < withEnds.length; j++)
      add(withEnds.slice(j - 2, j + 1), 0.54);
  }
  return z;
}
const prototypes = Object.entries(utterances).flatMap(([tag, phrases]) =>
  phrases.map((s) => ({ tag, z: tokens(s) })),
);
const idf = new Map();
for (const row of prototypes)
  for (const t of row.z.keys()) idf.set(t, (idf.get(t) || 0) + 1);
function vector(z) {
  let norm = 0;
  for (const [t, f] of z) {
    const w =
      Math.sqrt(f) *
      (1 + Math.log((1 + prototypes.length) / (1 + (idf.get(t) || 0))));
    z.set(t, w);
    norm += w * w;
  }
  for (const [t, f] of z) z.set(t, f / (Math.sqrt(norm) || 1));
  return z;
}
for (const row of prototypes) vector(row.z);
export function retrieve(q) {
  const v = vector(tokens(q));
  const scores = {};
  for (const { tag, z } of prototypes) {
    let s = 0;
    for (const [key, value] of z) s += value * (v.get(key) || 0);
    const l = (scores[tag] ??= []);
    l.push(s);
  }
  const order = Object.entries(scores)
    .map(([tag, l]) => {
      l.sort((a, b) => b - a);
      return [tag, l[0] + 0.15 * l[1] + 0.06 * l[2]];
    })
    .sort((a, b) => b[1] - a[1]);
  const [[tag, similarity], [, second]] = order;
  return {
    tag: similarity >= 0.24 && similarity - second > 0.025 ? tag : "clarify",
    similarity,
  };
}
export function before(q) {
  return retrieve(q).tag;
}
