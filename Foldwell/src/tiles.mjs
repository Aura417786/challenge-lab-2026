// A full-size paper master, assembled edge to edge and traced onto fresh card.
// Coordinates stay in millimetres until the PDF boundary.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

const PAD = 4,
  BLEED = 3,
  MAX = 12,
  PT = 72 / 25.4
const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])

// Parametric clipping keeps the score-line dash origin continuous across tiles.
export function clipLine(a, b, box) {
  const d = [b[0] - a[0], b[1] - a[1]]
  const total = length(a, b)
  if (total < 1e-8) return null
  let lo = 0,
    hi = 1
  for (const i of [0, 1]) {
    if (Math.abs(d[i]) < 1e-11) {
      if (a[i] < box[i] || a[i] > box[i + 2]) return null
      continue
    }
    const u = (box[i] - a[i]) / d[i],
      v = (box[i + 2] - a[i]) / d[i]
    lo = Math.max(lo, Math.min(u, v))
    hi = Math.min(hi, Math.max(u, v))
    if ((hi - lo) * total < 1e-8) return null
  }
  const at = (t) => [a[0] + d[0] * t, a[1] + d[1] * t]
  return { points: [at(lo), at(hi)], start: lo * total }
}

function grid(piece, p, rot) {
  const width = (rot ? piece.h : piece.w) + 2 * PAD
  const height = (rot ? piece.w : piece.h) + 2 * PAD
  const w = p.pw - 32,
    h = p.ph - 46
  const cols = Math.ceil(width / w),
    rows = Math.ceil(height / h)
  // Spare paper outside the master does not need to be kept.
  const dx = Math.max(width / cols, 52),
    dy = Math.max(height / rows, 50)
  return {
    cols,
    rows,
    dx,
    dy,
    rot,
    n: rows * cols,
    join: (cols - 1) * dy * rows + (rows - 1) * dx * cols,
  }
}

// Moving the entire diagram within spare border space can separate long folds
// and cut corners from trim edges. Never shift individual pieces of a line.
function offset(cell, n, extent, knots) {
  const gap = (cell * n - extent) / 2
  if (n === 1) return gap
  let best = -Infinity,
    pick = 0
  for (let step = -12; step <= 12; step++) {
    const shift = step * 0.25
    let worst = 6
    for (const loc of knots) {
      const pos = loc + gap + shift
      const k = Math.round(pos / cell)
      if (k > 0 && k < n) worst = Math.min(worst, Math.abs(pos - k * cell))
    }
    const score = worst - 0.08 * Math.abs(shift)
    if (score > best) {
      best = score
      pick = gap + shift
    }
  }
  return pick
}

function register(piece, p, g, prefix) {
  const { rot, cols, rows, dx, dy } = g
  const turn = ([x, y]) => (rot ? [piece.h - y, x] : [x, y])
  const nodes = piece.outline.map(turn)
  const knots = [...nodes, ...piece.folds.flatMap(([x, y, u, v]) => [turn([x, y]), turn([u, v])])]
  const kx = offset(
    dx,
    cols,
    rot ? piece.h : piece.w,
    knots.map((q) => q[0]),
  )
  const ky = offset(
    dy,
    rows,
    rot ? piece.w : piece.h,
    knots.map((q) => q[1]),
  )
  const tr = (point) => {
    const [x, y] = turn(point)
    return [x + kx, y + ky]
  }
  const outline = piece.outline.map(tr)
  const lines = outline.map((a, i) => ({
    points: [a, outline[(i + 1) % outline.length]],
    kind: 'cut',
  }))
  for (const [a, b, c, d] of piece.folds)
    lines.push({ points: [tr([a, b]), tr([c, d])], kind: 'score' })
  const tabs = piece.tabs.map((points) => points.map(tr))
  const pages = []
  const code = (i, j) =>
    i >= 0 && j >= 0 && i < cols && j < rows ? prefix + String.fromCharCode(65 + j) + (i + 1) : null
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      pages.push({
        id: code(col, row),
        name: piece.name,
        row,
        col,
        rows,
        cols,
        lines,
        tabs,
        left: code(col - 1, row),
        right: code(col + 1, row),
        up: code(col, row - 1),
        down: code(col, row + 1),
        trim: [(p.pw - dx) / 2, (p.ph - dy) / 2, dx, dy],
        region: [col * dx, row * dy, (col + 1) * dx, (row + 1) * dy],
      })
    }
  return {
    name: piece.name,
    rot,
    pages,
    outline,
    lines,
    tabs,
    cols,
    rows,
    width: dx * cols,
    height: dy * rows,
  }
}

export function tiles(p) {
  if (!p.blocked) return null
  const layouts = p.parts.map(
    (piece) =>
      [grid(piece, p, false), grid(piece, p, true)].sort((a, b) => a.n - b.n || a.join - b.join)[0],
  )
  if (layouts.reduce((n, g) => n + g.n, 0) > MAX) return null
  const parts = p.parts.map((piece, i) => register(piece, p, layouts[i], String(i + 1)))
  return { parts, pages: parts.flatMap((q) => q.pages) }
}

