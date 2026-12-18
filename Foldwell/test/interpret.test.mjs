import test from 'node:test'
import assert from 'node:assert/strict'
import { infer, program } from '../src/interpret.mjs'
test('a request for a sliding case in mixed units renders a sleeve, not an open tray', () => {
  const v = infer('A sliding drawer for 2 x 3 inch x 16mm cards on Letter')
  assert.deepEqual([v.x, v.y, v.z, v.style, v.paper], [50.8, 76.2, 16, 'sleeve', 'Letter'])
  assert.match(program(v), /SlideFit\(/)
})
test('a lid request uses the fit checker and defaults to mm', () => {
  const v = infer('Lidded gift box 60 × 90 × 22')
  assert.equal(v.style, 'lid')
  assert.match(program(v), /LidFit\(/)
  assert.equal(v.z, 22)
})
test('the planner knows when to ask instead of inventing a measurement', () => {
  assert.throws(() => infer('gift sleeve 74x21'))
  assert.throws(() => infer('tray for 1 by 2 by 3 cm'))
  assert.throws(() => infer('tray -45 x 60 x 12 mm'))
  assert.equal(infer('open tray 4 by 6 by 1.5 cm').style, 'tray')
})
