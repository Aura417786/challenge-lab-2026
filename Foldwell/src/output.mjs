import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { plan } from './paper.mjs'
export const cutPlan = (v) => plan({ ...v, calibration: 50 })
const unit = 72 / 25.4
export function artwork(p, index) {
  if (!p.sheets[index] || p.blocked) throw RangeError('Select a larger sheet.')
  return p.sheets[index].map(({ part, rot, x, y }) => {
    const tr = ([a, b]) => (rot ? [x + part.h - b, y + a] : [x + a, y + b])
    let tag
    if (part.tag) {
      const [w, h] = part.size
      const center =
        part.name === 'Sleeve' ? [(w * p.scale) / 2, (h * p.scale) / 2] : [part.w / 2, part.h / 2]
      tag = {
        ...part.tag,
        center: tr(center),
        w: (rot ? h : w) * p.scale,
        h: (rot ? w : h) * p.scale,
      }
    }
    return {
      tag,
      outline: part.outline.map(tr),
      tabs: part.tabs.map((t) => t.map(tr)),
      folds: part.folds.map(([a, b, c, d]) => [tr([a, b]), tr([c, d])]),
      name: part.name,
      center: tr([part.w / 2, part.h / 2]),
    }
  })
}
export function vectorSheet(p, index) {
  const { pw, ph } = p
  const a = artwork(p, index)
  const pts = (v) => v.map((c) => c.map((n) => +n.toFixed(4)).join(',')).join(' ')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    pw +
    'mm" height="' +
    ph +
    'mm" viewBox="0 0 ' +
    pw +
    ' ' +
    ph +
    '" fill="none" stroke-width="0.16">' +
    '<g id="cut" stroke="#151e26">' +
    a.map((t) => '<polygon points="' + pts(t.outline) + '"/>').join('') +
    '</g><g id="score" stroke="#1e64d1">' +
    a.flatMap((t) => t.folds.map((f) => '<polyline points="' + pts(f) + '"/>')).join('') +
    '</g></svg>'
  )
}
export async function pdfBytes(p, { ranges = true } = {}) {
  if (p.blocked) throw RangeError('Choose a sheet large enough for these measurements.')
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold)
  doc.setTitle(
    p.groups
      ? 'Foldwell | ' + p.total + ' items in ' + p.groups.length + ' cases'
      : 'Foldwell | Actual-size template',
  )
  const ink = rgb(0.1, 0.13, 0.17),
    blue = rgb(0.08, 0.34, 0.72),
    rust = rgb(0.89, 0.28, 0.1),
    muted = rgb(0.32, 0.37, 0.44)
  for (let i = 0; i < p.sheets.length; i++) {
    const { pw, ph } = p,
      page = doc.addPage([pw * unit, ph * unit])
    const pt = ([x, y]) => ({ x: x * unit, y: (ph - y) * unit })
    function line(s, e, col = ink, dash = false, mm = 0.18) {
      page.drawLine({
        start: pt(s),
        end: pt(e),
        thickness: unit * mm,
        color: col,
        ...(dash ? { dashArray: [3, 2] } : {}),
      })
    }
    function label(text, x, y, size = 8, f = font, col = ink) {
      page.drawText(text, { ...pt([x, y]), size, font: f, color: col })
    }
    label('FOLDWELL', 9, 11, 11, bold, rust)
    label(p.paper + '  /  ' + (i + 1) + ' of ' + p.sheets.length, 39, 11, 8, bold)
    label(
      (p.scale === 1 ? '100%' : 'x' + p.scale.toFixed(4)) +
        '   ' +
        p.inside.map((a) => +a.toFixed(2)).join(' x ') +
        ' mm',
      pw - 69,
      11,
      8,
      bold,
    )
    if (p.groups) {
      label(
        'Set of ' +
          p.groups.length +
          '    /    ' +
          p.total +
          ' items    /    ' +
          p.slots +
          ' places per case',
        9,
        15,
        7,
        font,
        muted,
      )
    }
    for (const part of artwork(p, i)) {
      for (const tab of part.tabs) {
        // A light dot fill identifies adhesive areas without adding tool paths.
        for (let u = 0.12; u < 0.99; u += 0.13)
          for (let v = 0.17; v < 0.99; v += 0.19) {
            const lerp = (a, b, t) => a.map((x, i) => x + t * (b[i] - x))
            const a = lerp(lerp(tab[0], tab[1], u), lerp(tab[3], tab[2], u), v)
            page.drawCircle({ ...pt(a), size: 0.38, color: rust })
          }
      }
      part.outline.forEach((a, j, s) => line(a, s[(j + 1) % s.length]))
      part.folds.forEach(([a, b]) => line(a, b, blue, true))
      if (part.tag) {
        if (ranges) {
          const {
            key,
            start,
            end,
            center: [x, y],
            w,
            h,
          } = part.tag
          const line1 = key + '  ' + part.name,
            line2 = start + '-' + end
          const size = Math.min(
            10,
            (h * unit) / 4,
            ((w - 2.8) * unit) /
              Math.max(bold.widthOfTextAtSize(line1, 1), font.widthOfTextAtSize(line2, 1)),
          )
          if (size < 5) throw RangeError('The label needs a larger panel.')
          label(
            line1,
            x - bold.widthOfTextAtSize(line1, size) / 2 / unit,
            y - (0.28 * size) / unit,
            size,
            bold,
            muted,
          )
          label(
            line2,
            x - font.widthOfTextAtSize(line2, size) / 2 / unit,
            y + (1.03 * size) / unit,
            size,
            font,
            muted,
          )
        }
        continue
      }
      const w = font.widthOfTextAtSize(part.name, 6)
      if (
        !part.folds.some(
          ([a, b]) => Math.abs(a[0] - part.center[0]) < 3 && Math.abs(b[0] - part.center[0]) < 3,
        )
      )
        label(part.name, part.center[0] - w / unit / 2, part.center[1] + 1, 6, font, muted)
    }
    const y = ph - 10
    line([9, y], [9 + 50 * p.scale, y], ink, false, 0.3)
    for (let j = 0; j <= 50; j += 5)
      line([9 + j * p.scale, y], [9 + j * p.scale, y - (j % 10 ? 1 : 2)])
    label('Check 50 mm', 9, y - 3.3, 7)
    label('Cut solid lines. Score blue dashes.', 65, y - 3, 7, bold)
    label('Glue dotted tabs. Print at actual size.', 65, y + 0.7, 7)
  }
  return await doc.save()
}
