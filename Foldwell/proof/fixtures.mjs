// Emit thirteen regression examples in a fresh, local directory.
import { mkdir, writeFile } from 'node:fs/promises'
import { plan } from '../src/paper.mjs'
import { pdfBytes } from '../src/output.mjs'
import { tilePDF } from '../src/tiles.mjs'
import { proofPdf } from '../src/proof.mjs'
const photo = { x: 84, y: 120, z: 28, style: 'sleeve', paper: 'A4' }
const deck = { x: 63, y: 88, z: 32, style: 'sleeve', paper: 'A4' }
const jobs = [
  ['trial-100', deck, proofPdf],
  ['trial-100-corrected', { ...deck, calibration: 47.5 }, proofPdf],
  ['trial-a5', { ...deck, paper: 'A5' }, proofPdf],
  ['trial-width', { x: 63, y: 140, z: 32, paper: 'A5' }, proofPdf],
  ['trial-length', { x: 140, y: 58, z: 35, paper: 'A5' }, proofPdf],
  ['trial-oversize', { x: 400, y: 500, z: 400, paper: 'A3', style: 'lid' }, proofPdf],
  ['stack-a4', deck, pdfBytes],
  ['stack-a4-corrected', { ...deck, calibration: 47.5 }, pdfBytes],
  ['stack-on-A5', { ...deck, paper: 'A5' }, tilePDF],
  ['normal', photo, pdfBytes],
  ['corrected', { ...photo, calibration: 47.5 }, pdfBytes],
  ['trace-five', { ...photo, paper: 'A5' }, tilePDF],
  ['gift-master', { x: 175, y: 218, z: 54, style: 'lid', paper: 'A4', calibration: 47.5 }, tilePDF],
]
const folder = process.argv[2] || 'proof-pdfs'
await mkdir(folder)
for (const [key, spec, writer] of jobs) {
  await writeFile(folder + '/' + key + '.pdf', await writer(plan(spec)), { flag: 'wx' })
}
console.log('Created', jobs.length, 'proofs in', folder)
