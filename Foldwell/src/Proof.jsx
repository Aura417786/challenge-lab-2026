import React, { useState } from 'react'
import { ChevronRight, Download, Ruler } from 'lucide-react'
import { plan } from './paper.mjs'
import { tiles } from './tiles.mjs'
import { trial, reading, proofPdf } from './proof.mjs'
import './proof.css'

const fmt = (n) => Number(n.toFixed(3))
const size = (n) => (n ? ' + ' + n + ' strip' + (n === 1 ? '' : 's') : ' only')
const layout = (p) => {
  if (!p.blocked) return p.sheets.length + ' direct sheet' + (p.sheets.length === 1 ? '' : 's')
  const parts = tiles(p)
  return parts ? parts.pages.length + ' tracing sheets' : 'Larger paper needed'
}
export function ProofCard({ p, count, open }) {
  if (trial(p).strips.length !== count) return null
  return (
    <button className="proofOpener" onClick={open}>
      <Ruler aria-hidden="true" />
      <span>Test the fit</span>
      <small>Gauge{size(count)}</small>
      <ChevronRight aria-hidden="true" />
    </button>
  )
}

function Diagram({ proof, p }) {
  const { square: s, check: c, strips } = proof
  return (
    <svg
      className="proofPaper"
      viewBox={`0 0 ${p.pw} ${p.ph}`}
      role="img"
      aria-label={`Schematic. A raw square, a corrected L and ${strips.length} full-size strips on ${p.paper}.${strips.map((t) => ' ' + t.id + ' spans ' + fmt(t.span) + ' millimetres.').join('')}`.trim()}
    >
      <rect x="0" y="0" width={p.pw} height={p.ph} fill="#fff" />
      <text x="10" y="15" fontWeight="800" fill="#bb3d14" fontSize="8">
        FOLDWELL
      </text>
      <text x={p.pw - 10} y="15" textAnchor="end" fontSize="8" fill="#3a4c4a">
        {p.paper}
      </text>
      <path d={`M10 22 H${p.pw - 10} M54 27 V${p.ph - 12}`} stroke="#d5dcd6" />
      {strips.map((t) => (
        <g key={t.id}>
          <rect
            x={t.x}
            y={t.y}
            width={t.w}
            height={t.h}
            fill="#ffdfcd"
            stroke="#713722"
            strokeWidth=".9"
          />
          {t.scores.map((v) => (
            <line
              key={v}
              x1={t.x}
              x2={t.x + t.w}
              y1={t.y + v}
              y2={t.y + v}
              stroke="#245cbd"
              strokeWidth="1.7"
              strokeDasharray="3 1.5"
            />
          ))}
          <text
            x={t.x + t.w / 2}
            y={t.y + t.h / 2 + 3}
            textAnchor="middle"
            fontSize="9"
            fontWeight="800"
            fill="#6a2f12"
          >
            {t.id}
          </text>
        </g>
      ))}
      <rect
        x={s.x}
        y={s.y}
        width={s.mm}
        height={s.mm}
        stroke="#172222"
        strokeWidth="1.15"
        fill="none"
      />
      <text x={s.x + 25} y={s.y + 22} textAnchor="middle" fontSize="8" fontWeight="700">
        50 × 50
      </text>
      <text x={s.x + 25} y={s.y + 34} textAnchor="middle" fontSize="7">
        RAW
      </text>
      <path
        d={`M${c.x} ${c.y + c.mm} v${-c.mm} h${c.mm}`}
        fill="none"
        strokeWidth="2"
        stroke="#066957"
      />
      <text x={c.x + 6} y={c.y + 16} fontWeight="700" fill="#066957" fontSize="8">
        CHECK
      </text>
      <text x={c.x + 6} y={c.y + 28} fill="#066957" fontSize="7.5">
        ×{p.scale.toFixed(4)}
      </text>
      {proof.wide && (
        <g transform="translate(61,130)">
          <path
            d="M0 0 H112 M0 36 H118 M0 45 H104 M0 54 H111 M0 63 H85"
            stroke="#d5dcd6"
            strokeWidth="2"
          />
          <text x="0" y="15" fontSize="8" fontWeight="800" fill="#37413f">
            CHECK THE BASE
          </text>
          <text x="0" y="27" fontSize="8" fill="#37413f">
            {p.inside.map(fmt).join(' × ')} mm
          </text>
          <path d="M21 84 V106 H91 V84" fill="none" stroke="#0b6b58" strokeWidth="2" />
          <rect x="32" y="91" width="48" height="12" rx="2" fill="#f3a06b" />
        </g>
      )}
    </svg>
  )
}

