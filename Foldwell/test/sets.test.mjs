import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { infer, program } from '../src/interpret.mjs'
import { caseSet, rangeOfSets, nestCopies } from '../src/sets.mjs'
import { pdfBytes, artwork } from '../src/output.mjs'
import { withCount, depth } from '../src/stack.mjs'
const demo = infer('A sliding sleeve on A5 for 100 cards, 63 x 88 mm. 10 cards measure 3.2 mm.')
test('An A5 printer can keep all 100 cards across three interchangeable cases', async () => {
  const original = structuredClone(demo)
  const range = rangeOfSets(demo)
  assert.deepEqual([range.fit, range.first, range.last], [37, 3, 6])
  assert.match(program(demo), /CaseSet\(100, 3, 6\)/)
  const p = caseSet(demo)
  assert.deepEqual(demo, original)
  assert.deepEqual(
    p.groups.map((g) => [g.key, g.start, g.end]),
    [
      ['A', 1, 34],
      ['B', 35, 67],
      ['C', 68, 100],
    ],
  )
  assert.equal(p.slots, 34)
  assert.equal(p.spare, 2)
  assert.equal(p.inside[2], 11.88)
  assert.equal(p.sheets.length, 6)
  assert.equal(new Set(p.sheets.flat().map((s) => s.part)).size, 6)
  for (const group of p.groups) assert.equal(group.pages.length, 2)
  const bytes = await pdfBytes(p)
  const doc = await PDFDocument.load(bytes)
  assert.equal(doc.getPageCount(), 6)
  assert.ok(Math.abs((doc.getPage(0).getWidth() * 25.4) / 72 - 148) < 1e-5)
  const by4 = caseSet(demo, 4)
  assert.equal(
    by4.groups.every((g) => g.count === 25),
    true,
  )
  assert.equal(by4.slots, 25)
  assert.equal(by4.sheets.length, 6)
  assert.equal(by4.saved, 2)
  assert.equal(by4.spare, 0)
})
test('Offer the control only for valid measured groups, without reinterpreting a height', () => {
  for (const v of [
    infer('A tray 62 x 90 x 7 mm'),
    { ...demo, x: 400 },
    withCount(demo, 30),
    withCount(demo, 900),
  ]) {
    assert.equal(rangeOfSets(v), null)
    assert.doesNotMatch(program(v), /CaseSet\(/)
    assert.throws(() => caseSet(v))
  }
  for (const n of [0, 2, 2.99, NaN, Infinity, 7, 13]) assert.throws(() => caseSet(demo, n))
  assert.throws(() => caseSet({ ...demo, z: 4 }))
  assert.equal(caseSet({ ...demo, paper: 'A4' }).groups.length, 2)
})
test('Each original ordinal has exactly one place and each net has the right mate', () => {
  let checked = 0,
    placements = 0
  for (const paper of ['A5', 'Letter', 'A4', 'A3'])
    for (const style of ['tray', 'lid', 'sleeve'])
      for (const calibration of [45, 47.5, 50, 55])
        for (const [x, y, n] of [
          [15, 15, 48],
          [53, 62, 168],
          [63, 88, 100],
          [127, 170, 815],
          [96, 60, 250],
        ]) {
          const spec = withCount({ ...demo, paper, style, calibration, x, y }, n)
          const range = rangeOfSets(spec)
          if (!range) continue
          for (const k of new Set([range.first, range.last])) {
            const p = caseSet(spec, k)
            const counts = p.groups.map((g) => g.count)
            assert.equal(
              counts.reduce((a, b) => a + b),
              n,
            )
            assert.ok(Math.max(...counts) - Math.min(...counts) <= 1)
            assert.equal(p.slots, Math.max(...counts))
            assert.equal(
              p.inside[2],
              Math.round((depth({ ...spec.stack, count: p.slots }) + spec.gap) * 1000) / 1000,
            )
            assert.equal(p.scale, 50 / calibration)
            assert.equal(p.groups[k - 1].end, n)
            const tags = new Map()
            for (let i = 0; i < p.sheets.length; i++) {
              const row = p.sheets[i]
              assert.ok(row.length)
              const art = artwork(p, i)
              const rect = []
              for (let j = 0; j < row.length; j++) {
                const { part, rot, x, y } = row[j],
                  w = rot ? part.h : part.w,
                  h = rot ? part.w : part.h
                assert.ok(
                  x >= 9 - 1e-6 &&
                    y >= 18 - 1e-6 &&
                    x + w <= p.pw - 9 + 1e-6 &&
                    y + h <= p.ph - 18 + 1e-6,
                )
                for (const r of rect)
                  assert.ok(
                    x + w + 6 <= r.x + 1e-6 ||
                      y + h + 6 <= r.y + 1e-6 ||
                      r.x + r.w + 6 <= x + 1e-6 ||
                      r.y + r.h + 6 <= y + 1e-6,
                  )
                rect.push({ x, y, w, h })
                assert.equal(art[j].tag.key, part.tag.key)
                const g = p.groups.find((g) => g.key === part.tag.key)
                assert.ok(g.pages.includes(i + 1))
                const key = part.name + '-' + g.key
                tags.set(key, (tags.get(key) || 0) + 1)
                placements++
              }
            }
            assert.equal(tags.size, k * (style === 'tray' ? 1 : 2))
            assert.ok([...tags.values()].every((v) => v === 1))
            assert.ok(p.saved >= 0)
            checked++
          }
        }
  console.log({ checked, placements })
  assert.ok(checked >= 270)
})

// A deliberately separate oracle. Enumerate every binary slicing tree over
// labelled pieces. No domination pruning, page-content DP or symmetry by type.
function brute(tiles, w, h) {
  const m = tiles.length,
    memo = new Map(),
    books = new Map()
  function layouts(mask) {
    if (memo.has(mask)) return memo.get(mask)
    let r = []
    const put = (x, y) => {
      if (x <= w && y <= h) r.push([x, y])
    }
    if ((mask & (mask - 1)) === 0) {
      const { w: x, h: y } = tiles[Math.log2(mask)]
      put(x, y)
      put(y, x)
    } else {
      for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
        if (!(sub & (mask & -mask))) continue
        for (const [x, y] of layouts(sub))
          for (const [xx, yy] of layouts(sub ^ mask)) {
            put(x + xx + 6, Math.max(y, yy))
            put(Math.max(x, xx), y + yy + 6)
          }
      }
    }
    r = [...new Set(r.map((row) => row.join(',')))].map((s) => s.split(',').map(Number))
    memo.set(mask, r)
    return r
  }
  function f(mask) {
    if (!mask) return 0
    if (books.has(mask)) return books.get(mask)
    if (layouts(mask).length > 0) return 1
    let n = Infinity
    for (let s = (mask - 1) & mask; s > 0; s = (s - 1) & mask)
      if (s & (mask & -mask) && layouts(s).length) n = Math.min(n, 1 + f(mask ^ s))
    books.set(mask, n)
    return n
  }
  return f((1 << m) - 1)
}

