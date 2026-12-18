import React, { useState } from 'react'
import {
  Scan,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Box,
  Layers,
  Hand,
  Play,
  Pause,
} from 'lucide-react'
import { artwork } from './output.mjs'

const poly = (pts) => pts.map((p) => p.join(',')).join(' ')
const palettes = [
  ['#fe6a34', '#ff9259', '#ffbf8f', '#d84617', '#f45927', '#9f390e'],
  ['#3858ce', '#647fee', '#91a7ff', '#283fa1', '#385ace', '#1e2973'],
  ['#08796d', '#18a088', '#71cbb5', '#055c53', '#148675', '#05453c'],
  ['#a04d78', '#cc7e9c', '#efafc7', '#833a5e', '#b56783', '#68274d'],
]
const labels = ['Clementine', 'Cobalt', 'Jade', 'Mulberry']

function silhouette(pts) {
  const sorted = [...pts].sort(([a, b], [c, d]) => a - c || b - d)
  const chain = (vs) => {
    const out = []
    for (const q of vs) {
      while (out.length > 1) {
        const [a, b] = out[out.length - 2],
          [c, d] = out.at(-1)
        if ((c - a) * (q[1] - b) > (d - b) * (q[0] - a)) break
        out.pop()
      }
      out.push(q)
    }
    return out.slice(0, -1)
  }
  return [...chain(sorted), ...chain(sorted.toReversed())]
}

// Each wall is a rigid face hinged along its own score line. Tabs turn around a second hinge.
function tray([w, h, d], amount, colors, move, project, part) {
  const a = (amount * Math.PI) / 2,
    u = Math.cos(a) * d,
    k = Math.sin(a) * d
  const X = w / 2,
    Y = h / 2
  const faces = []
  function face(points, index, key) {
    const pts = points.map(([x, y, z]) => project(x + move[0], y + move[1], z + move[2]))
    faces.push({ key: part + key, points: pts, color: colors[index] })
  }
  // rear and left walls, floor, then front and right walls
  face(
    [
      [-X, -Y, 0],
      [X, -Y, 0],
      [X, -Y - u, k],
      [-X, -Y - u, k],
    ],
    1,
    'far',
  )
  face(
    [
      [-X, -Y, 0],
      [-X, Y, 0],
      [-X - u, Y, k],
      [-X - u, -Y, k],
    ],
    2,
    'left',
  )
  face(
    [
      [-X, -Y, 0],
      [X, -Y, 0],
      [X, Y, 0],
      [-X, Y, 0],
    ],
    0,
    'floor',
  )
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const length = Math.min(d * 0.65, w * 0.39),
        inset = Math.min(d * 0.19, 2)
      const beta = (Math.max(0, (amount - 0.35) / 0.65) * Math.PI) / 2
      function tab(s, t) {
        return [
          sx * (X + s * Math.cos(a) - t * Math.sin(beta) * Math.sin(a)),
          sy * (Y + t * Math.cos(beta)),
          s * Math.sin(a) + t * Math.sin(beta) * Math.cos(a),
        ]
      }
      if (amount < 0.99 || sy > 0)
        face([tab(0, 0), tab(inset, length), tab(d - inset, length), tab(d, 0)], 2, 'tab' + sx + sy)
    }
  face(
    [
      [X, -Y, 0],
      [X, Y, 0],
      [X + u, Y, k],
      [X + u, -Y, k],
    ],
    3,
    'right',
  )
  face(
    [
      [-X, Y, 0],
      [X, Y, 0],
      [X, Y + u, k],
      [-X, Y + u, k],
    ],
    4,
    'front',
  )
  return faces
}
function sleeve([w, h, d], amount, move, project) {
  const a = (amount * Math.PI) / 2
  const cross = [
    [-w / 2, 0],
    [w / 2, 0],
  ]
  for (const [len, ang] of [
    [d, a],
    [w, 2 * a],
    [d, 3 * a],
    [10, 4 * a],
  ]) {
    const [x, z] = cross.at(-1)
    cross.push([x + len * Math.cos(ang), z + len * Math.sin(ang)])
  }
  return cross
    .slice(0, -1)
    .map(([x, z], j) => {
      const [u, v] = cross[j + 1]
      const p = (X, Y, Z) => project(X + move[0], Y + move[1], Z + move[2])
      return {
        key: 'wrap' + j,
        points: [p(x, -h / 2, z), p(x, h / 2, z), p(u, h / 2, v), p(u, -h / 2, v)],
        color: ['#e6dac7', '#c6bcae', '#fff7e5', '#e7dece', '#a79c8e'][j],
      }
    })
    .sort((a, b) =>
      amount > 0.65
        ? ['wrap0', 'wrap4', 'wrap3', 'wrap1', 'wrap2'].indexOf(a.key) -
          ['wrap0', 'wrap4', 'wrap3', 'wrap1', 'wrap2'].indexOf(b.key)
        : 0,
    )
}

