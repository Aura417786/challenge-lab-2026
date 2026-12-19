// Compare the PDF text layer only. No choice, confidence score or export depends
// on the edit path. It is one minimum-cost alignment in extraction order.
const BUDGET = 240,
  RAW_LIMIT = 24000,
  MAX_BOXES = 8000;
const clip = (t) => Math.max(0, Math.min(1, t));
export function pageBox(item, viewport) {
  const { width, height, transform: t, dir } = item;
  const { width: pw, height: ph, transform: m, scale } = viewport;
  if (
    dir === "ttb" ||
    !t ||
    !m ||
    t.length !== 6 ||
    m.length !== 6 ||
    ![...t, ...m, width, height, pw, ph, scale].every(Number.isFinite) ||
    Math.min(width, height, pw, ph, scale) <= 0
  )
    return null;
  const point = (u, v) => [m[0] * u + m[2] * v, m[1] * u + m[3] * v];
  const advance = point(t[0], t[1]),
    ascend = point(t[2], t[3]);
  const [x, y] = point(t[4], t[5]);
  const horizontal = Math.hypot(...advance),
    vertical = Math.hypot(...ascend);
  if (!(horizontal > 0 && vertical > 0)) return null;
  const dx = (width * scale) / horizontal,
    dy = (height * scale) / vertical;
  const xx = [],
    yy = [];
  for (const r of [0, dx])
    for (const s of [-0.25 * dy, dy]) {
      xx.push((x + m[4] + advance[0] * r + ascend[0] * s) / pw);
      yy.push((y + m[5] + advance[1] * r + ascend[1] * s) / ph);
    }
  if (![...xx, ...yy].every(Number.isFinite)) return null;
  const left = clip(Math.min(...xx)),
    top = clip(Math.min(...yy));
  const w = clip(Math.max(...xx)) - left,
    h = clip(Math.max(...yy)) - top;
  return w > 0 && h > 0 ? { x: left, y: top, w, h } : null;
}
export function readLayer(items, viewport) {
  let text = "";
  const runs = [];
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const from = text.length;
    text += item.str + (item.hasEOL ? "\n" : "");
    if (text.length > 190000) return { text: "", runs: [], textFailure: true };
    if (
      item.str.trim() &&
      runs.length < MAX_BOXES &&
      text.length <= RAW_LIMIT
    ) {
      runs.push({
        from,
        to: from + item.str.length,
        box: pageBox(item, viewport),
      });
    }
  }
  return {
    text,
    runs: text.length > RAW_LIMIT ? [] : runs,
    textFailure: false,
  };
}

export function safeExcerpt(s) {
  return s.replace(
    /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u206f\ufeff]/gu,
    (c) =>
      "[U+" +
      c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0") +
      "]",
  );
}

