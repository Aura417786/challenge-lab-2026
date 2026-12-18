// A printer check that stays usable even if the cutting pattern needs tiling.
// Distinguish the raw square from the scale-corrected lengths at every step.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { sheets } from './paper.mjs'

export function trial(p) {
  const spec = sheets[p.paper]
  const { pw, ph, inside, scale } = p
  if (
    !Object.hasOwn(sheets, p.paper) ||
    spec[0] !== pw ||
    spec[1] !== ph ||
    !Array.isArray(inside) ||
    inside.length !== 3 ||
    !inside.every((x) => Number.isFinite(x) && x >= 5) ||
    !(p.calibration >= 45 && p.calibration <= 55) ||
    scale !== 50 / p.calibration
  )
    throw RangeError('Need a current physical plan.')
  const strips = []
  for (const [i, span] of inside.slice(0, 2).entries()) {
    const depth = inside[2]
    const h = (span + 2 * depth) * scale
    if (h > ph - 45 + 1e-8) continue
    const id = i ? 'B' : 'A',
      center = i ? 42 : 18
    strips.push({
      id,
      span,
      depth,
      x: center - 7 * scale,
      y: 33,
      w: 14 * scale,
      h,
      scores: [depth * scale, (depth + span) * scale],
    })
  }
  const wide = pw >= 200
  return {
    strips,
    wide,
    square: { x: 62, y: 37, mm: 50 },
    check: { x: wide ? 134 : 62, y: wide ? 37 : 110, mm: 50 * scale },
  }
}

function tenths(x) {
  if (typeof x !== 'string' && typeof x !== 'number') return null
  const raw = String(x).trim()
  if (!/^\d{2}(?:\.\d)?$/.test(raw)) return null
  const value = Math.round(Number(raw) * 10)
  return value >= 450 && value <= 550 ? value : null
}

export function reading(p, x, y) {
  const a = tenths(x),
    b = tenths(y)
  if (a === null || b === null) return { status: 'incomplete', allow: false }
  // A cautious workshop rule, not a certified tolerance. The limiting
  // resolution is a tenth of a millimetre on a 50 mm reference edge.
  const spread = Math.abs(a - b) / 10
  if (Math.abs(a - b) > 2) return { status: 'uneven', spread, allow: false }
  const recommend = Math.round((a + b) / 2) / 10
  const allow = recommend !== p.calibration
  const residual =
    Math.max(...p.inside) *
    Math.max(Math.abs(a / 10 / recommend - 1), Math.abs(b / 10 / recommend - 1))
  return { status: allow ? 'correct' : 'aligned', allow, recommend, residual, spread }
}

