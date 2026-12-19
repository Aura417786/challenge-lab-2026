import React, { useMemo, useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  PackageOpen,
  Minus,
  Plus,
  Download,
  ChevronLeft,
  ChevronRight,
  Layers,
  Link2,
} from 'lucide-react'
import { caseSet, rangeOfSets } from './sets.mjs'
import { artwork, pdfBytes } from './output.mjs'
import './sets.css'

export function initialSet(v) {
  const pairs = new URLSearchParams(location.hash.slice(1))
  if (!pairs.has('set')) return 0
  const k = Number(pairs.get('set'))
  const range = rangeOfSets(v)
  return range && Number.isInteger(k) && k >= range.first && k <= range.last ? k : 0
}
export function SetCard({ range, blocked, open }) {
  return (
    <button type="button" className={'setCard' + (blocked ? ' rescue' : '')} onClick={open}>
      <PackageOpen />
      <span>
        <strong>{blocked ? 'Keep all ' + range.total + ' items' : 'Make a set'}</strong>
        <small>
          {blocked
            ? 'Split across ' + range.first + ' cases · No joins'
            : 'Divide the stack into cases'}
        </small>
      </span>
      <ArrowRight />
    </button>
  )
}
const colors = ['#fbd3bf', '#b5dfda', '#f6dfa1', '#ccd8f5', '#e4d4eb', '#c9e3c2']
function color(k) {
  return colors[(k.charCodeAt(0) - 65) % colors.length]
}
function preview(p) {
  return p.sheets.findIndex((a) => a.length === Math.max(...p.sheets.map((r) => r.length)))
}
function Sheet({ p, index, ranges }) {
  const parts = artwork(p, index)
  const contents = parts.map((t) => t.tag.key + ' ' + t.name).join(' · ')
  return (
    <>
      <div className="setPaper">
        <svg
          role="img"
          aria-label={'Sheet ' + (index + 1) + ', ' + contents}
          viewBox={'0 0 ' + p.pw + ' ' + p.ph}
        >
          <defs>
            <pattern id="setPaste" patternUnits="userSpaceOnUse" width="2.8" height="2.8">
              <circle cx="1" cy="1" r=".48" fill="#a95330" />
            </pattern>
          </defs>
          <text x="9" y="11.5" fontSize="4.7" fontWeight="780" fill="#ae3614">
            FOLDWELL
          </text>
          <text x={p.pw - 9} y="11.5" fontSize="4.4" textAnchor="end" fill="#263a37">
            {p.paper} · {index + 1} / {p.sheets.length}
          </text>
          {parts.map(({ name, outline, folds, tabs, tag }) => {
            const [x, y] = tag.center,
              size = Math.min(7, tag.w / 5.7, tag.h / 3)
            return (
              <g key={tag.key + name}>
                <polygon
                  points={outline.join(' ')}
                  fill={color(tag.key)}
                  stroke="#2a413d"
                  strokeWidth=".55"
                />
                {tabs.map((tab, j) => (
                  <polygon key={j} points={tab.join(' ')} fill="url(#setPaste)" />
                ))}
                {folds.map((line, j) => (
                  <polyline
                    key={j}
                    fill="none"
                    stroke="#25569d"
                    points={line.join(' ')}
                    strokeWidth=".49"
                    strokeDasharray="2 1.35"
                  />
                ))}
                {ranges && (
                  <text
                    x={x}
                    y={y - 0.2 * size}
                    textAnchor="middle"
                    fill="#132a29"
                    fontSize={size}
                    fontWeight="700"
                  >
                    {tag.key} {name}
                    <tspan x={x} dy={1.19 * size} fontWeight="500">
                      {tag.start}–{tag.end}
                    </tspan>
                  </text>
                )}
              </g>
            )
          })}
          <path
            d={'M9 ' + (p.ph - 11) + 'h' + 50 * p.scale}
            fill="none"
            stroke="#37534a"
            strokeWidth=".65"
          />
          <text x="9" y={p.ph - 6} fontSize="3.7" fill="#37534a">
            50 mm
          </text>
        </svg>
      </div>
      <div className="setContents">{contents}</div>
    </>
  )
}

