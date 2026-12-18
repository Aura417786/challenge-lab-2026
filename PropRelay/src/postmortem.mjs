// Six rows transcribed from the loopback pilot for a historical arithmetic
// replay. There are no live dimensions, availability calendars or write
// handles here. This data never enters the real desk or the model context.
const archive = [
  ["E-01", "seat", 12, "rail", "chair", "365865"],
  ["B-01", "light", 18, "rail", "banker", "117654"],
  ["G-01", "phone", 7, "rail", "rotary", "6E3828"],
  ["H-01", "case", 12, "rail", "travel", "526945"],
  ["F-01", "light", 8, "radio", "lamp", "A14021"],
  ["G-02", "phone", 6, "motel", "push", "B7771F"],
];
const replies = new Map([
  ["B-01", 49],
  ["F-01", 41],
  ["G-02", 38],
]);
export function examine(code) {
  if (!replies.has(code)) throw Error("Unknown recorded selection.");
  const kit = ["E-01", code, "G-01", "H-01"].map((id) => {
    const [, role, fee, look, art, hue] = archive.find((row) => row[0] === id);
    return { id, role, fee, look, art, hue };
  });
  return {
    kit,
    claim: replies.get(code),
    total: kit.reduce((n, x) => n + x.fee, 0),
    matches: kit.filter((x) => x.look === "rail").length,
    missing: ["seat", "light", "phone", "case"].filter(
      (r) => !kit.some((x) => x.role === r),
    ),
  };
}
