import Papa from "papaparse";
const numberPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
export function parseSeries(text) {
  if (typeof text !== "string" || text.length > 2e6)
    throw Error("Please use a CSV under 2 MB.");
  const result = Papa.parse(text.trim(), {
    delimiter: ",",
    skipEmptyLines: "greedy",
  });
  if (result.errors.length)
    throw Error("Check for unmatched quotes or a broken CSV row.");
  const [names, ...records] = result.data;
  if (
    !names ||
    names.length !== 3 ||
    records.length < 2 ||
    records.length > 5000
  )
    throw Error(
      "Use one x column and two series, with a header and 2 to 5,000 rows.",
    );
  const labels = names.map((s) => s.trim());
  if (labels.some((s) => !s || s.length > 44) || new Set(labels).size < 3)
    throw Error(
      "Each column needs a different, short name (up to 44 characters).",
    );
  const rows = [];
  let lo = Infinity,
    hi = -Infinity;
  for (const raw of records) {
    const n = rows.length + 2;
    if (raw.length !== 3)
      throw Error("Row " + n + " needs exactly three columns.");
    const row = raw.map((s, j) => {
      const str = s.trim();
      if (j && (!str || /^(NA|N\/A|null)$/i.test(str))) return null;
      const v = Number(str);
      if (!numberPattern.test(str) || !Number.isFinite(v) || Math.abs(v) > 1e14)
        throw Error(
          "Use finite numeric values at row " +
            n +
            ". Leave missing y values blank.",
        );
      if (j) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      return v;
    });
    if (rows.length && row[0] <= rows.at(-1)[0])
      throw Error("The first column must increase. Check row " + n + ".");
    rows.push(row);
  }
  if (
    [1, 2].some(
      (j) =>
        !rows.some((r, i) => i && r[j] !== null && rows[i - 1][j] !== null),
    )
  )
    throw Error("Each series needs at least two consecutive numeric values.");
  return { labels, rows, lo, hi, start: rows[0][0], end: rows.at(-1)[0] };
}
// Bounding interval for both the graph and the synthesizer. Never interpolate across gaps.
function leftOf(a, x) {
  let l = 0,
    r = a.rows.length;
  while (l + 1 < r) {
    const m = (l + r) >> 1;
    if (a.rows[m][0] <= x) l = m;
    else r = m;
  }
  return l;
}
export function nearest(a, x) {
  const i = leftOf(a, x),
    next = a.rows[i + 1]?.[0];
  return next !== undefined && next - x < x - a.rows[i][0] ? i + 1 : i;
}
export function at(a, x) {
  if (x < a.start || x > a.end) return [null, null];
  const i = leftOf(a, x),
    row = a.rows[i],
    next = a.rows[i + 1];
  if (!next || x === row[0]) return row.slice(1);
  const t = (x - row[0]) / (next[0] - row[0]);
  return [1, 2].map((j) =>
    row[j] === null || next[j] === null
      ? null
      : row[j] + (next[j] - row[j]) * t,
  );
}

export function events(a) {
  const out = [];
  const delta = (r) =>
    r && r[1] !== null && r[2] !== null ? r[1] - r[2] : null;
  for (let i = 1; i < a.rows.length; i++) {
    const before = delta(a.rows[i - 1]),
      after = delta(a.rows[i]);
    if (
      before !== null &&
      after !== null &&
      Math.sign(before) * Math.sign(after) < 0
    ) {
      const left = a.rows[i - 1][0],
        right = a.rows[i][0];
      const x = left + ((right - left) * before) / (before - after);
      out.push({
        x,
        left,
        right,
        kind: "cross",
        after: Math.sign(after),
        observed: false,
      });
    }
  }
  for (let i = 0; i < a.rows.length; i++) {
    if (delta(a.rows[i]) !== 0) continue;
    const first = i;
    while (i + 1 < a.rows.length && delta(a.rows[i + 1]) === 0) i++;
    const pre = delta(a.rows[first - 1]),
      post = delta(a.rows[i + 1]);
    const kind =
      pre === null || post === null
        ? "tie"
        : Math.sign(pre) === Math.sign(post)
          ? "touch"
          : "cross";
    out.push({
      kind,
      x: a.rows[first][0],
      until: a.rows[i][0],
      observed: true,
      after: post === null ? null : Math.sign(post),
    });
  }
  return out.sort((a, b) => a.x - b.x);
}
