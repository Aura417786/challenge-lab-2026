import { rangeOfSets } from './sets.mjs'
import { depth } from './stack.mjs'
import { trial } from './proof.mjs'
import { tiles } from './tiles.mjs'
import { plan } from './paper.mjs'
// A small inspectable on-device intent model. Positive examples were authored for this studio.
const examples = {
  tray: [
    'open top tray',
    'leave it open',
    'a shallow catchall tray',
    'sort small screws into bins',
    'desk organizer',
    'somewhere to put loose parts',
    'no lid',
    'parts tray',
    'uncovered box',
    'organiser for coins',
    'open bin for beads',
    'trinket dish',
    'open top',
    'key dish',
    '敞口托盘',
    '收纳盘',
  ],
  sleeve: [
    'sliding drawer sleeve',
    'a sliding case',
    'matchbox with sliding cover',
    'slide out a deck of cards',
    'a slipcase',
    'card sleeve',
    'sleeve around the tray',
    'pull out drawer',
    'match box',
    'slide my playing cards out of a case',
    'slip cover',
    'slider',
    '抽屉盒',
    '火柴盒',
  ],
  lid: [
    'lidded gift box',
    'a lid on top',
    'lift off lid',
    'closed box',
    'two piece box',
    'gift packaging',
    'present box with a cover',
    'two-piece case',
    'box for a birthday gift',
    'lid',
    'keepsake gift',
    'candy gift carton',
    '带盖盒',
    '礼盒',
  ],
}
const grams = (text) => {
  const g = new Map()
  for (const s of text.toLowerCase().match(/[\p{L}]+/gu) || []) {
    const word = ' ' + s + ' '
    g.set('*' + s, 2.6)
    for (let i = 0; i + 2 < word.length; i++) g.set(word.slice(i, i + 3), 1)
  }
  return g
}
const corpus = Object.entries(examples).flatMap(([label, rows]) =>
  rows.map((t) => ({ label, feat: grams(t) })),
)
const df = new Map()
for (const { feat } of corpus) for (const key of feat.keys()) df.set(key, (df.get(key) || 0) + 1)
function vectorize(feat) {
  const vec = new Map()
  let len = 0
  for (const [k, v] of feat)
    if (df.has(k)) {
      const w = v * (1 + Math.log((corpus.length + 1) / (df.get(k) + 1)))
      vec.set(k, w)
      len += w * w
    }
  for (const [k, v] of vec) vec.set(k, v / Math.sqrt(len))
  return vec
}
const train = corpus.map((t) => ({ ...t, vec: vectorize(t.feat) }))
function classify(text) {
  const q = vectorize(grams(text))
  const scores = { tray: [], sleeve: [], lid: [] }
  for (const { label, vec } of train) {
    let sim = 0
    for (const [k, x] of q) sim += x * (vec.get(k) || 0)
    scores[label].push(sim)
  }
  const ranked = Object.entries(scores)
    .map(([s, x]) => {
      const [a, b, c] = x.sort((a, b) => b - a)
      return [s, 0.68 * a + 0.22 * b + 0.1 * c]
    })
    .sort((a, b) => b[1] - a[1])
  const unsure = ranked[0][1] < 0.22 || ranked[0][1] - ranked[1][1] < 0.038
  return { style: unsure ? 'tray' : ranked[0][0], unsure }
}
const unit = String.raw`(?:millimet(?:er|re)s?|centimet(?:er|re)s?|mm|cm|inches|inch|in)(?:\b|(?=x\d))|"|″|毫米|厘米`
const token = String.raw`(\d+(?:\.\d+)?)(?:\s*(${unit}))?`
const times = String.raw`\s*(?:[x×*]|by)\s*`
const prefix = String.raw`(?:^|[^0-9.,/+\-−])`
const end = String.raw`(?![\d/]|[.]\d)`
const exp = new RegExp(prefix + token + times + token + times + token + end, 'iu')
const pair = new RegExp(prefix + token + times + token + end, 'iu')
const kind = String.raw`(?:cards?|photos?|sheets?|prints?|postcards?|tiles?)\b`
const target = new RegExp(prefix + '(\\d+)\\s+(' + kind + ')', 'iu')
const pile = new RegExp(
  prefix +
    '(\\d+)\\s+(' +
    kind +
    ')\\s+(?:measures?|are|is|stack to|come to)\\s+(\\d+(?:\\.\\d+)?)\\s*(' +
    unit +
    ')' +
    end,
  'iu',
)
function mm(value, unit, den = 100) {
  const u = unit.toLowerCase()
  const scale = /^(?:mm|millim|毫米)/.test(u) ? 1 : /^(?:cm|centim|厘米)/.test(u) ? 10 : 25.4
  return Math.round(Number(value) * scale * den) / den
}
function askPile(text) {
  const sample = pile.exec(text)
  const description = sample ? text.slice(0, sample.index) : text
  const goal = target.exec(description),
    face = pair.exec(description)
  if (!sample && !goal) return null
  const hint = 'For a stack, try “Sleeve for 80 cards, 63 × 88 mm. 10 cards measure 3.2 mm.”'
  if (
    !sample ||
    !goal ||
    !face ||
    exp.test(description) ||
    !/^\s*(?:thick|tall|high)?\s*[.!]?\s*$/i.test(text.slice(sample.index + sample[0].length)) ||
    goal[2].toLowerCase().replace(/s$/, '') !== sample[2].toLowerCase().replace(/s$/, '')
  )
    throw Error(hint)
  const [, a, u, b, v] = face
  if (!v && !u) throw Error(hint)
  const tail = description.slice(face.index + face[0].length)
  if (pair.test(tail) || /^\s*(?:[x×*]|by)\s*\d|^[a-z]+/i.test(tail)) throw Error(hint)
  const stack = { count: +goal[1], sample: +sample[1], height: mm(sample[3], sample[4], 1000) }
  const dims = [mm(a, u || v), mm(b, v || u), depth(stack)]
  const brief = description.replace(pair, ' ' + dims.join(' x ') + ' mm ')
  return { stack, brief }
}

