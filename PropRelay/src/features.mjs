export function words(input) {
  return input
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function features(text) {
  const tokens = words(text).split(" ").filter(Boolean);
  const values = new Map();
  const put = (name, v) => values.set(name, (values.get(name) || 0) + v);
  for (const [i, t] of tokens.entries()) {
    put("w:" + t, 2.75);
    if (i) put("b:" + tokens[i - 1] + " " + t, 1.12);
    const word = "^" + t + "$";
    for (let n = 3; n <= 5; n++)
      for (let j = 0; j <= word.length - n; j++)
        put("g:" + word.slice(j, j + n), n === 3 ? 0.41 : 0.64);
  }
  const norm =
    Math.sqrt(Array.from(values.values()).reduce((s, z) => s + z * z, 0)) || 1;
  for (const [key, v] of values) values.set(key, v / norm);
  return values;
}
export function classify(input, model) {
  const scores = model.labels.map(() => 0);
  for (const [key, f] of features(input)) {
    const row = model.weights[key];
    if (row) for (let j = 0; j < scores.length; j++) scores[j] += row[j] * f;
  }
  const top = Math.max(...scores),
    id = scores.indexOf(top);
  const gap = top - Math.max(...scores.filter((_, i) => i !== id));
  const uncertain = gap < 0.32 || top < 0.52;
  return { intent: uncertain ? "other" : model.labels[id], uncertain };
}
