import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { plan, sheets } from '../src/paper.mjs'
import { trial, reading, proofPdf } from '../src/proof.mjs'
import { program } from '../src/interpret.mjs'

const v = {
  x: 63,
  y: 88,
  z: 32,
  gap: 1,
  stock: 0.25,
  calibration: 50,
  paper: 'A4',
  style: 'sleeve',
}
const close = (x, y) => assert(Math.abs(x - y) < 1e-6, [x, y])
test('A full-size transverse and longitudinal section can be cut before using a whole sheet of card', () => {
  const z = trial(plan(v))
  assert.deepEqual(
    z.strips.map((s) => [s.id, s.span, s.depth, s.h]),
    [
      ['A', 65, 33, 131],
      ['B', 90, 33, 156],
    ],
  )
  assert.equal(z.square.mm, 50)
  assert.equal(z.check.mm, 50)
  assert.match(program(v), /FitProof\(2\)/)
  assert.equal(trial(plan({ ...v, paper: 'A5' })).strips.length, 2)
  const half = { ...v, paper: 'A5', y: 140 }
  assert.deepEqual(
    trial(plan(half)).strips.map((s) => s.id),
    ['A'],
  )
  assert.match(program(half), /FitProof\(1\)/)
  const large = { ...v, x: 390, y: 500, z: 400 }
  assert.match(program(large), /FitProof\(0\)/)
  assert.equal(trial(plan(large)).strips.length, 0)
})
test('Unscaled gauge and compensated verification mark stay distinct on every export', () => {
  const a = trial(plan({ ...v, calibration: 47.5 }))
  close(a.square.mm, 50)
  close(a.check.mm * 0.95, 50)
  for (const row of a.strips) {
    close(row.w * 0.95, 14)
    close(row.h * 0.95, row.span + 2 * row.depth)
    close(row.scores[0] * 0.95, row.depth)
    close((row.scores[1] - row.scores[0]) * 0.95, row.span)
    close((row.h - row.scores[1]) * 0.95, row.depth)
  }
})
test('Two readings are required and uneven scaling must never give a one-click correction', () => {
  const p = plan(v)
  for (const a of [
    '',
    ' ',
    null,
    undefined,
    'not a number',
    49.98,
    44.9,
    55.1,
    Infinity,
    '0x32',
    [],
    true,
  ]) {
    assert.equal(reading(p, a, 50).allow, false)
    assert.equal(reading(p, 50, a).allow, false)
  }
  assert.equal(reading(p, 47.5, 50).status, 'uneven')
  assert.equal(reading(p, 47.5, 50).allow, false)
  assert.equal(reading(p, '47.5', '47.5').recommend, 47.5)
  assert.equal(reading(p, '47.5', '47.5').allow, true)
  assert.equal(reading(p, 50, 50).status, 'aligned')
  assert.equal(reading(p, 50, 50).allow, false)
  assert.equal(reading(plan({ ...v, calibration: 47.5 }), 47.5, 47.5).status, 'aligned')
  assert.equal(reading(plan({ ...v, calibration: 47.5 }), 50, 50).recommend, 50)
  assert.equal(reading(p, 49.8, 50.1).status, 'uneven')
  assert.equal(reading(p, 48.1, 48.3).recommend, 48.2)
  assert.equal(reading(p, 48.2, 48.3).recommend, 48.3)
})
test('A proof never crops a strip, clips a gauge or changes a design', async () => {
  let seed = 8303
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let count = 0,
    partial = 0
  for (let i = 0; i < 4000; i++) {
    const cfg = {
      ...v,
      x: 15 + rng() * 300,
      y: 15 + rng() * 288,
      z: 5 + rng() * 97,
      gap: rng() * 8,
      calibration: 45 + 10 * rng(),
      paper: Object.keys(sheets)[i % 4],
    }
    const p = plan(cfg),
      snapshot = JSON.stringify(p)
    const a = trial(p)
    assert.equal(snapshot, JSON.stringify(p))
    const expected = p.inside
      .slice(0, 2)
      .filter((x) => (x + 2 * p.inside[2]) * p.scale <= p.ph - 45 + 1e-8)
    assert.deepEqual(
      a.strips.map((s) => s.span),
      expected,
    )
    for (const s of a.strips) {
      assert(s.x >= 9 && s.x + s.w <= 52 && s.y >= 28 && s.y + s.h <= p.ph - 12 + 0.001)
      assert(s.scores[0] > 0 && s.scores[1] < s.h)
      count++
    }
    if (a.strips.length === 1) partial++
    if (a.strips.length === 2) assert(a.strips[0].x + a.strips[0].w + 3 < a.strips[1].x)
    for (const piece of [a.square, a.check])
      assert(
        piece.x >= 55 &&
          piece.x + piece.mm <= p.pw - 9 + 0.001 &&
          piece.y > 20 &&
          piece.y + piece.mm < p.ph - 9,
      )
    if (i < 8) {
      const doc = await PDFDocument.load(await proofPdf(p))
      assert.equal(doc.getPageCount(), 1)
      const page = doc.getPage(0)
      close((page.getWidth() * 25.4) / 72, p.pw)
      close((page.getHeight() * 25.4) / 72, p.ph)
      assert(!doc.getAuthor())
    }
  }
  assert(partial > 200 && count > 1200)
  console.log('Proof strips', count, 'one-strip sheets', partial)
})

test('A long hand-marking recipe stays on each supported page at either scale limit', async () => {
  for (const paper of Object.keys(sheets)) {
    for (const calibration of [45, 55]) {
      const doc = await PDFDocument.load(
        await proofPdf(
          plan({ ...v, x: 999.999, y: 999.997, z: 999.999, gap: 7.999, calibration, paper }),
        ),
      )
      assert.equal(doc.getPageCount(), 1)
    }
  }
})