function Reading({ id, axis, value, set }) {
  return (
    <label htmlFor={id}>
      <span>{axis}</span>
      <span className="proofInput">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder="50.0"
          maxLength={7}
          aria-describedby="printRule"
          onChange={(e) => set(e.target.value.replace(',', '.'))}
        />
        <span aria-hidden="true">mm</span>
      </span>
    </label>
  )
}
export function ProofStudio({ p, v, push, save }) {
  const sheet = trial(p),
    [x, X] = useState(''),
    [y, Y] = useState(''),
    [saving, S] = useState(false),
    [note, N] = useState('')
  const r = reading(p, x, y)
  const proposed = r.allow ? plan({ ...v, calibration: r.recommend }) : null
  const sample = async () => {
    if (saving) return
    S(true)
    try {
      const bytes = await proofPdf(p)
      save(
        bytes,
        'application/pdf',
        'Foldwell-proof-' + p.paper + '-x' + p.scale.toFixed(4) + '.pdf',
      )
      N('Proof saved. Print at actual size with scaling off.')
    } catch {
      N('Could not prepare this proof. Check your dimensions.')
    } finally {
      S(false)
    }
  }
  const apply = () => {
    if (!proposed) return
    push({ calibration: r.recommend })
    N('Correction applied. Print another proof and check both green arms.')
  }
  const sayFit =
    sheet.strips.length === 2
      ? 'A tests width. B tests length.'
      : sheet.strips.length
        ? sheet.strips[0].id +
          ' tests ' +
          (sheet.strips[0].id === 'A' ? 'width' : 'length') +
          '. The other strip is too long for this page.'
        : 'Both strips are too long for this page.'
  return (
    <div className="proofStudio">
      <div className="proofPreview">
        <Diagram p={p} proof={sheet} />
        <div className="proofCta">{p.paper} · One test page</div>
        <small>
          Gauge{size(sheet.strips.length)} · ×{p.scale.toFixed(4)}
        </small>
        <button className="primary" disabled={saving} onClick={sample}>
          <Download aria-hidden="true" />
          {saving ? 'Preparing…' : 'Save test PDF'}
        </button>
        <div className="proofNotice" role="status">
          {note}
        </div>
      </div>
      <div className="proofSteps">
        <h3>
          <span>1</span>Measure the black square
        </h3>
        <p>
          Print at 100%. Measure the top and left edges from line centre to line centre. This square
          ignores any correction.
        </p>
        <div className="proofReadings">
          <Reading
            id="gaugeX"
            axis="Top edge"
            value={x}
            set={(t) => {
              X(t)
              N('')
            }}
          />
          <Reading
            id="gaugeY"
            axis="Left edge"
            value={y}
            set={(t) => {
              Y(t)
              N('')
            }}
          />
        </div>
        <p id="printRule">
          Enter 45–55 mm to one decimal place. A difference above 0.2 mm pauses correction. This is
          a workshop guideline.
        </p>
        <div aria-live="polite" aria-atomic="true">
          {r.status === 'incomplete' && (x || y) && (
            <p className="proofCaution">Use two readings, such as 50.0 and 49.9.</p>
          )}
          {r.status === 'uneven' && (
            <div className="proofResult caution">
              <strong>Check the printer first</strong>
              <p>
                The axes differ by {r.spread.toFixed(1)} mm. One factor cannot correct them both.
                Check the page size and driver scaling, then reprint.
              </p>
            </div>
          )}
          {proposed && (
            <div className="proofResult">
              <strong>Suggested factor ×{proposed.scale.toFixed(4)}</strong>
              <p>
                Average the two readings, round to 0.1 mm, then divide 50 by{' '}
                {r.recommend.toFixed(1)}.
              </p>
              <p>
                <b>
                  {layout(p)} → {layout(proposed)}
                </b>
              </p>
              {r.spread > 0 && (
                <p>
                  With one factor, the longest inside dimension could still be off by up to{' '}
                  {Math.ceil(r.residual * 100) / 100} mm from this difference alone.
                </p>
              )}
              {proposed.blocked && !p.blocked && (
                <p>After this change you will need a tracing master or a larger sheet.</p>
              )}
              <button onClick={apply} className="applyProof">
                {r.recommend === 50 ? 'Clear correction' : 'Apply correction'}
              </button>
            </div>
          )}
          {r.status === 'aligned' && (
            <div className="proofResult">
              <strong>Current setting matches your readings</strong>
              <p>
                {r.spread > 0 && 'The two axes still differ slightly. '}Check both green arms on a
                fresh print.
              </p>
            </div>
          )}
        </div>
        <h3>
          <span>2</span>Verify the green L
        </h3>
        <p>
          Each arm should measure 50 mm after printing. If either is off, check the settings before
          cutting.
        </p>
        <h3>
          <span>3</span>
          {sheet.strips.length ? 'Try a paper fold' : 'No full strips fit'}
        </h3>
        <p>
          {sayFit}
          {sheet.strips.length < 2 && (
            <>
              {' '}
              For a hand test, use a {fmt(p.inside[2])} mm wall at both ends of each missing span.
              {!sheet.strips.some((s) => s.id === 'A') && ' A spans ' + fmt(p.inside[0]) + ' mm.'}
              {!sheet.strips.some((s) => s.id === 'B') && ' B spans ' + fmt(p.inside[1]) + ' mm.'}
            </>
          )}
          {sheet.strips.length > 0 &&
            ' Cut each strip alone. Fold the blue dashes into a U and rest your object inside. Check the base and wall height before making the lid or sleeve.'}
        </p>
      </div>
    </div>
  )
}
