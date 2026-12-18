import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { vectorSheet, pdfBytes } from '../src/output.mjs'
import { plan } from '../src/paper.mjs'
test('Print geometry is shared between the SVG cutter file and physical PDF', async () => {
  const p = plan({ x: 58, y: 85, z: 17, style: 'sleeve' })
  assert.match(vectorSheet(p, 0), /width="210mm" height="297mm"/)
  assert.match(vectorSheet(p, 0), /id="score"/)
  const pdf = await PDFDocument.load(await pdfBytes(p))
  assert.equal(pdf.getPageCount(), p.sheets.length)
  assert.ok(Math.abs(pdf.getPage(0).getWidth() - 595.27559) < 1e-4)
})
test('No export for an unprintable layout', async () => {
  const big = plan({ x: 190, y: 300, z: 30 })
  assert.throws(() => vectorSheet(big, 0))
  await assert.rejects(pdfBytes(big))
})