export function SetStudio({ v, initial, save, designURL }) {
  const { first, last, total } = rangeOfSets(v)
  const options = useMemo(
    () => Array.from({ length: last - first + 1 }, (_, i) => caseSet(v, first + i)),
    [v, first, last],
  )
  const [count, select] = useState(initial || first)
  const p = options[count - first]
  const [index, open] = useState(() => preview(p))
  const [ranges, labels] = useState(true)
  const [saving, busy] = useState(false)
  const [note, say] = useState('')
  const [manual, setManual] = useState('')
  const panel = useRef(null)
  const grid = useRef(null)
  useEffect(() => {
    const view = grid.current
    const row = view?.querySelector('.shown')
    if (!row || view.scrollHeight <= view.clientHeight) return
    const delta = row.getBoundingClientRect().top - view.getBoundingClientRect().top
    if (delta < 28 || delta + row.offsetHeight > view.clientHeight) view.scrollTop += delta - 30
  }, [index, count])
  const reveal = (i) => {
    open(i)
    if (window.matchMedia('(max-width:735px)').matches) {
      panel.current.focus({ preventScroll: true })
      panel.current.scrollIntoView({ block: 'nearest' })
    }
  }
  const copy = async () => {
    const target = designURL + '&set=' + count
    try {
      await navigator.clipboard.writeText(target)
      setManual('')
      say('Set link copied. It opens this case count with standard printer settings.')
    } catch {
      setManual(target)
      say('Select and copy this set link.')
    }
  }
  const pages = p.sheets.length
  const selectCount = (k) => {
    select(k)
    open(preview(options[k - first]))
    say('')
    setManual('')
  }
  const oneWord = pages === 1 ? 'sheet' : 'sheets'
  const fewer = options.find(
    (q) => q.sheets.length === Math.min(...options.map((a) => a.sheets.length)),
  )
  const even = options.find((q) => q.spare === 0 && q.sheets.length <= pages)
  const tip =
    fewer.sheets.length < pages ? fewer : p.spare && even ? even : count > first ? options[0] : null
  const sheetKeys = new Set(p.sheets[index].map(({ part }) => part.tag.key))
  const suggestion =
    tip &&
    (tip.sheets.length < pages
      ? 'Use ' +
        tip.sheets.length +
        ' ' +
        (tip.sheets.length === 1 ? 'sheet' : 'sheets') +
        ' with ' +
        tip.groups.length +
        ' cases'
      : !tip.spare && p.spare
        ? 'Try ' + tip.groups.length + ' equal piles on the same paper'
        : 'Back to ' + first + ' cases')
  const book = async () => {
    if (saving) return
    busy(true)
    try {
      const bytes = await pdfBytes(p, { ranges })
      save(
        bytes,
        'application/pdf',
        'Foldwell-set-' +
          total +
          '-in-' +
          count +
          '-' +
          p.paper +
          (ranges ? '' : '-plain') +
          '.pdf',
      )
      say('PDF ready. Check the 50 mm line before cutting.')
    } catch {
      say('Could not prepare this PDF. Try a smaller set.')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="setWorkbench">
      <div className="setIntro">
        <div className="setOver">
          {total} items <span>·</span> {p.paper} <span>·</span>{' '}
          {p.style === 'sleeve'
            ? 'Slide cases'
            : p.style === 'lid'
              ? 'Lift-off lids'
              : 'Open trays'}
        </div>
        {p.scale === 1 && (
          <button className="copyCases" onClick={copy}>
            <Link2 /> Copy set link
          </button>
        )}
      </div>
      {manual && (
        <input
          className="setURL"
          aria-label="Set link"
          value={manual}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="setColumns">
        <div className="setList">
          <div className="setQuantity">
            <button
              aria-label="One fewer case"
              disabled={count === first || saving}
              onClick={() => selectCount(count - 1)}
            >
              <Minus />
            </button>
            <div role="status">
              <strong>{count} cases</strong>
              <span>
                {pages} {oneWord} of {p.paper}
              </span>
            </div>
            <button
              aria-label="One more case"
              disabled={count === last || saving}
              onClick={() => selectCount(count + 1)}
            >
              <Plus />
            </button>
          </div>
          {tip && (
            <button
              className="setTip"
              onClick={() => selectCount(tip.groups.length)}
              disabled={saving}
            >
              {suggestion}
              <ArrowRight />
            </button>
          )}
          <div ref={grid} className="setGrid" aria-label="Packing list" role="group">
            <div className="setHead">
              <span>Case</span>
              <span>Items</span>
              <span>Qty</span>
              <span>Sheets</span>
            </div>
            {p.groups.map((g) => (
              <div key={g.key} className={'setEntry' + (sheetKeys.has(g.key) ? ' shown' : '')}>
                <b style={{ backgroundColor: color(g.key) }}>{g.key}</b>
                <span>
                  {g.start}–{g.end}
                </span>
                <span>{g.count}</span>
                <div>
                  {g.pages.map((j) => (
                    <button
                      key={j}
                      aria-pressed={index === j - 1}
                      aria-label={'Case ' + g.key + ', sheet ' + j}
                      onClick={() => reveal(j - 1)}
                    >
                      {j}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="setFacts">
            <strong>One size for every case.</strong> The fullest pile holds {p.slots} items. Inside
            dimensions are {p.inside.join(' × ')} mm.
          </p>
          {p.saved > 0 ? (
            <p className="setSaving">
              <Layers />
              Sharing pages saves {p.saved} {p.saved === 1 ? 'sheet' : 'sheets'} compared with
              printing each case separately.
            </p>
          ) : (
            <p className="setFacts">
              The plan uses your sample of {v.stack.sample} items measuring {v.stack.height} mm.
            </p>
          )}
        </div>
        <div
          className="setPreview"
          ref={panel}
          role="group"
          aria-label="Cutting preview"
          tabIndex={-1}
        >
          <div className="setPage">
            <button aria-label="Previous sheet" disabled={!index} onClick={() => open(index - 1)}>
              <ChevronLeft />
            </button>
            <strong aria-live="polite">
              Sheet {index + 1} of {pages}
            </strong>
            <button
              aria-label="Next sheet"
              disabled={index + 1 === pages}
              onClick={() => open(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <Sheet p={p} index={index} ranges={ranges} />
          <div className="setCaption">Color guide only · Print at actual size</div>
        </div>
      </div>
      <div className="setFoot">
        <label>
          <input
            type="checkbox"
            checked={ranges}
            disabled={saving}
            onChange={(e) => {
              labels(e.target.checked)
              say('')
            }}
          />
          Print case letters and item ranges
        </label>
        <button className="primary" onClick={book} disabled={saving}>
          <Download />
          {saving ? 'Preparing…' : 'Save set PDF · ' + pages + ' ' + oneWord}
        </button>
      </div>
      <div className="setNote" role="status">
        {note ||
          (p.scale === 1
            ? 'Keep each piece whole. Test one case and measure the 50 mm line before cutting the set.'
            : 'Uses your printer correction ×' +
              p.scale.toFixed(4) +
              '. Check the 50 mm line on each printed sheet.')}
      </div>
    </div>
  )
}
