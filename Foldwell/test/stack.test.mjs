import { test } from 'node:test'
import assert from 'node:assert/strict'
import { infer, program } from '../src/interpret.mjs'
import { plan } from '../src/paper.mjs'
import { capacity, depth, withCount, encodeDesign, loadDesign } from '../src/stack.mjs'

const brief = 'A sliding sleeve for 80 cards, 63 x 88 mm. 10 cards measure 3.2 mm.'
test('The measured sample drives a live count without inventing stock thickness', () => {
  const v = infer(brief)
  assert.deepEqual([v.style, v.x, v.y, v.z], ['sleeve', 63, 88, 25.6])
  assert.deepEqual(v.stack, { count: 80, sample: 10, height: 3.2 })
  assert.match(program(v), /Stack\(80, 10, 3\.2\)/)
  assert.equal(withCount(v, 123).z, 39.36)
  assert.equal(depth({ count: 101, sample: 7, height: 2.15 }), 31.03)
  assert.ok(plan(withCount(v, 123)).inside[2] === 40.36)
  assert.throws(() => withCount(v, 0))
  assert.throws(() => withCount(v, 2.5))
  assert.throws(() => depth({ ...v.stack, height: 0 }))
  assert.throws(() => program({ ...v, z: 25 }))
  const p = infer(
    'A lidded gift box for 44 photos 2.5 by 4 inches on Letter. A stack of 5 photos is 0.12 in thick.',
  )
  assert.deepEqual([p.style, p.x, p.y, p.z, p.paper], ['lid', 63.5, 101.6, 26.83, 'Letter'])
  for (const msg of [
    'Box for 80 cards 63 x 88 mm',
    'Box for 80 cards 63 x 88 mm. 0 cards measure 3 mm',
    'Sleeve for -80 cards, 63 x 88 mm. 10 cards are 3.2 mm',
    'Sleeve for 80 cards 63 x 88 mm. 10 cards are 3.2',
    'Sleeve for 80 cards 63 x 88 mm. 10 cards are 3.2 mm by 40 mm',
    'Sleeve for 80 cards 63 x 88 mm. 10 photos are 3.2 mm',
    'Sleeve for 80 cards 63 x 88 mm. 10 cards are 3.2 mm. 20 cards are 9 mm',
    'Sleeve for 80 cards 63 x 88 x 15 mm. 10 cards are 3.2 mm',
  ])
    assert.throws(() => infer(msg), msg)
})
test('Stack capacity is the largest count whose complete parts all fit the selected stock', () => {
  let tries = 0,
    fits = 0
  const v = infer(brief)
  for (const style of ['tray', 'lid', 'sleeve'])
    for (const paper of ['A5', 'A4', 'Letter', 'A3'])
      for (const x of [37, 63, 88, 156, 222])
        for (const calibration of [45, 50, 55]) {
          const spec = { ...v, style, paper, x, calibration }
          const { min, max, fit } = capacity(spec)
          let answer = 0
          for (let i = min; i <= Math.min(700, max); i++)
            if (!plan(withCount(spec, i)).blocked) answer = i
          assert.ok(answer < 700)
          assert.equal(fit, answer)
          assert.ok(plan(withCount(spec, max)).blocked)
          assert.throws(() => withCount(spec, max + 1))
          assert.throws(() => withCount(spec, min - 1))
          if (fit) fits++
          tries++
        }
  assert.ok(fits > 100 && fits < 180)
  console.log('Exhaustively cross-checked the last complete stack for', tries, 'layouts')
})
test('A link retains a sample and count but never transfers printer settings or arbitrary text', () => {
  const v = { ...infer(brief), calibration: 47.9 }
  const query = encodeDesign(v)
  assert.doesNotMatch(query, /calibration|47\.9|measure/)
  assert.deepEqual(loadDesign('#' + query), { ...v, calibration: 50, unsure: false })
  assert.throws(() => loadDesign(query.replace('z=25.6', 'z=25.61')))
  assert.throws(() => loadDesign(query.replace('sample=10', 'sample=-1')))
  assert.throws(() => loadDesign(query.replace('count=80', 'count=99.9')))
  const basic = infer('A slide case 84 x 120 x 28 mm')
  assert.equal(basic.stack, null)
  assert.equal(loadDesign(encodeDesign(basic)).z, 28)
  assert.doesNotMatch(program(basic), /Stack\(/)
})
test('Unit or number ambiguity cannot silently turn into millimetres', () => {
  assert.equal(infer('A sleeve 3inx4inx1in').z, 25.4)
  assert.equal(infer('60mmx8cmx25mm').y, 80)
  for (const suffix of [
    'mm2',
    'km',
    'pts',
    'yds',
    'mm thick x 3 cm',
    'microns',
    'pt',
    'millilitres',
    'in2',
  ])
    assert.throws(() => infer('7 cm x 8 cm x 20 ' + suffix), suffix)
  assert.throws(() => infer('A tray +60 x 80 x 30 mm'))
  assert.equal(infer('Slide case for 80 by 100 by 20 millimetres').z, 20)
  assert.equal(infer('Gift box 3 by 4 by 1 inches.').z, 25.4)
  assert.equal(infer('A cover for 5 by 6 by 2 centimetres').z, 20)
})
