import test from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../src/paper.mjs'

test('A 6 by 9 cm card stack keeps the selected clearance and prints at actual size', () => {
  const p = plan({ x: 60, y: 90, z: 18, gap: 1, style: 'tray', paper: 'A4' })
  assert.deepEqual(p.inside, [62, 92, 19])
  assert.deepEqual(
    p.parts.map((i) => [i.w, i.h]),
    [[100, 130]],
  )
  assert.equal(p.sheets.length, 1)
  assert.equal(p.blocked, false)
})
