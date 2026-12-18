import test from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../src/paper.mjs'
test('A lid has space for the base and a small two-piece project shares a page', () => {
  const p = plan({ x: 52, y: 40, z: 15, gap: 1, style: 'lid', paper: 'A4' })
  assert.equal(p.parts.length, 2)
  assert.ok(p.parts[1].size[0] > p.inside[0] + 0.5)
  assert.equal(p.sheets.length, 1)
  assert.equal(p.sheets[0].length, 2)
})
test('A sleeve wraps four faces, a glue seam and a slide allowance', () => {
  const p = plan({ x: 50, y: 60, z: 15, gap: 1, style: 'sleeve' })
  assert.equal(p.parts[1].folds.length, 4)
  assert.ok(p.parts[1].w > 2 * 52 + 2 * 16 + 9)
})
test('Never silently shrink a large object, even after rotation', () => {
  const p = plan({ x: 195, y: 100, z: 10, gap: 1, paper: 'A4' })
  assert.ok(p.sheets[0][0].rot)
  assert.ok(plan({ x: 280, y: 241, z: 25, gap: 1, paper: 'A4' }).blocked)
  assert.throws(() => plan({ x: NaN, y: 40, z: 10, gap: 1 }))
})
