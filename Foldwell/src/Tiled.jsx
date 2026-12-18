import React, { useState } from 'react'
import { ArrowRight, Download, Layers, Printer } from 'lucide-react'
import { tiles, tilePDF } from './tiles.mjs'

// Use the exact window coordinates of the PDF. No independent preview layout.
function MapOfPart({ part, focus }) {
  const { width: w, height: h, lines, pages, outline, tabs } = part
  const list = (x) => x.map((pt) => pt.join(',')).join(' ')
  const unit = Math.min(w / part.cols, h / part.rows)
  const label = Math.min(unit * 0.16, Math.max(w, h) / 17)
  const ink = Math.min(w, h) * 0.0032
  return (
    <svg
      role="img"
      aria-label={part.name + ' page map. ' + pages.map((t) => t.id).join(', ')}
      viewBox={[-2, -2, w + 4, h + 4].join(' ')}
      className="tileDiagram"
    >
      <rect width={w} height={h} fill="white" />
      <polygon points={list(outline)} fill="#fff0e2" />
      {tabs.map((a, j) => (
        <polygon key={j} points={list(a)} fill="#fdc7a0" />
      ))}
      {pages.map((pg) => {
        const [x, y, u, v] = pg.region
        return (
          <rect
            key={pg.id}
            x={x}
            y={y}
            width={u - x}
            height={v - y}
            stroke="#96b2aa"
            strokeWidth={ink}
            fill={focus === pg.id ? '#08786720' : 'transparent'}
          />
        )
      })}
      {lines.map(({ kind, points }, j) => (
        <polyline
          key={j}
          fill="none"
          points={list(points)}
          strokeWidth={ink * 1.45}
          stroke={kind === 'cut' ? '#203432' : '#1e64d1'}
          strokeDasharray={kind === 'cut' ? undefined : [ink * 5, ink * 4].join(' ')}
        />
      ))}
      {pages.map((pg) => {
        const [x, y, u, v] = pg.region,
          cx = (x + u) / 2,
          cy = (y + v) / 2,
          active = focus === pg.id
        return (
          <g key={pg.id}>
            <rect
              x={cx - label * 1.48}
              y={cy - label * 0.78}
              width={label * 2.96}
              height={label * 1.56}
              rx={label * 0.37}
              fill={active ? '#bc3b13' : '#075f58'}
              stroke="white"
              strokeWidth={label * 0.11}
            />
            <text
              x={cx}
              y={cy + 0.35 * label}
              fontFamily="DM,sans-serif"
              textAnchor="middle"
              fontWeight="700"
              fontSize={label}
              fill="white"
            >
              {pg.id}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function TileBoard({ p, open }) {
  const book = tiles(p)
  const [chosen, select] = useState(null)
  if (!book) return null
  const page = book.pages.find((t) => t.id === chosen) || book.pages[0]
  const part = book.parts.find((item) => item.pages.includes(page))
  const near = ['left', 'right', 'up', 'down']
    .filter((dir) => page[dir])
    .map((dir) => dir + ' ' + page[dir])
  return (
    <div className="tileBoard">
      <div className="tileTitle">
        <b>Tiled master</b>
        <span>
          {p.paper} · {book.pages.length} sheets
        </span>
      </div>
      <MapOfPart part={part} focus={page.id} />
      <div className="tileBar" role="group" aria-label="Select a sheet">
        {book.pages.map((t) => (
          <button
            aria-pressed={page === t}
            key={t.id}
            aria-label={t.name + ' page ' + t.id}
            onClick={() => select(t.id)}
          >
            {t.id}
          </button>
        ))}
      </div>
      <div role="status" className="tileHint">
        {page.name} · {near.length ? near.join(' · ') : 'one sheet'}
      </div>
      <button className="primary" onClick={open}>
        Review &amp; print <ArrowRight size={16} />
      </button>
    </div>
  )
}

export function TiledButton({ p, open }) {
  const book = tiles(p)
  return book ? (
    <button className="tileButton" onClick={open}>
      <Layers size={18} />
      <span>
        Join {book.pages.length} sheets of {p.paper}
        <small>Full-size tracing master</small>
      </span>
      <ArrowRight size={17} />
    </button>
  ) : null
}

export function TiledExport({ p, save }) {
  const book = tiles(p)
  const [result, signal] = useState('')
  if (!book) return null
  async function download() {
    signal('Preparing…')
    try {
      const data = await tilePDF(p)
      save(data, 'application/pdf', 'Foldwell-master-' + p.paper + '-' + book.pages.length + '.pdf')
      signal('Master ready. Check every 50 mm line.')
    } catch {
      signal('Could not prepare the file. Please try again.')
    }
  }
  return (
    <div className="masterExport">
      <p>
        Use {book.pages.length} sheets of {p.paper} as a paper pattern. You’ll also need one larger
        piece of card per part.
      </p>
      <div className="masterMaps">
        {book.parts.map((part) => (
          <figure key={part.name}>
            <MapOfPart part={part} />
            <figcaption>
              <strong>{part.name}</strong>
              <span>
                {part.cols} across × {part.rows} down
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
      <ol className="masterSteps">
        <li>
          <b>Print at 100%.</b> Measure the 50 mm bar on each page.{' '}
          {p.scale !== 1 && 'Correction ×' + p.scale.toFixed(4) + ' is applied.'}
        </li>
        <li>
          <b>Trim at the green marks.</b> Note the page IDs first. Meet the trimmed edges without
          overlap and tape the backs.
        </li>
        <li>
          <b>Trace onto card.</b> Copy the black outline, blue folds and dotted glue areas. Keep
          each part in one piece.
        </li>
      </ol>
      <button className="primary" onClick={download} disabled={result === 'Preparing…'}>
        <Download size={18} />
        Save {book.pages.length}-page PDF
      </button>
      <div className="tileHint" role="status">
        {result || (
          <>
            <Printer size={15} /> Choose actual size in the print dialog.
          </>
        )}
      </div>
    </div>
  )
}