const pt = 72 / 25.4
const fmt = (x) => Number(x.toFixed(3))
export async function proofPdf(p) {
  const a = trial(p),
    doc = await PDFDocument.create()
  const body = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold)
  doc.setTitle('Foldwell | Two-axis printer proof')
  doc.setProducer('Foldwell')
  doc.setCreator('Foldwell')
  const page = doc.addPage([pt * p.pw, pt * p.ph])
  const ink = rgb(0.08, 0.16, 0.17),
    blue = rgb(0.08, 0.34, 0.72),
    rust = rgb(0.77, 0.23, 0.06),
    green = rgb(0.04, 0.4, 0.34),
    light = rgb(0.85, 0.88, 0.86)
  const loc = (x, y) => ({ x: x * pt, y: (p.ph - y) * pt })
  function line(x, y, x2, y2, color = ink, width = 0.22, dash = false) {
    page.drawLine({
      start: loc(x, y),
      end: loc(x2, y2),
      thickness: width * pt,
      color,
      ...(dash ? { dashArray: [4, 2] } : {}),
    })
  }
  function text(value, x, y, size = 9, font = body, color = ink, align = 'left') {
    const w = font.widthOfTextAtSize(value, size) / pt
    const start = x - (align === 'center' ? w / 2 : align === 'right' ? w : 0)
    if (start < 8.95 || start + w > p.pw - 8.95 || y < 9 || y > p.ph - 9)
      throw RangeError('Check text bounds for ' + value)
    page.drawText(value, { ...loc(start, y), size, font, color })
  }
  function box(x, y, w, h, color = ink, th = 0.22) {
    line(x, y, x + w, y, color, th)
    line(x + w, y, x + w, y + h, color, th)
    line(x + w, y + h, x, y + h, color, th)
    line(x, y + h, x, y, color, th)
  }
  const col = 58,
    right = p.pw - 9
  text('FOLDWELL', 10, 13, 12, bold, rust)
  text('TEST FOLD   /   ' + p.paper, 58, 13, 10, bold)
  text('1 / 1', right, 13, 9, bold, ink, 'right')
  text('Print at actual size. Keep the same printer, paper and orientation.', 10, 20, 8.8)
  line(10, 23, right, 23, light, 0.3)
  line(54, 26, 54, p.ph - 11, light, 0.3)
  for (const [id, center] of [
    ['A', 18],
    ['B', 42],
  ]) {
    text(id + (id === 'A' ? '  WIDTH' : '  LENGTH'), center, 29, 7, bold, ink, 'center')
    const strip = a.strips.find((s) => s.id === id)
    if (!strip) {
      text('Too long', center, 38, 7.8, bold, rust, 'center')
      text('Omitted', center, 43, 7.6, body, ink, 'center')
      continue
    }
    const { x, y, w, h, scores, span } = strip
    box(x, y, w, h, ink)
    for (const v of scores) line(x, y + v, x + w, y + v, blue, 0.28, true)
    text(id, center, y + h / 2 - 0.5, 9, bold, rust, 'center')
    text(String(fmt(span)), center, y + h / 2 + 3, 7, body, ink, 'center')
  }
  const { square: s, check: c } = a
  text('01    RAW SQUARE', s.x, s.y - 5, 9, bold, rust)
  box(s.x, s.y, s.mm, s.mm, ink, 0.27)
  for (let j = 0; j <= 50; j += 5) {
    const l = j % 10 ? 1 : 2
    line(s.x + j, s.y, s.x + j, s.y + l, ink, 0.16)
    line(s.x, s.y + j, s.x + l, s.y + j, ink, 0.16)
  }
  text('50 x 50 mm', s.x + 25, s.y + 19, 11, bold, ink, 'center')
  text('Enter both raw lengths', s.x + 25, s.y + 26, 8, body, ink, 'center')
  text('in the studio.', s.x + 25, s.y + 30.5, 8, body, ink, 'center')
  text('X  __________________ mm', s.x, s.y + 55, 8, bold)
  text('Y  __________________ mm', s.x, s.y + 60, 8, bold)
  text('02    CORRECTED CHECK', c.x, c.y - 5, 9, bold, green)
  line(c.x, c.y, c.x + c.mm, c.y, green, 0.32)
  line(c.x, c.y, c.x, c.y + c.mm, green, 0.32)
  for (const t of [0, c.mm]) {
    line(c.x + t, c.y - 1.25, c.x + t, c.y + 1.25, green, 0.22)
    line(c.x - 1.25, c.y + t, c.x + 1.25, c.y + t, green, 0.22)
  }
  text('50 mm on each arm', c.x + 6, c.y + 10, 9, bold, green)
  text('Applied factor', c.x + 6, c.y + 19, 8, body)
  text('x ' + p.scale.toFixed(4), c.x + 6, c.y + 26, 13, bold)
  text('Verify only.', c.x + 6, c.y + 34, 8, bold)
  text('Use the black square', c.x + 6, c.y + 39, 8)
  text('for new readings.', c.x + 6, c.y + 43, 8)
  const foot = a.wide ? 111 : 173
  line(col, foot - 5, right, foot - 5, light, 0.3)
  text('03    TRY THE INSIDE FIT', col, foot + 1, 9, bold, rust)
  text('Tray  ' + p.inside.map(fmt).join(' x ') + ' mm', col, foot + 7, 8.4, bold)
  text(
    a.strips.length
      ? 'Cut black strip outlines. Fold blue dashes up.'
      : 'Gauge only. No full strip fits this page.',
    col,
    foot + 13,
    8.25,
  )
  text(
    a.strips.length === 2
      ? 'Check width A and length B separately.'
      : a.strips.length
        ? a.strips[0].id === 'A'
          ? 'Check width A only. Length B is too long.'
          : 'Check length B only. Width A is too long.'
        : 'To test by hand, mark the base span on card.',
    col,
    foot + 18,
    8.25,
  )
  text(
    a.strips.length
      ? 'Strips test the base only. Keep all scaling off.'
      : 'Add the wall height once at each end.',
    col,
    foot + 23,
    8.25,
  )
  if (a.wide) {
    const y = foot + (p.ph < 290 ? 31 : 42)
    text('Testing the two directions', col, y, 13, bold)
    const list = [
      'Measure between the centres of opposite lines on the black square.',
      'Enter X (top) and Y (left). If they disagree, check the driver and measure again.',
      'After applying a change, print a new proof. Both green arms should measure 50 mm.',
      'Use the same card as the box. Fold test strips into a U at the ends of the base span.',
      'Centre the object on the marked span. Check side room and the height of both walls.',
      'The corners, glue tabs and closure are not tested by these two slices.',
    ]
    list.forEach((str, i) => text(str, col, y + 10 + i * 6, 8.7))
    line(col, y + 54, right, y + 54, light, 0.3)
    text('BASE SECTION     /     DIAGRAM ONLY', col, y + 64, 8, bold, rust)
    const mid = (col + right) / 2,
      t = y + 86
    for (const sign of [-1, 1]) {
      const x = mid + sign * 31
      line(x, t - 18, x, t, green, 0.65)
      line(x, t, mid, t, green, 0.65)
    }
    box(mid - 24, t - 13, 48, 11, ink, 0.24)
    text('Your object', mid, t - 6, 9, bold, ink, 'center')
    text('Leave room for the stock and the bends.', mid, t + 9, 8, body, ink, 'center')
    if (!a.strips.length || a.strips.length === 1) {
      line(col, t + 19, right, t + 19, light, 0.3)
      text('MARK A MISSING STRIP BY HAND    /    MILLIMETRES', col, t + 27, 8, bold, rust)
      for (const [i, id] of ['A', 'B'].entries()) {
        if (a.strips.some((s) => s.id === id)) continue
        const wall = p.inside[2],
          span = p.inside[i]
        text(
          id +
            '    ' +
            fmt(wall) +
            ' wall   +   ' +
            fmt(span) +
            ' base   +   ' +
            fmt(wall) +
            ' wall      =      ' +
            fmt(2 * wall + span) +
            ' mm',
          col,
          t + 34 + i * 6,
          8.5,
          bold,
        )
      }
    }
  }
  return doc.save()
}