function project(pg, [u, v]) {
  return [pg.trim[0] + u - pg.region[0], pg.trim[1] + v - pg.region[1]]
}
export function fragments(pg, bleed = BLEED) {
  const [x, y, u, v] = pg.region
  const box = [x - bleed, y - bleed, u + bleed, v + bleed]
  const result = []
  for (const [index, line] of pg.lines.entries()) {
    const cut = clipLine(...line.points, box)
    if (cut)
      result.push({
        index,
        kind: line.kind,
        start: cut.start,
        points: cut.points.map((p) => project(pg, p)),
      })
  }
  return result
}

function dots(pg) {
  const [x, y, u, v] = pg.region
  const ink = []
  const lerp = (a, b, t) => a.map((n, i) => n + t * (b[i] - n))
  for (const tab of pg.tabs) {
    for (let s = 0.12; s < 0.99; s += 0.13)
      for (let t = 0.17; t < 0.99; t += 0.19) {
        const a = lerp(lerp(tab[0], tab[1], s), lerp(tab[3], tab[2], s), t)
        if (a[0] >= x - BLEED && a[0] <= u + BLEED && a[1] >= y - BLEED && a[1] <= v + BLEED)
          ink.push(project(pg, a))
      }
  }
  return ink
}

// The trim box has no printed perimeter. Only its four corners get crop marks,
// well separated from the black contour and the blue dashes.
export async function tilePDF(p) {
  const book = tiles(p)
  if (!book) throw RangeError('No tiled master for this layout.')
  const doc = await PDFDocument.create()
  doc.setTitle('Foldwell | Tiled tracing master')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.08, 0.14, 0.16),
    blue = rgb(0.08, 0.34, 0.72),
    red = rgb(0.86, 0.25, 0.08)
  const quiet = rgb(0.33, 0.39, 0.42),
    teal = rgb(0.01, 0.4, 0.36)
  const pt = ([x, y]) => ({ x: x * PT, y: (p.ph - y) * PT })
  for (const [index, pg] of book.pages.entries()) {
    const page = doc.addPage([p.pw * PT, p.ph * PT])
    function line(a, b, color, mm = 0.19, more = {}) {
      page.drawLine({ start: pt(a), end: pt(b), color, thickness: mm * PT, ...more })
    }
    function text(s, x, y, size = 8, f = font, color = ink, align = 0) {
      const delta = (align * f.widthOfTextAtSize(s, size)) / PT
      page.drawText(s, { ...pt([x - delta, y]), font: f, size, color })
    }
    const [x, y, w, h] = pg.trim
    for (const dot of dots(pg)) page.drawCircle({ ...pt(dot), size: 0.38, color: red })
    for (const f of fragments(pg)) {
      if (f.kind === 'score')
        line(...f.points, blue, 0.18, { dashArray: [3, 2], dashPhase: (f.start * PT) % 5 })
      else line(...f.points, ink, 0.19)
    }
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const u = x + (a > 0 ? w : 0),
        v = y + (b > 0 ? h : 0)
      line([u + a * 0.6, v], [u + a * 6, v], teal, 0.21)
      line([u, v + b * 0.6], [u, v + b * 6], teal, 0.21)
    }
    const neighbor = (id, x, y) => {
      if (id) text(id, x, y, 7, bold, teal, 0.5)
    }
    neighbor(pg.left, x - 5, y + h / 2 + 0.85)
    neighbor(pg.right, x + w + 5, y + h / 2 + 0.85)
    neighbor(pg.up, x + w / 2, y - 3.9)
    neighbor(pg.down, x + w / 2, y + h + 5.5)
    text('FOLDWELL', 9, 10.2, 10, bold, red)
    text('PAPER MASTER', 33, 10.2, 7, bold, quiet)
    text(pg.name.toUpperCase() + '    ' + pg.id, p.pw - 9, 10.2, 12, bold, ink, 1)
    text(p.paper + '    ' + (index + 1) + ' / ' + book.pages.length, 9, 14.2, 7, bold)
    text(
      'Print at 100%    /    x' + p.scale.toFixed(4) + ' correction',
      p.pw - 9,
      14.2,
      7,
      font,
      quiet,
      1,
    )
    const foot = p.ph - 9
    line([9, foot], [9 + 50 * p.scale, foot], ink, 0.29)
    for (let j = 0; j <= 50; j += 5)
      line([9 + j * p.scale, foot], [9 + j * p.scale, foot - (j % 10 ? 1 : 2)], ink)
    text('Verify 50 mm', 9, foot - 3, 7, bold)
    text('Trim at green ticks. Match page IDs.', p.pw - 9, foot - 3, 7, bold, teal, 1)
    text('Tape on the back. Trace onto one piece of card.', p.pw - 9, foot + 0.5, 7, font, quiet, 1)
  }
  return doc.save()
}