export function infer(text) {
  if (
    /\d\s*[/⁄]\s*\d|\d,\d|[¼½¾⅛⅜⅝⅞]|\d\s*(?:feet|ft|yards?|yds?|met(?:er|re)s?|[kpμµnu]?m\b|microns?|micromet(?:er|re)s?|millilitres?|pts?|tiles?\s+wide|pixels?|px|mm\d+|cm\d+|in\d+|['′])(?:\W|$)/iu.test(
      text,
    )
  )
    throw Error('Use decimal points and mm, cm or inches. Please check all three values.')
  text = text.replace(/([^\d]),(?=\d)/g, '$1, ')
  const pileRequest = pile.test(text) || !exp.test(text) ? askPile(text) : null
  if (pileRequest) text = pileRequest.brief
  const match = exp.exec(text)
  if (match) {
    const tail = text.slice(match.index + match[0].length)
    if (
      exp.test(tail) ||
      /^\s*(?:thick|long|tall|high)\s*(?:[x×*]|by)\s*\d/i.test(tail) ||
      /^\s*(?:[x×*]|by)\s*\d|^\s*[-+]\s*\d|^[a-z]+/i.test(tail)
    )
      throw Error('Give just one width, length and height with standard units.')
  }

  if (!match) throw Error('Include three dimensions, e.g. 65 × 92 × 18 mm. Use decimal values.')
  const [, a, u, b, v, c, w] = match
  const common = w || v || u || 'mm'
  const mode = /\b(?:without (?:a |the )?lid|no lid|no cover|uncovered|lidless)\b/i.test(text)
    ? { style: 'tray', unsure: false }
    : classify(
        text
          .replace(exp, ' ')
          .replace(/\b(?:on|paper|a[345]|letter|for|a|with|an|to|x|mm|cm|by|inches)\b/gi, ' '),
      )
  const obj = {
    ...mode,
    stack: pileRequest?.stack || null,
    x: mm(a, u || v || common),
    y: mm(b, v || u || common),
    z: mm(c, w || v || u || common),
    gap: 1,
    stock: 0.25,
    paper:
      text.match(/\ba[345]\b/i)?.[0].toUpperCase() || (/\bletter\b/i.test(text) ? 'Letter' : 'A4'),
  }
  try {
    plan(obj)
  } catch {
    throw Error('The base needs at least 15 × 15 mm and the depth at least 5 mm. Maximum 1 m.')
  }
  return obj
}
export function program(v) {
  const p = plan(v)
  const fit = { sleeve: 'SlideFit', lid: 'LidFit', tray: 'OpenFit' }[v.style]
  const items = ['measure', 'clearance', 'stock', 'paper', 'output', 'proof', 'gauge']
  if (v.stack) {
    if (depth(v.stack) !== v.z) throw Error('Please check the sample height.')
    items.splice(1, 0, 'stack')
  }
  const set = rangeOfSets(v)
  if (set) items.splice(items.indexOf(p.blocked ? 'stack' : 'output') + 1, 0, 'series')
  if (p.blocked) items.push('repair')
  const book = tiles(p)
  if (book) items.push('master')
  return [
    'root = Workbench([' + items.join(', ') + '])',
    'measure = Size(' + [v.x, v.y, v.z].join(', ') + ')',
    ...(v.stack
      ? ['stack = Stack(' + [v.stack.count, v.stack.sample, v.stack.height].join(', ') + ')']
      : []),
    'clearance = ' + fit + '(' + v.gap + ')',
    'stock = Cardstock(' + v.stock + ')',
    'paper = Paper("' + v.paper + '")',
    'output = Output(' + p.sheets.length + ')',
    ...(set ? ['series = CaseSet(' + [set.total, set.first, set.last].join(', ') + ')'] : []),
    'proof = FitProof(' + trial(p).strips.length + ')',
    'gauge = Gauge(' + p.calibration + ')',
    ...(p.blocked ? ['repair = Refit("' + v.style + '")'] : []),
    ...(book ? ['master = TiledMaster(' + book.pages.length + ')'] : []),
  ].join('\n')
}
