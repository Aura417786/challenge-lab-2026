import test from 'node:test'
import assert from 'node:assert/strict'
import { infer } from '../src/interpret.mjs'
import { plan } from '../src/paper.mjs'
import { cutPlan, artwork } from '../src/output.mjs'
test('ambiguous measurement requests stay in the editor for confirmation', () => {
  for (const text of [
    '60 x 80 x 20,5 mm',
    '60 x 80 x 20 1/2 mm',
    '60 x 80 x 20 x 2 cm',
    '60 x 80 x 20 meters',
    '6 x 8 x 2 ft',
    '3/4 x 7 x 2 inches',
    '8 x 9 x 2cm and 10 x 11 x 2 cm',
    '12.3 x 80 x 20mm',
    '2 3/4 x 7 x 2 inches',
  ]) {
    assert.throws(() => infer(text), text)
  }
  assert.equal(infer('A box without a lid 60 x 80 x 20 mm').style, 'tray')
  assert.equal(infer('An open box,60x80x20mm').x, 60)
})
test('Cutter geometry is independent of printer compensation', () => {
  const v = { x: 60, y: 80, z: 18, calibration: 47.5 }
  const svg = cutPlan(v)
  assert.notEqual(svg.scale, plan(v).scale)
  const a = artwork(svg, 0)[0].outline
  assert.equal(a[5][0] - a[4][0], 62)
})
