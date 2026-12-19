import { mkdir, writeFile } from 'node:fs/promises'
import { caseSet } from '../src/sets.mjs'
import { pdfBytes } from '../src/output.mjs'
const deck = {
  x: 63,
  y: 88,
  z: 32,
  paper: 'A5',
  style: 'sleeve',
  stack: { count: 100, sample: 10, height: 3.2 },
}
const specs = [
  ['three', deck, 3],
  ['four', deck, 4],
  ['plain', deck, 4],
  ['calibrated', { ...deck, calibration: 47.5 }, 5],
  [
    'photo',
    {
      x: 40,
      y: 50,
      z: 120,
      paper: 'A4',
      style: 'lid',
      stack: { count: 240, sample: 10, height: 5 },
    },
    4,
  ],
  [
    'tray',
    {
      x: 15,
      y: 15,
      z: 72,
      paper: 'A3',
      style: 'tray',
      stack: { count: 144, sample: 10, height: 5 },
    },
    12,
  ],
]
const out = process.argv[2] || 'set-samples'
await mkdir(out, { recursive: false })
for (const [name, spec, n] of specs) {
  const p = caseSet(spec, n)
  await writeFile(out + '/' + name + '.pdf', await pdfBytes(p, { ranges: name !== 'plain' }), {
    flag: 'wx',
  })
  console.log(name, n, p.sheets.length)
}
