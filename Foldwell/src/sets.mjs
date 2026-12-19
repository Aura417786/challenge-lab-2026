import { plan } from './paper.mjs'
import { capacity, depth, withCount } from './stack.mjs'

// Count only complete groups that meet the ordinary pile limits. Every case
// gets the same net, sized to the fullest group. No item is removed.
export function rangeOfSets(v) {
  if (!v.stack) return null
  if (depth(v.stack) !== v.z) throw RangeError('Please check the sample height.')
  const { min, fit } = capacity(v)
  if (!fit) return null
  const total = v.stack.count
  const first = Math.max(2, Math.ceil(total / fit)),
    last = Math.min(12, Math.floor(total / min))
  return first > last ? null : { first, last, fit, total }
}

const gutter = 6
const tolerance = 1e-8

// One node for each nondominated pair of spans. A wider AND taller node
// cannot help a later horizontal/vertical cut. No rotations are implicit.
function frontier(nodes) {
  nodes.sort((a, b) => a.w - b.w || a.h - b.h)
  const keep = []
  let height = Infinity
  for (const n of nodes) {
    if (n.h >= height) continue
    keep.push(n)
    height = n.h
  }
  return keep
}
function expand(t, x, y, row) {
  if (t.id !== undefined) {
    row.push({ index: t.id, rot: t.rot, x, y })
  } else if (t.side) {
    expand(t.left, x, y + (t.h - t.left.h) / 2, row)
    expand(t.right, x + t.left.w + gutter, y + (t.h - t.right.h) / 2, row)
  } else {
    expand(t.left, x + (t.w - t.left.w) / 2, y, row)
    expand(t.right, x + (t.w - t.right.w) / 2, y + t.left.h + gutter, row)
  }
}

// Two stages. First find every attainable page content (a,b), where a and b
// count bases and matching tops. Then cover all requested pieces with the
// fewest of these pages. Break ties by keeping mates on the same sheet.
export function nestCopies(parts, pw, ph, n) {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 12 ||
    ![1, 2].includes(parts?.length) ||
    ![pw, ph].every(Number.isFinite) ||
    pw <= 18 ||
    ph <= 36 ||
    parts.some((p) => ![p.w, p.h].every((x) => Number.isFinite(x) && x > 0))
  ) {
    throw RangeError('Invalid page or part sizes.')
  }
  const W = pw - 18,
    H = ph - 36
  const m = parts.length === 1 ? 0 : n
  const fs = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null))
  const pages = []
  for (let a = 0; a <= n; a++)
    for (let b = 0; b <= m; b++) {
      if (a + b === 0) continue
      const nodes = []
      function add(t) {
        if (t.w <= W + tolerance && t.h <= H + tolerance) nodes.push(t)
      }
      if (a + b === 1) {
        const id = a ? 0 : 1,
          { w, h } = parts[id]
        add({ id, w, h, rot: false })
        add({ id, w: h, h: w, rot: true })
        if (!nodes.length) throw RangeError('A part needs a larger sheet.')
      } else {
        const area = (p) => p.w * p.h
        if (a * area(parts[0]) + (b ? b * area(parts[1]) : 0) > W * H + 1e-5) continue
        for (let i = 0; i * 2 <= a; i++)
          for (let j = 0; j <= b; j++) {
            if ((i === 0 && j === 0) || (i * 2 === a && j * 2 > b)) continue
            const A = fs[i][j],
              B = fs[a - i][b - j]
            if (!A || !B) continue
            for (const left of A)
              for (const right of B) {
                add({
                  w: left.w + right.w + gutter,
                  h: Math.max(left.h, right.h),
                  side: true,
                  left,
                  right,
                })
                add({
                  w: Math.max(left.w, right.w),
                  h: left.h + right.h + gutter,
                  side: false,
                  left,
                  right,
                })
              }
          }
      }
      if (!nodes.length) continue
      const fits = (fs[a][b] = frontier(nodes))
      const slack = (t) => Math.max(t.w / W, t.h / H) + (0.001 * t.w * t.h) / (W * H)
      pages.push({ a, b, t: fits.reduce((x, y) => (slack(y) < slack(x) ? y : x)) })
    }
  const best = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null))
  best[0][0] = { k: 0, split: 0 }
  for (let a = 0; a <= n; a++)
    for (let b = 0; b <= m; b++) {
      for (const p of pages) {
        if (p.a > a || p.b > b) continue
        const prev = best[a - p.a][b - p.b]
        if (!prev) continue
        const k = prev.k + 1,
          split = prev.split + Math.abs(p.a - p.b)
        const old = best[a][b]
        if (!old || k < old.k || (k === old.k && split < old.split))
          best[a][b] = { k, split, prev, p }
      }
    }
  const rows = []
  for (let cur = best[n][m]; cur?.p; cur = cur.prev) {
    const t = cur.p.t,
      row = []
    expand(t, (pw - t.w) / 2, (ph - t.h) / 2, row)
    rows.push(row.sort((a, b) => a.y - b.y || a.x - b.x))
  }
  if (!rows.length) throw RangeError('No layout available.')
  return rows
}

export function caseSet(v, requested) {
  const range = rangeOfSets(v)
  if (!range) throw RangeError('No set fits on the selected paper.')
  const { total, first, last } = range
  const k = requested === undefined ? first : requested
  if (!Number.isInteger(k) || k < first || k > last)
    throw RangeError('Choose a supported case count.')
  const slots = Math.ceil(total / k),
    spec = withCount(v, slots)
  const p = plan(spec)
  if (p.blocked) throw Error('Layout capacity changed.')
  const rows = nestCopies(p.parts, p.pw, p.ph, k)
  const groups = []
  let start = 1
  for (let i = 0; i < k; i++) {
    const count = Math.floor(total / k) + Number(i < total % k)
    const key = 'ABCDEFGHIJKL'[i]
    groups.push({ key, count, start, end: start + count - 1, pages: [] })
    start += count
  }
  // Allocate same-sheet mates first, then pair lone pieces in page order.
  let paired = 0
  for (const row of rows) {
    const bases = row.filter((c) => c.index === 0),
      tops = row.filter((c) => c.index === 1)
    for (let j = 0; j < Math.min(bases.length, tops.length); j++) {
      bases[j].group = paired
      tops[j].group = paired++
    }
  }
  const next = [paired, paired]
  const sheets = rows.map((row) =>
    row.map(({ index, group, ...pos }) => {
      const g = groups[group ?? next[index]++]
      const tag = { key: g.key, start: g.start, end: g.end }
      return { ...pos, part: { ...p.parts[index], tag } }
    }),
  )
  // Keep the handoff easy to follow when a case takes multiple pages.
  const tagKey = (row) =>
    row
      .map((t) => t.part.tag.key)
      .sort()
      .join('')
  sheets.sort(
    (a, b) =>
      tagKey(a).localeCompare(tagKey(b), 'en') ||
      Number(a[0].part.name !== 'Base') - Number(b[0].part.name !== 'Base'),
  )
  sheets.forEach((row, i) => {
    for (const { part } of row) {
      const g = groups.find((v) => v.key === part.tag.key)
      if (!g.pages.includes(i + 1)) g.pages.push(i + 1)
    }
  })
  return {
    ...p,
    sheets,
    total,
    groups,
    slots,
    spare: slots * k - total,
    saved: p.sheets.length * k - sheets.length,
    style: v.style,
  }
}
