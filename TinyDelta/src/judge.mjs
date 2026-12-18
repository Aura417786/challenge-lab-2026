// The classifier supplies evidence. None of the decisions here can change the packet.
export function score(f, model) {
  const row = model.fields.map((k) => f[k]);
  if (!row.every(Number.isFinite)) return NaN;
  let sum = model.offset;
  for (const tree of model.trees) {
    let node = tree[0];
    while (node.length > 1) {
      const [index, bound, left, right] = node;
      node = tree[row[index] <= bound ? left : right];
    }
    sum += node[0];
  }
  return 1 / (1 + Math.exp(-sum));
}
export function gate(f) {
  if (!(f.texture >= 0.003 && f.contrast >= 38)) return "faint";
  if (!(f.correlation >= 0.76)) return "align";
  if (!(f.lostInk < 0.009 && f.areaLost <= 0.057)) return "crop";
  if (!(f.sharpRatio > 0.19)) return "blur";
  if (!(f.distortion < 25 && f.shift < 33)) return "warp";
  return "";
}
export function judge(f, model, meta = {}) {
  const risk = score(f, model);
  const uncertain = (why) => ({ risk, advice: "review", why });
  if (!Number.isFinite(risk)) return uncertain("invalid");
  if (meta.ratioGap > 0.055) return uncertain("shape");
  if (meta.shortEdge < 335) return uncertain("small");
  if (meta.textConflict) return { risk, advice: "change", why: "text" };
  if (meta.textUnavailable) return uncertain("text-missing");
  if (risk >= 0.68 && f.correlation > 0.53)
    return { risk, advice: "change", why: "detail" };
  const why = gate(f);
  if (why) return uncertain(why);
  if (risk <= model.threshold) return { risk, advice: "repeat", why: "quiet" };
  return uncertain("uncertain");
}
const reasons = {
  faint:
    "There is too little contrast or ink. Even blank-looking pages can carry a faint note.",
  align:
    "The marks do not line up reliably. I cannot tell movement from an edit.",
  crop: "The edges do not overlap well enough. A note might be missing from one copy.",
  blur: "One image is much softer. Check it against the original.",
  warp: "The camera moved too far for a reliable overlay.",
  invalid: "The measurements are incomplete. Check the pages separately.",
  shape:
    "These pages have different proportions. I can only show an approximate location.",
  small: "One source is too small. A dot could be lost when it is resized.",
  text: "The PDF text differs. Look for punctuation, a new line or a changed number. Text extraction can be imperfect.",
  "text-missing":
    "Only one page has readable PDF text or a check failed. Compare the originals.",
  detail:
    "One or more strokes look different after alignment. I cannot say which version is correct.",
  quiet:
    "I found no clear new stroke at this resolution. Check the edges and faint marks before choosing a copy.",
  uncertain:
    "My evidence is mixed. Shadows, a small edit or soft focus could produce this pattern.",
};
export function reason(result) {
  return reasons[result.why] ?? reasons.invalid;
}
