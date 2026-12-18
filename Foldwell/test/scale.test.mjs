import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, sheets } from '../src/paper.mjs'
import { artwork } from '../src/output.mjs'
test('A 47.5 mm test line calls for exactly 1/0.95 times as much paper', () => {
  const v = { x: 50, y: 60, z: 12, calibration: 47.5 }
  const p = plan(v)
  assert.ok(Math.abs(p.parts[0].w * 0.95 - 78) < 0.001)
  assert.ok(
    Math.abs(artwork(p, 0)[0].outline[5][0] - artwork(p, 0)[0].outline[4][0] - 52 / 0.95) < 1e-6,
  )
  assert.deepEqual(p.inside, [52, 62, 13])
  assert.throws(() => plan({ ...v, calibration: 30 }))
})
test('Scaling can change fit. Never force a compensated sheet through', () => {
  const v = { x: 166, y: 180, z: 11 }
  assert.equal(plan(v).blocked, false)
  assert.equal(plan({ ...v, calibration: 45 }).blocked, true)
})
test('Randomized geometric audit of printed polygons, clipping and collision', () => {
  let seed = 1769
  function rnd() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  let count = 0
  for (let i = 0; i < 4800; i++) {
    const p = plan({
      x: 16 + rnd() * 185,
      y: 19 + rnd() * 165,
      z: 5 + rnd() * 58,
      gap: 4 * rnd(),
      stock: 0.2 + 0.3 * rnd(),
      style: ['tray', 'lid', 'sleeve'][i % 3],
      paper: Object.keys(sheets)[i % 4],
      calibration: 45 + 10 * rnd(),
    })
    for (let j = 0; j < p.sheets.length; j++) {
      const bounds = artwork(p, j).map((piece) => {
        count++
        const xs = piece.outline.map((v) => v[0]),
          ys = piece.outline.map((v) => v[1])
        const r = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
        assert.ok(r[0] >= 8.99 && r[1] >= 17.99 && r[2] <= p.pw - 8.99 && r[3] <= p.ph - 17.99)
        return r
      })
      if (bounds.length === 2) {
        const [a, b] = bounds
        assert.ok(a[2] + 5.99 <= b[0] || a[3] + 5.99 <= b[1])
      }
    }
  }
  assert.ok(count > 2000)
  console.log('Validated printable panels', count)
})
