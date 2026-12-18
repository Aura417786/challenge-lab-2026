import test from 'node:test'
import assert from 'node:assert/strict'
import { infer } from '../src/interpret.mjs'
test('Punctuation, paper names and ordinary prose cannot override the request', () => {
  for (const [text, style, paper] of [
    ['A gift box with a lid, 7 x 5 x 2 cm.', 'lid', 'A4'],
    ['60x80x20 tray', 'tray', 'A4'],
    ['60 x 90 x 20 with a lid', 'lid', 'A4'],
    ['A tray 60 x 80 x 20 mm on A5', 'tray', 'A5'],
    ['A5 newsletter holder 80 x 130 x 10 mm', null, 'A5'],
    ['Slide case 60x80x20 on Letter.', 'sleeve', 'Letter'],
    ['I want a tray 60 × 80 × 20.', 'tray', 'A4'],
  ]) {
    const v = infer(text)
    if (style) assert.equal(v.style, style, text)
    assert.equal(v.paper, paper, text)
  }
})
