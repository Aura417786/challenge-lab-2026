// All drawing units are millimetres. The same vertices feed the viewer and exports.
export const sheets = { A4: [210, 297], Letter: [215.9, 279.4], A3: [297, 420], A5: [148, 210] }
const round = (n) => Math.round(n * 1000) / 1000
export function plan({
  x,
  y,
  z,
  gap = 1,
  paper = 'A4',
  style = 'tray',
  stock = 0.25,
  calibration = 50,
}) {
  if (!Number.isFinite(calibration) || calibration < 45 || calibration > 55)
    throw new RangeError('Expected a measured test line between 45 and 55 mm.')
  const scale = 50 / calibration
  if (
    ![x, y, z, gap, stock].every(Number.isFinite) ||
    x < 15 ||
    y < 15 ||
    z < 5 ||
    gap < 0 ||
    gap > 8 ||
    stock < 0.1 ||
    stock > 1 ||
    Math.max(x, y, z) > 1000 ||
    !Object.hasOwn(sheets, paper) ||
    !['tray', 'lid', 'sleeve'].includes(style)
  )
    throw new RangeError('Check the object measurements, stock and paper.')
  const inside = [round(x + 2 * gap), round(y + 2 * gap), round(z + gap)]
  const parts = [tray('Base', ...inside)]
  const [a, b, c] = inside
  // Tabs glue on the outside. Allow for two layers per end plus sliding slack.
  const ease = round(4 * stock + 1.2)
  if (style === 'lid')
    parts.push(tray('Lid', round(a + ease), round(b + ease), round(Math.max(5, c * 0.62))))
  if (style === 'sleeve') {
    const f = round(a + ease),
      t = round(c + 2 * stock + 1.2),
      l = b,
      L = round(2 * (f + t)),
      W = L + 10
    const outline = [
      [0, 0],
      [L, 0],
      [W, 2],
      [W, l - 2],
      [L, l],
      [0, l],
    ]
    parts.push({
      name: 'Sleeve',
      size: [f, b, t],
      outline,
      tabs: [outline.slice(1, 5)],
      folds: [f, f + t, 2 * f + t, L].map((u) => [u, 0, u, l]),
      w: W,
      h: l,
    })
  }
  // Only change print coordinates. The object and 3D model stay in physical units.
  for (const part of parts) {
    part.w *= scale
    part.h *= scale
    const xy = (row) => row.map((q) => q * scale)
    part.outline = part.outline.map(xy)
    part.folds = part.folds.map(xy)
    part.tabs = part.tabs.map((tab) => tab.map(xy))
  }
  const [pw, ph] = sheets[paper]
  const packed = pack(parts, pw, ph)
  return {
    inside,
    parts,
    sheets: packed,
    blocked: packed.length === 0,
    pw,
    ph,
    paper,
    scale,
    calibration,
  }
}

function tray(name, w, h, d) {
  const r = d + w,
    b = d + h,
    W = r + d,
    H = b + d
  const k = Math.min(d * 0.65, w * 0.39),
    u = Math.min(d * 0.19, 2)
  const outline = [
    [0, d],
    [u, d - k],
    [d - u, d - k],
    [d, d],
    [d, 0],
    [r, 0],
    [r, d],
    [r + u, d - k],
    [W - u, d - k],
    [W, d],
    [W, b],
    [W - u, b + k],
    [r + u, b + k],
    [r, b],
    [r, H],
    [d, H],
    [d, b],
    [d - u, b + k],
    [u, b + k],
    [0, b],
  ]
  const folds = [
    [0, d, W, d],
    [0, b, W, b],
    [d, d, d, b],
    [r, d, r, b],
  ]
  return {
    name,
    outline,
    folds,
    w: round(W),
    h: round(H),
    tabs: [0, 6, 10, 16].map((i) => outline.slice(i, i + 4)),
    size: [w, h, d],
  }
}

function pack(parts, w, h) {
  // Search both orientations and both guillotine cuts before using a second page.
  const result = []
  if (parts.length === 2) {
    const possible = []
    for (let mask = 0; mask < 4; mask++)
      for (const vertical of [true, false]) {
        const rects = parts.map((part, i) => {
          const rot = !!(mask & (1 << i))
          return { part, rot, u: rot ? part.h : part.w, v: rot ? part.w : part.h }
        })
        const [p, q] = rects
        const W = vertical ? Math.max(p.u, q.u) : p.u + q.u + 6
        const H = vertical ? p.v + q.v + 6 : Math.max(p.v, q.v)
        if (W > w - 18 || H > h - 36) continue
        const row = rects.map(({ part, rot, u, v }, i) => ({
          part,
          rot,
          x: vertical ? (w - u) / 2 : (w - W) / 2 + i * (p.u + 6),
          y: vertical ? (h - H) / 2 + i * (p.v + 6) : (h - v) / 2,
        }))
        possible.push({ row, cost: W * H + mask * 0.0001 })
      }
    if (possible.length) return [possible.sort((a, b) => a.cost - b.cost)[0].row]
  }
  for (const part of parts) {
    const rot = part.w > w - 18 || part.h > h - 36
    const [u, v] = rot ? [part.h, part.w] : [part.w, part.h]
    if (u > w - 18 || v > h - 36) return []
    result.push([{ part, rot, x: (w - u) / 2, y: (h - v) / 2 }])
  }
  return result
}
