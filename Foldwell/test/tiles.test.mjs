import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { plan, sheets } from '../src/paper.mjs'
import { tiles, clipLine, fragments, tilePDF } from '../src/tiles.mjs'
import { program } from '../src/interpret.mjs'

const check = (a, b, delta = 1e-6) => assert.ok(Math.abs(a - b) < delta, a + ' vs ' + b)
const sample = { x: 84, y: 120, z: 28, paper: 'A5', style: 'sleeve' }
test('Profiles appear only after normal packing fails', async () => {
  const work = plan(sample)
  assert.ok(work.blocked)
  const book = tiles(work)
  assert.equal(book.pages.length, 5)
  assert.deepEqual(
    book.parts.map((p) => p.name),
    ['Base', 'Sleeve'],
  )
  assert.match(program(sample), /TiledMaster\(5\)/)
  assert.doesNotMatch(program({ ...sample, paper: 'A4' }), /TiledMaster/)
  const pdf = await PDFDocument.load(await tilePDF(work))
  assert.equal(pdf.getPageCount(), 5)
  for (const p of pdf.getPages()) {
    check((p.getWidth() / 72) * 25.4, 148)
    check((p.getHeight() / 72) * 25.4, 210)
  }
  assert.equal(tiles(plan({ ...sample, paper: 'A4' })), null)
  assert.equal(tiles(plan({ ...sample, x: 1000, y: 1000, z: 900 })), null)
  await assert.rejects(tilePDF(plan({ ...sample, x: 1000, y: 1000, z: 900 })))
})
test('An isolated point is not a cut stroke', () => {
  const box = [0, 0, 10, 10]
  assert.equal(clipLine([0, -1], [0, 0], box), null)
  assert.equal(clipLine([4, 4], [4, 4], box), null)
  assert.equal(clipLine([-1, 0], [-1, 4], box), null)
  assert.deepEqual(clipLine([-5, 7], [15, 7], box).points, [
    [0, 7],
    [10, 7],
  ])
  assert.deepEqual(clipLine([7, 15], [7, -5], box).points, [
    [7, 10],
    [7, 0],
  ])
  check(clipLine([-5, -5], [5, 5], box).start, Math.sqrt(50))
})
test('Trimmed fragments reconstruct all folds and cuts without page gaps or shrink', () => {
  let seed = 347041,
    eligible = 0,
    n = 0
  const rnd = () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 2400; i++) {
    const v = {
      x: 16 + 300 * rnd(),
      y: 34 + 320 * rnd(),
      z: 5 + 65 * rnd(),
      paper: Object.keys(sheets)[i % 4],
      style: ['tray', 'lid', 'sleeve'][i % 3],
      calibration: 45 + rnd() * 10,
    }
    const p = plan(v),
      book = tiles(p)
    if (!book) continue
    assert.ok(p.blocked && book.pages.length <= 12)
    eligible++
    const byId = new Map(book.pages.map((pg) => [pg.id, pg]))
    assert.equal(byId.size, book.pages.length)
    for (const part of book.parts) {
      const totals = part.lines.map(() => 0)
      const measure = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1])
      let area = 0
      for (const pg of part.pages) {
        const [x, y, w, h] = pg.trim
        area += w * h
        n++
        assert.ok(x >= 15.999 && x + w <= p.pw - 15.999 && y >= 22.999 && y + h <= p.ph - 22.999)
        if (pg.right) check(byId.get(pg.right).region[0], pg.region[2])
        if (pg.down) check(byId.get(pg.down).region[1], pg.region[3])
        for (const f of fragments(pg, 0)) {
          totals[f.index] += measure(f.points)
          for (const [u, v] of f.points)
            assert.ok(u >= x - 1e-6 && u <= x + w + 1e-6 && v >= y - 1e-6 && v <= y + h + 1e-6)
        }
        for (const f of fragments(pg, 3))
          for (const [u, v] of f.points)
            assert.ok(u >= 12.999 && u <= p.pw - 12.999 && v >= 19.999 && v <= p.ph - 19.999)
      }
      check(area, part.width * part.height, 0.002)
      part.lines.forEach((l, i) => check(totals[i], measure(l.points)))
    }
  }
  console.log('Rejoined', eligible, 'cases and', n, 'paper windows')
  assert.ok(eligible > 1200 && n > 3000)
})