// Myers' shortest edit path. Coalesce consecutive operations between diagonals.
// The quadratic part is bounded by the edit budget, even for two unrelated pages.
export function alignEdits(a, b, budget = BUDGET) {
  if (!Number.isInteger(budget) || budget < 0 || budget > BUDGET)
    throw new RangeError("edit budget");
  const n = a.length,
    m = b.length;
  if (Math.abs(n - m) > budget) return null;
  const off = budget + 1;
  const v = new Int32Array(2 * budget + 3).fill(-1);
  v[off + 1] = 0;
  const track = [];
  const down = (r, d, k) =>
    k === -d || (k !== d && r[off + k - 1] < r[off + k + 1]);
  for (let d = 0; d <= budget; d++) {
    track.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = down(v, d, k) ? v[off + k + 1] : v[off + k - 1] + 1,
        y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x < n || y < m) continue;
      const groups = [];
      for (let q = d; q > 0; q--) {
        const r = track[q],
          here = x - y,
          below = down(r, q, here);
        const prev = here + (below ? 1 : -1),
          u = r[off + prev],
          z = u - prev;
        const i = u + (below ? 0 : 1),
          j = z + (below ? 1 : 0);
        const tail = groups.at(-1);
        if (tail && tail[0] === i && tail[2] === j) {
          tail[0] = u;
          tail[2] = z;
        } else groups.push([u, i, z, j]);
        x = u;
        y = z;
      }
      return groups.reverse();
    }
  }
  return null;
}
const normalized = (t) =>
  String(t || "")
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim();
function units(text, splitter) {
  const parts = [],
    offset = [],
    last = [];
  let space = -1;
  for (const { segment, index } of splitter.segment(text)) {
    if (/^\s+$/u.test(segment)) {
      if (parts.length && space === -1) space = index;
      continue;
    }
    if (space !== -1) {
      parts.push(" ");
      offset.push(space);
      last.push(index);
      space = -1;
    }
    parts.push(segment.normalize("NFC"));
    offset.push(index);
    last.push(index + segment.length);
  }
  return { parts, offset, last, text };
}
function describe(source, start, stop, runs) {
  const { parts, offset, last } = source;
  let box = null,
    anchor = "none";
  const from = offset[start] ?? last.at(-1) ?? 0;
  const end = start === stop ? from : last[stop - 1];
  // The crop is of an entire PDF text run. Its length does not encode a glyph width.
  for (const run of runs) {
    if (run.from >= end) break;
    if (end > from && run.to > from && run.box) {
      box = run.box;
      anchor = "direct";
      break;
    }
  }
  if (!box && start === stop) {
    const nearby = runs.find(
      (r) => r.box && r.from <= from + 1 && r.to >= from - 1,
    );
    if (nearby) {
      box = nearby.box;
      anchor = "neighbor";
    }
  }
  // Keep neighboring headings and unrelated instructions out of a line quote.
  const boundary = (i) =>
    parts[i] === " " &&
    /[\n\r\u2028\u2029]/u.test(source.text.slice(offset[i], last[i]));
  let lo = start,
    hi = stop;
  while (lo > 0 && start - lo < 32 && !boundary(lo - 1)) lo--;
  while (hi < parts.length && hi - stop < 32 && !boundary(hi)) hi++;
  const piece = (i, j) => safeExcerpt(parts.slice(i, j).join(""));
  const mark =
    stop - start > 46
      ? piece(start, start + 22) + "…" + piece(stop - 22, stop)
      : piece(start, stop);
  return {
    start,
    stop,
    left: (lo > 0 && !boundary(lo - 1) ? "…" : "") + piece(lo, start),
    right: piece(stop, hi) + (hi < parts.length && !boundary(hi) ? "…" : ""),
    mark,
    shortened: stop - start > 46,
    box,
    anchor,
  };
}
export function findEdits(a, b) {
  const none = (kind) => ({ kind, list: [] });
  if (!a.pdf || !b.pdf) return none("image");
  const aa = normalized(a.text),
    bb = normalized(b.text);
  if (a.textFailure || b.textFailure || !!aa !== !!bb) return none("partial");
  if (!aa) return none("absent");
  if (aa === bb) return none("same");
  if (a.text.length > RAW_LIMIT || b.text.length > RAW_LIMIT)
    return none("large");
  if (typeof Intl.Segmenter !== "function") return none("browser");
  const segmenter = new Intl.Segmenter("und", { granularity: "grapheme" });
  const x = units(a.text, segmenter),
    y = units(b.text, segmenter);
  if (x.parts.join("") !== aa || y.parts.join("") !== bb)
    return none("complex");
  const path = alignEdits(x.parts, y.parts);
  if (!path) return none("wide");
  return {
    kind: "different",
    list: path.map(([i, j, k, l]) => ({
      type: i === j ? "Added in B" : k === l ? "Missing in B" : "Changed",
      a: describe(x, i, j, a.runs || []),
      b: describe(y, k, l, b.runs || []),
    })),
  };
}