test('The sheet count agrees with exhaustive partitions of up to eight labelled parts', () => {
  let seed = 77899231
  const pick = (k) => ((seed = (1664525 * seed + 1013904223) >>> 0) >>> 5) % k
  let joined = 0,
    impossible = 0
  for (let t = 0; t < 320; t++) {
    const parts = Array.from({ length: t % 3 === 0 ? 1 : 2 }, () => ({
      w: 13 + pick(90),
      h: 17 + pick(89),
    }))
    const copies = (t % 4) + 1,
      w = 64 + pick(112),
      h = 78 + pick(137)
    const v = brute(Array.from({ length: copies }, () => parts).flat(), w, h)
    if (!Number.isFinite(v)) {
      assert.throws(() => nestCopies(parts, w + 18, h + 36, copies))
      impossible++
    } else {
      assert.equal(nestCopies(parts, w + 18, h + 36, copies).length, v)
      if (v < copies * parts.length) joined++
    }
  }
  assert.ok(joined > 130 && impossible > 0)
  console.log({ joined, impossible })
})
test('A six millimetre gutter fits at the boundary and moving past it costs a page', () => {
  assert.equal(nestCopies([{ w: 42, h: 60 }], 108, 96, 2).length, 1)
  assert.equal(nestCopies([{ w: 42.001, h: 60 }], 108, 96, 2).length, 2)
  for (const n of [-1, 1.5, 13]) assert.throws(() => nestCopies([{ w: 42, h: 60 }], 120, 160, n))
  assert.throws(() => nestCopies([{ w: 42, h: NaN }], 120, 160, 1))
})