function Folded({ p, v, fold, palette, spin }) {
  const colors = palettes[palette],
    [w, h, d] = p.inside
  const yaw = (spin * Math.PI) / 180,
    yb = 0.56,
    zb = 0.8285
  function proj(x, y, z) {
    return [
      x * Math.cos(yaw) - y * Math.sin(yaw),
      (x * Math.sin(yaw) + y * Math.cos(yaw)) * yb - z * zb,
    ]
  }
  const a = fold / 100
  const offset = v.style === 'tray' ? 0 : w + d * 2 * (1 - a) + d * 0.75 + 8
  const pull = v.style === 'sleeve' ? 0.6 * a * h : 0
  const base = tray(p.inside, a, colors, [0, pull, 0], proj, 'base')
  const second =
    v.style === 'tray'
      ? []
      : v.style === 'lid'
        ? tray(
            p.parts[1].size,
            a,
            ['#fbf3de', '#e7ddca', '#fff8e7', '#bcaf99', '#e7d9bf', '#756556'],
            [offset, -d * 0.45, 0],
            proj,
            'lid',
          )
        : sleeve(p.parts[1].size, a, [offset * Math.pow(1 - a, 1.7), 0, -0.6], proj)
  const faces =
    v.style === 'sleeve' && a > 0.65
      ? [...second.slice(0, 3), ...base, ...second.slice(3)]
      : [...base, ...second]
  const all = faces.flatMap((f) => f.points)
  const xs = all.map((v) => v[0]),
    ys = all.map((v) => v[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const s = Math.min(
    575 / (Math.max(...xs) - Math.min(...xs)),
    320 / (Math.max(...ys) - Math.min(...ys)),
  )
  const draw = ([x, y]) => [350 + (x - cx) * s, 214 + (y - cy) * s]
  const dims = (u, v, offs, txt) => {
    const start = draw(proj(...u)),
      end = draw(proj(...v))
    const vec = (q) => q.map((v, i) => v + offs[i])
    const [x, y] = vec(start),
      [X, Y] = vec(end),
      mx = (x + X) / 2,
      my = (y + Y) / 2
    const angle = (Math.atan2(Y - y, X - x) * 180) / Math.PI
    return (
      <g className="size-label">
        <path
          d={'M' + start + 'L' + x + ',' + y + 'L' + X + ',' + Y + 'L' + end}
          stroke="#788587"
          strokeDasharray="3 3"
          fill="none"
        />
        <circle cx={x} cy={y} r="2.4" />
        <circle cx={X} cy={Y} r="2.4" />
        <g transform={'translate(' + mx + ' ' + my + ') rotate(' + angle + ')'}>
          <rect x="-36" y="-11" width="72" height="22" rx="4" fill="#f5f6f4" />
          <text textAnchor="middle" y="5">
            {txt} mm
          </text>
        </g>
      </g>
    )
  }
  return (
    <svg
      className="box"
      viewBox="0 0 700 450"
      role="img"
      aria-label={'Folding preview. Interior ' + p.inside.join(' by ') + ' millimetres'}
    >
      <defs>
        <filter id="shade" x="-40%" y="-60%" width="200%" height="240%">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        <filter id="papergrain" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".79"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <linearGradient id="shine" x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#fff" stopOpacity=".16" />
          <stop offset="1" stopColor="#160500" stopOpacity=".07" />
        </linearGradient>
        <clipPath id="paperclip">
          {faces.map((q) => (
            <polygon key={q.key} points={poly(q.points.map(draw))} />
          ))}
        </clipPath>
      </defs>
      {[base, second]
        .filter((g) => g.length)
        .map((arr, i) => (
          <polygon
            key={i}
            transform="translate(-2 12)"
            filter="url(#shade)"
            fill="#32312a"
            opacity=".20"
            points={poly(silhouette(arr.flatMap((f) => f.points).map(draw)))}
          />
        ))}
      {faces.map(({ key, points, color }) => (
        <g key={key}>
          <polygon
            points={poly(points.map(draw))}
            fill={color}
            stroke="#58432d"
            strokeOpacity=".53"
            strokeWidth=".9"
            strokeLinejoin="round"
          />
          <polygon
            points={poly(points.map(draw))}
            fill="url(#shine)"
            stroke="#fff4d0"
            strokeOpacity=".46"
            strokeWidth=".6"
          />
        </g>
      ))}
      <g clipPath="url(#paperclip)" opacity=".115">
        <rect width="700" height="450" filter="url(#papergrain)" />
      </g>
      {fold > 93 && (
        <>
          {dims([-w / 2, h / 2 + pull, 0], [w / 2, h / 2 + pull, 0], [-15, 25], w)}
          {dims([-w / 2, h / 2 + pull, d], [-w / 2, -h / 2 + pull, d], [-32, -16], h)}
        </>
      )}
    </svg>
  )
}

import { TileBoard } from './Tiled.jsx'
import { tiles } from './tiles.mjs'
function Sheet({ p, open }) {
  const [idx, set] = useState(0),
    i = Math.min(idx, p.sheets.length - 1)
  if (p.blocked && tiles(p)) return <TileBoard p={p} open={open} />
  if (p.blocked)
    return (
      <div className="blocked">
        <Scan size={50} />
        <h2>These panels need more space.</h2>Choose a different paper or change the design.
      </div>
    )
  return (
    <div className="pageView">
      <svg viewBox={'0 0 ' + p.pw + ' ' + p.ph} aria-label="Printable pattern" className="sheet">
        <defs>
          <pattern id="dots" width="2" height="2" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".32" fill="#f47136" />
          </pattern>
        </defs>
        <text x="9" y="11" fontSize="4.1" fontWeight="bold" fill="#dd5623">
          FOLDWELL
        </text>
        <text x={p.pw - 9} y="11" fontSize="3.8" textAnchor="end">
          100% / {p.paper}
        </text>
        {artwork(p, i).map(({ center: [x, y], name, outline, tabs, folds }) => (
          <g key={name}>
            <polygon points={poly(outline)} fill="#fffcf8" stroke="#192c2d" strokeWidth=".55" />
            {tabs.map((t, j) => (
              <polygon points={poly(t)} fill="url(#dots)" key={j} />
            ))}
            {folds.map((f, j) => (
              <polyline
                key={j}
                points={poly(f)}
                fill="none"
                stroke="#1e64d1"
                strokeWidth=".45"
                strokeDasharray="2 1.5"
              />
            ))}
            <text x={x} y={y} fontSize="3.3" textAnchor="middle">
              {name}
            </text>
          </g>
        ))}
        <path d={'M9 ' + (p.ph - 10) + 'h' + 50 * p.scale} stroke="#222" strokeWidth=".6" />
        <text x="9" y={p.ph - 12} fontSize="3.4">
          Check 50 mm
        </text>
      </svg>
      <div className="pageNav">
        <button aria-label="Previous sheet" disabled={!i} onClick={() => set(i - 1)}>
          <ChevronLeft />
        </button>{' '}
        Sheet {i + 1} of {p.sheets.length}{' '}
        <button
          aria-label="Next sheet"
          disabled={i + 1 === p.sheets.length}
          onClick={() => set(i + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

export function Viewer({ v, p, net, setNet, openMaster }) {
  const [fold, F] = useState(100),
    [spin, S] = useState(38),
    [tone, T] = useState(0),
    [playing, P] = useState(false)
  const start = React.useRef(null)
  React.useEffect(() => {
    if (!playing) return
    const t = performance.now()
    let frame
    function advance(now) {
      const progress = Math.min(1, (now - t) / 2800)
      F(Math.round(50 + 50 * Math.cos(2 * Math.PI * progress)))
      if (progress < 1) frame = requestAnimationFrame(advance)
      else P(false)
    }
    frame = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return (
    <main className={net && tiles(p) ? 'canvas tileCanvas' : 'canvas'}>
      <div className="canvasTop">
        <div className="viewTabs">
          <button aria-pressed={!net} onClick={() => setNet(false)}>
            <Box />
            Folded
          </button>
          <button
            aria-pressed={net}
            onClick={() => {
              P(false)
              setNet(true)
            }}
          >
            <Layers />
            Cut sheet
          </button>
        </div>
        <button
          className="round"
          title="Reset view"
          aria-label="Reset view"
          onClick={() => {
            F(100)
            T(0)
            S(38)
            P(false)
            setNet(false)
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <section className="stage">
        {net ? (
          <Sheet p={p} open={openMaster} />
        ) : (
          <>
            <div className="swatches">
              {palettes.map((c, i) => (
                <button
                  title={labels[i]}
                  aria-label={labels[i]}
                  key={c[0]}
                  aria-pressed={tone === i}
                  onClick={() => T(i)}
                  style={{ background: c[0] }}
                />
              ))}
            </div>
            <div
              className="rotate"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                start.current = [e.clientX, spin]
              }}
              onPointerMove={(e) => {
                if (start.current)
                  S(
                    Math.min(
                      73,
                      Math.max(17, start.current[1] + (e.clientX - start.current[0]) * 0.32),
                    ),
                  )
              }}
              onLostPointerCapture={() => (start.current = null)}
            >
              <Folded p={p} v={v} fold={fold} palette={tone} spin={spin} />
            </div>
          </>
        )}
      </section>
      {net ? (
        <div className="legend">
          <span>Cut</span>
          <span>Score</span>
          <span>Glue</span>
        </div>
      ) : (
        <div className="playbar">
          <button
            onClick={() => P(!playing)}
            className="round"
            aria-label={playing ? 'Pause fold' : 'Play fold'}
          >
            {playing ? <Pause /> : <Play fill="currentColor" />}
          </button>
          <span>Flat</span>
          <input
            type="range"
            min="0"
            max="100"
            aria-label="Fold amount"
            value={fold}
            style={{ '--fraction': fold + '%' }}
            onChange={(e) => {
              P(false)
              F(+e.target.value)
            }}
          />
          <span>Folded</span>
        </div>
      )}
      <div className="status">
        <span>
          Inside <b>{p.inside.join(' × ')} mm</b>
        </span>
        <span className="drag">
          {net ? (
            'Print at actual size'
          ) : (
            <>
              <Hand /> Drag to turn
            </>
          )}
        </span>
      </div>
    </main>
  )
}
