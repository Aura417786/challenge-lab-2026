import React, { createContext, useContext, useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { createLibrary, defineComponent, Renderer, useRenderNode } from '@openuidev/react-lang'
import { z } from 'zod/v4'
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Download,
  Link2,
  PenLine,
  Scissors,
  Undo2,
  X,
  CircleAlert,
  Printer,
} from 'lucide-react'
import { SetCard, SetStudio, initialSet } from './SetStudio.jsx'
import { rangeOfSets } from './sets.mjs'
import { plan, sheets } from './paper.mjs'
import { infer, program } from './interpret.mjs'
import { pdfBytes, vectorSheet, cutPlan } from './output.mjs'
import { Viewer } from './view.jsx'
import { TiledButton, TiledExport } from './Tiled.jsx'
import { tiles } from './tiles.mjs'
import './style.css'
import { ProofCard, ProofStudio } from './Proof.jsx'

const Studio = createContext(null)
const initialText = 'A sliding sleeve for 63 × 88 × 18 mm cards'
const styles = { tray: 'Open tray', lid: 'Lift-off lid', sleeve: 'Slide case' }
import { capacity, withCount, encodeDesign, loadDesign } from './stack.mjs'
import { Layers, Minus, Plus } from 'lucide-react'

function loadOptions() {
  try {
    return loadDesign(location.hash)
  } catch {
    return infer(initialText)
  }
}
function Dimension({ value, title, which }) {
  const { push } = useContext(Studio)
  const [valueText, setText] = useState('' + value)
  useEffect(() => {
    setText(String(value))
  }, [value])
  const min = which === 'z' ? 5 : 15
  const good = +valueText >= min && +valueText <= 1000
  const save = () => {
    if (good) push({ [which]: Math.round(+valueText * 100) / 100 })
    else setText(String(value))
  }
  return (
    <label>
      {title}
      <input
        type="number"
        value={valueText}
        min={min}
        max={1000}
        step=".01"
        aria-invalid={!good}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur()
        }}
      />
    </label>
  )
}
function Measures({ props }) {
  const { v } = useContext(Studio)
  return (
    <section>
      <div className="row">
        <h3>Object size</h3>
        <small>mm</small>
      </div>
      <div className="measures">
        {['Width', 'Length', 'Height'].map((title, i) => {
          const key = 'xyz'[i]
          if (i === 2 && v.stack)
            return (
              <div className="autoZ" key={key}>
                Height<output aria-label="Calculated height">{v.z}</output>
              </div>
            )
          return <Dimension key={key} value={props[key]} title={title} which={key} />
        })}
      </div>
    </section>
  )
}
function Pile({ props }) {
  const { v, push } = useContext(Studio)
  const { count, sample, height } = props
  const [draft, setDraft] = useState(String(count))
  useEffect(() => setDraft(String(count)), [count])
  if (!v.stack) return null
  const { fit, min, max } = capacity(v)
  const valid = Number.isInteger(+draft) && +draft >= min && +draft <= max
  const update = (n) => {
    setDraft(String(n))
    if (n !== count) push(withCount(v, n))
  }
  const tick = Math.max(1, Math.min(sample, 10))
  return (
    <div className="pile">
      <div className="row">
        <label htmlFor="count">
          <Layers size={16} />
          Stack size
        </label>
        <span>
          {sample} {sample === 1 ? 'item' : 'items'} = {height} mm
        </span>
      </div>
      <div className="stepsize">
        <button
          disabled={count <= min}
          aria-label="Decrease count"
          onClick={() => update(Math.max(min, count - tick))}
        >
          <Minus size={17} />
        </button>
        <input
          id="count"
          type="number"
          min={min}
          max={max}
          step="1"
          value={draft}
          aria-invalid={!valid}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => update(valid ? +draft : count)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              if (e.key === 'Escape') setDraft(String(count))
              else e.target.blur()
            }
          }}
        />
        <button
          disabled={count >= max}
          aria-label="Increase count"
          onClick={() => update(Math.min(max, count + tick))}
        >
          <Plus size={17} />
        </button>
      </div>
      {valid ? (
        <div className="pileLimit" aria-live="polite">
          {fit ? (
            <>
              {fit === count ? (
                <strong>At the limit · {fit}</strong>
              ) : (
                <button onClick={() => update(fit)}>Fit {fit}</button>
              )}
              <span>max on {v.paper} without joins</span>
            </>
          ) : (
            <span>No count fits {v.paper} without joins</span>
          )}
        </div>
      ) : (
        <p className="warning" role="status">
          Use {min} to {max} whole items.
        </p>
      )}
      <button className="detach" onClick={() => push({ stack: null })}>
        Enter height by hand
      </button>
    </div>
  )
}
function Fit({ props, mode }) {
  const { push, v, p } = useContext(Studio)
  const k = props.mm
  return (
    <div className="fit">
      <div className="row">
        <label htmlFor="gap">Clearance</label>
        <strong>{k} mm</strong>
      </div>
      <input
        id="gap"
        type="range"
        min="0"
        max="5"
        step=".25"
        style={{ '--fraction': k * 20 + '%' }}
        value={k}
        onChange={(e) => push({ gap: +e.target.value })}
      />
      <div className="hint">
        {mode === 'tray'
          ? 'Side gap on all four walls.'
          : mode === 'lid'
            ? 'Lid depth ' +
              p.parts[1].size[2] +
              ' mm · ' +
              (4 * v.stock + 1.2).toFixed(1) +
              ' mm extra width'
            : 'Wrap length ' + +(p.parts[1].w / p.scale).toFixed(2) + ' mm including 10 mm seam'}
      </div>
    </div>
  )
}
function Field({ title, options, keyName, now }) {
  const { push } = useContext(Studio)
  return (
    <label className="select">
      {title}
      <span>
        <select
          value={now}
          onChange={(e) =>
            push({ [keyName]: keyName === 'stock' ? +e.target.value : e.target.value })
          }
        >
          {Object.entries(options).map(([key, val]) => (
            <option value={key} key={key}>
              {val}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </span>
    </label>
  )
}
function Gauge({ props }) {
  const { push } = useContext(Studio)
  const [length, set] = useState(String(props.mm))
  useEffect(() => set(String(props.mm)), [props.mm])
  return (
    <details className="gauge">
      <summary>
        <Printer />{' '}
        {props.mm === 50
          ? 'Calibrate a printer'
          : 'Print correction ×' + (50 / props.mm).toFixed(4)}
      </summary>
      <p>
        Use the original, uncorrected 50 mm line with printer scaling off. Enter one reading only if
        both directions agree. For two measurements, use the test fold above.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          push({ calibration: +length })
        }}
      >
        <label>
          Measured mm
          <input
            aria-label="Measured calibration line"
            type="number"
            min="45"
            max="55"
            required
            step=".1"
            value={length}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <button className="primary">Apply</button>
        <button
          type="button"
          onClick={() => {
            set('50')
            push({ calibration: 50 })
          }}
        >
          Clear
        </button>
      </form>
      <p>Recheck both directions on a test print. Reset for a new printer or a cutter.</p>
    </details>
  )
}
function Repair() {
  const { push, v, p } = useContext(Studio)
  const solutions = [
    ...Object.keys(sheets)
      .filter((paper) => paper !== v.paper)
      .map((paper) => ({ paper })),
    ...['tray', 'lid', 'sleeve'].filter((style) => style !== v.style).map((style) => ({ style })),
    { x: v.y, y: v.x },
  ].filter((o) => !plan({ ...v, ...o }).blocked)
  return (
    <div className="repair" role="alert">
      <b>Keep the object at full size.</b>
      {solutions.length ? (
        <div>
          {solutions.slice(0, 3).map((o) => (
            <button key={JSON.stringify(o)} onClick={() => push(o)}>
              {o.paper ? 'Use ' + o.paper : o.style ? styles[o.style] : 'Turn object'}
            </button>
          ))}
        </div>
      ) : tiles(p) ? null : (
        <p>
          Even after rotation there is too little printable area. Try a smaller item or a different
          combination of paper and style.
        </p>
      )}
    </div>
  )
}
function ShapeIcon({ kind }) {
  return (
    <svg
      width="50"
      height="34"
      viewBox="0 0 60 42"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <g
        transform={
          kind === 'sleeve'
            ? 'translate(-7 6) scale(.94)'
            : kind === 'lid'
              ? 'translate(0 5)'
              : 'translate(0 0)'
        }
      >
        <path d="M7 19 33 9 53 17 27 28Z" fill="currentColor" fillOpacity=".08" />
        <path d="M7 19v9l20 9 26-11v-9L27 28Z" fill="var(--bg)" />
        <path d="M27 28v9M33 9v8l-15 6m15-6 10 4" />
      </g>
      {kind === 'lid' && (
        <path d="M7 11 33 1 53 9v4L27 24 7 15Zm0 0 20 9L53 9M27 24v-4" fill="var(--bg)" />
      )}
      {kind === 'sleeve' && (
        <path d="M20 13 37 6 58 15v12L41 34V22L20 13Z M41 22 58 15" fill="var(--bg)" />
      )}
    </svg>
  )
}
const define = (name, description, fields, component) =>
  defineComponent({ name, description, props: z.object(fields), component })
const nums = { mm: z.number() }
const parts = [
  define(
    'CaseSet',
    'Split a measured stack into equal-size cases and pack the patterns without scaling',
    { total: z.number(), first: z.number(), last: z.number() },
    function SetOffer({ props }) {
      const { v, sets, p } = useContext(Studio)
      const r = rangeOfSets(v)
      return r && r.first === props.first && r.last === props.last && r.total === props.total ? (
        <SetCard range={props} blocked={p.blocked} open={sets} />
      ) : null
    },
  ),
  define(
    'Stack',
    'Turn one measured sample into a repeatable count and check paper capacity',
    { count: z.number(), sample: z.number(), height: z.number() },
    Pile,
  ),
  define(
    'Size',
    'Measured object in millimetres',
    { x: z.number(), y: z.number(), z: z.number() },
    Measures,
  ),
  ...[
    ['OpenFit', 'tray'],
    ['LidFit', 'lid'],
    ['SlideFit', 'sleeve'],
  ].map(([name, mode]) =>
    define(name, 'Interactive allowance for ' + mode, nums, ({ props }) => (
      <Fit props={props} mode={mode} />
    )),
  ),
  define('Cardstock', 'Paper stock thickness', nums, ({ props }) => (
    <Field
      title="Stock"
      now={props.mm}
      keyName="stock"
      options={{ 0.15: '0.15 mm', 0.25: '0.25 mm', 0.4: '0.40 mm', 0.6: '0.60 mm' }}
    />
  )),
  define('Paper', 'Print format', { name: z.string() }, ({ props }) => (
    <Field
      title="Paper"
      now={props.name}
      keyName="paper"
      options={Object.fromEntries(Object.keys(sheets).map((k) => [k, k]))}
    />
  )),
  define('Output', 'Exact-scale sheet count', { n: z.number() }, ({ props: { n } }) => (
    <div className={'fitstatus ' + (!n ? 'bad' : '')} role="status">
      {n ? (
        <>
          <Check />
          Fits on {n} sheet{n > 1 ? 's' : ''} at 100%
        </>
      ) : (
        <>
          <CircleAlert />
          Too large for this sheet
        </>
      )}
    </div>
  )),
  define(
    'FitProof',
    'Test the printer and the two tray sections that fit on a single sheet',
    { count: z.number() },
    function TestFold({ props }) {
      const { p, proof } = useContext(Studio)
      return <ProofCard p={p} count={props.count} open={proof} />
    },
  ),
  define('Gauge', 'Calibrate a physical print with one measured line', nums, Gauge),
  define(
    'TiledMaster',
    'Offer a tracing master on multiple sheets when a continuous part cannot fit',
    { pages: z.number() },
    function ShowMaster({ props }) {
      const { p, master } = useContext(Studio)
      return tiles(p)?.pages.length === props.pages ? <TiledButton p={p} open={master} /> : null
    },
  ),
  define(
    'Refit',
    'List only alternatives that print at the measured size',
    { source: z.string() },
    Repair,
  ),
]
const root = define(
  'Workbench',
  'Ordered, editable construction controls',
  { items: z.array(z.union(parts.map((p) => p.ref))) },
  function Controls({ props }) {
    const render = useRenderNode()
    return <div className="generated">{render(props.items)}</div>
  },
)
const library = createLibrary({ root: 'Workbench', components: [root, ...parts] })
const examples = [
  'A sliding sleeve for 80 cards, 63 × 88 mm. 10 cards measure 3.2 mm.',
  'Open parts tray, 110 x 74 x 24 mm',
  'A gift box with a lid, 7 x 5 x 2 cm',
  'A slide case for 84 x 120 x 28 mm photos',
  initialText,
]
function saveFile(bytes, type, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
function Modal({ title, children, close }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialoginner">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" className="round" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function App() {
  const [history, setHistory] = useState(() => [loadOptions()]),
    v = history.at(-1),
    p = plan(v)
  const [start, setStart] = useState(() => initialSet(v))
  const [modal, setM] = useState(start ? 'set' : ''),
    [request, requestText] = useState(initialText),
    [err, setErr] = useState(''),
    [net, N] = useState(false),
    [message, msg] = useState('')
  const code = program(v),
    cutter = cutPlan(v),
    masterAvailable = !!tiles(p)
  const close = () => {
    setM('')
    setErr('')
  }
  function push(changes) {
    const next = { ...v, ...changes }
    if (JSON.stringify(next) !== JSON.stringify(v)) setHistory([...history.slice(-50), next])
  }
  function make(text) {
    try {
      const guess = infer(text)
      push(guess)
      requestText(text)
      N(false)
      close()
    } catch (e) {
      setErr(e.message)
    }
  }
  const [saving, setSaving] = useState(false)
  const pdf = async () => {
    if (p.blocked || saving) return
    setSaving(true)
    try {
      saveFile(await pdfBytes(p), 'application/pdf', 'Foldwell-' + v.style + '-' + p.paper + '.pdf')
      msg('PDF ready. Print at 100%.')
    } catch {
      msg('Could not prepare the PDF. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  useEffect(() => {
    if (message) {
      const h = setTimeout(() => msg(''), 3400)
      return () => clearTimeout(h)
    }
  }, [message])
  // A shared design contains dimensions only. Never copy a filesystem path or tracking query.
  const originPath =
    location.protocol === 'file:'
      ? 'https://foldwell-paper-lab.huafeihua560.chatgpt.site/'
      : location.origin + location.pathname
  const shareURL = originPath + '#' + encodeDesign(v)
  const share = async () => {
    const url = shareURL
    try {
      await navigator.clipboard.writeText(url)
      msg('Design link copied.')
    } catch {
      setM('share')
    }
  }
  const master = () => setM('master')
  const proof = () => setM('proof')
  const sets = () => {
    setStart(0)
    setM('set')
  }
  return (
    <Studio.Provider value={{ v, p, push, master, proof, sets }}>
      <header>
        <div className="brand">
          <svg width="37" height="37" viewBox="0 0 40 40" fill="#f15220">
            <path d="m1 10 19-9 19 9-19 9Z" />
            <path d="m1 13 17.4 8v17L1 30Z" fill="#c64118" />
            <path d="M21.5 21 39 13v8L21.5 29Zm0 11L32 27v5l-10.5 6Z" />
          </svg>
          Foldwell
        </div>
        <nav>
          <button
            className="guide"
            onClick={() => setM('guide')}
            title="Assembly guide"
            aria-label="How to fold"
          >
            <BookOpen />
            <span>How to fold</span>
          </button>
          <button
            className="share"
            onClick={share}
            aria-label="Copy design link"
            title="Copy design link"
          >
            <Link2 />
          </button>
          <div className="download">
            {masterAvailable ? (
              <button className="primary topMaster" onClick={master}>
                <Layers />
                Join PDF
              </button>
            ) : (
              <button className="primary" onClick={pdf} disabled={p.blocked || saving}>
                <Download />
                {saving ? 'Preparing…' : 'Save PDF'}
              </button>
            )}
            <button className="more" aria-label="Export options" onClick={() => setM('files')}>
              <ChevronDown />
            </button>
          </div>
        </nav>
      </header>
      <div className="studio">
        <aside>
          <div className="row title">
            <h1>Box studio</h1>
            <button
              className="tiny"
              aria-label="Undo"
              title="Undo"
              disabled={history.length < 2}
              onClick={() => setHistory(history.slice(0, -1))}
            >
              <Undo2 />
            </button>
          </div>
          <button className="ask" onClick={() => setM('prompt')}>
            <PenLine />
            Describe your object <span>New</span>
          </button>
          <div className="styleGroup" role="group" aria-label="Construction">
            {Object.entries(styles).map(([k, label]) => (
              <button
                key={k}
                aria-pressed={k === v.style}
                onClick={() => push({ style: k, unsure: false })}
              >
                <ShapeIcon kind={k} />
                {label}
              </button>
            ))}
          </div>
          {v.unsure && (
            <div className="consider">I used an open tray. Choose the closure you prefer.</div>
          )}
          <Renderer
            response={code}
            library={library}
            isStreaming={false}
            onError={(e) => {
              if (e?.length) console.warn('UI parse', e)
            }}
          />
          <button className="inspect" onClick={() => setM('code')}>
            <Code2 />
            Inspect OpenUI
          </button>
        </aside>
        <Viewer key={v.style} v={v} p={p} net={net} setNet={N} openMaster={master} />
      </div>
      {message && !modal && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {modal === 'prompt' && (
        <Modal title="What needs a box?" close={close}>
          <p>Describe the closure and give width × length × height. Use mm, cm or inches.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              make(request)
            }}
          >
            <textarea
              aria-label="Describe the object"
              autoFocus
              maxLength={600}
              value={request}
              onChange={(e) => requestText(e.target.value)}
            />
            {err && (
              <p className="warning" role="alert">
                {err}
              </p>
            )}
            <button className="primary">
              <PenLine />
              Build my box
            </button>
          </form>
          <h3>Try a brief</h3>
          {examples.map((t) => (
            <button key={t} className="example" onClick={() => make(t)}>
              {t}
            </button>
          ))}
          <p className="hint">
            For a stack, measure several items together. Use the same stock throughout. Your request
            stays on this device.
          </p>
        </Modal>
      )}
      {modal === 'code' && (
        <Modal title="The UI behind this box" close={close}>
          <p>
            A small local nearest-neighbour model selects a closure. A unit parser checks
            measurements. A planner compiles the result into this OpenUI Lang program.
          </p>
          <pre>{code}</pre>
          <p>
            The OpenUI React renderer builds the size, fit and paper controls. A measured pile adds
            a Stack control that calculates how many items can fit. If a part cannot print at 100%,
            Refit offers only workable changes. TiledMaster appears when an oversized pattern can be
            joined from 12 sheets or fewer. FitProof counts the full-size sample strips that fit
            beside a two-axis print check. CaseSet adds exact-size patterns for groups of like
            items, when the sample permits a split. All dimensions remain editable.
          </p>
          <a href="./source.zip" download>
            Download the source package
          </a>
        </Modal>
      )}
      {modal === 'set' && (
        <Modal title="Make a set" close={close}>
          <SetStudio v={v} initial={start} designURL={shareURL} save={saveFile} />
        </Modal>
      )}
      {modal === 'proof' && (
        <Modal title="Test the fit" close={close}>
          <ProofStudio v={v} p={p} push={push} save={saveFile} />
        </Modal>
      )}
      {modal === 'master' && (
        <Modal title="Join a paper master" close={close}>
          <TiledExport p={p} save={saveFile} />
        </Modal>
      )}
      {modal === 'files' && (
        <Modal title="Export at actual size" close={close}>
          <p>
            Print the PDF without scaling. The cutter SVG keeps true millimetres even when printer
            compensation changes the PDF. Cut and score are separate layers.
          </p>
          {p.blocked ? (
            tiles(p) ? (
              <TiledButton p={p} open={master} />
            ) : (
              <p className="warning">Select a larger paper for PDF.</p>
            )
          ) : (
            <button className="primary" onClick={pdf}>
              <Printer />
              PDF · {p.sheets.length} sheet{p.sheets.length > 1 ? 's' : ''}
            </button>
          )}
          {cutter.blocked ? (
            <p className="warning">The cutter needs a larger sheet.</p>
          ) : (
            cutter.sheets.map((a, i) => (
              <button
                className="example"
                key={i}
                onClick={() =>
                  saveFile(vectorSheet(cutter, i), 'image/svg+xml', 'Foldwell-' + (i + 1) + '.svg')
                }
              >
                <Scissors /> SVG {i + 1} · {a.map((t) => t.part.name).join(' + ')}
              </button>
            ))
          )}
          {rangeOfSets(v) && <SetCard range={rangeOfSets(v)} open={sets} blocked={p.blocked} />}
          <button className="example" onClick={proof}>
            <Printer />
            Test the fit first
          </button>
          <a href="./source.zip" download>
            Source package
          </a>
        </Modal>
      )}
      {modal === 'guide' && (
        <Modal title="From paper to box" close={close}>
          <ol className="steps">
            <li>
              <b>Check scale.</b> Use the selected stock and print at actual size. Measure the 50 mm
              line before cutting.
            </li>
            <li>
              <b>Score first.</b> Run a blunt scoring tool along each dashed blue line, then cut the
              solid outline.
            </li>
            <li>
              <b>Fold the base.</b> Put the printed side inside. Raise the side walls, fold the
              dotted tabs around the outside of the end walls, then glue.
            </li>
            {v.style === 'lid' ? (
              <li>
                <b>Test the lid.</b> Fold the shallow piece the same way and turn it upside down
                over the dry base.
              </li>
            ) : v.style === 'sleeve' ? (
              <li>
                <b>Fit the sleeve.</b> Wrap the long strip loosely around the dry tray, printed side
                in. Glue only the narrow seam. Check that the tray still slides.
              </li>
            ) : null}
          </ol>
          <p className="hint">
            The preview illustrates motion and colour. The dieline sets the scale. Material
            thickness and fold radius vary, so test one copy before a batch.
          </p>
          <button
            className="primary"
            onClick={() => {
              close()
              N(true)
            }}
          >
            See cut sheet
          </button>
        </Modal>
      )}
      {modal === 'share' && (
        <Modal title="Design link" close={close}>
          <input
            className="shareText"
            value={shareURL}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        </Modal>
      )}
    </Studio.Provider>
  )
}
createRoot(document.getElementById('app')).render(<App />)
