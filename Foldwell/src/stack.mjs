import { plan } from './paper.mjs'

// The sample is a complete stack of like items. A measured pile is more
// repeatable with a ruler than a single card. Keep integer micrometres.
function limits({ sample, height }) {
  const microns = Math.round(height * 1000)
  if (
    !Number.isInteger(sample) ||
    sample < 1 ||
    sample > 9999 ||
    !Number.isFinite(height) ||
    Math.abs(microns - height * 1000) > 0.00001 ||
    microns < 1 ||
    microns > 1_000_000
  )
    throw RangeError('Measure a stack of 1 to 9999 items, in millimetres.')
  // Only offer counts with an actual depth of 5–1000 mm.
  const min = Math.ceil((5000 * sample) / microns)
  const max = Math.min(Math.floor((1000000 * sample) / microns), 9999)
  return { microns, min, max }
}
export function depth(stack) {
  const { microns, min, max } = limits(stack)
  if (!Number.isInteger(stack.count) || stack.count < min || stack.count > max)
    throw RangeError('Choose a count from 1 to 9999 that makes a stack between 5 and 1000 mm.')
  // Round up to the next hundredth before planning the net.
  return Math.ceil((microns * stack.count) / (10 * stack.sample)) / 100
}
export function withCount(v, count) {
  if (!v.stack) throw Error('Measure a sample stack first.')
  const stack = { ...v.stack, count }
  return { ...v, stack, z: depth(stack) }
}
export function capacity(v) {
  const { min, max } = limits(v.stack)
  let low = min,
    high = max,
    fit = 0
  // Every part dimension is constant or nondecreasing in object height.
  // If a rotated layout works for n, it still works for all valid k < n.
  // A valid layout may use a second sheet. Exclude tracing masters.
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    if (plan(withCount(v, mid)).blocked) high = mid - 1
    else {
      fit = mid
      low = mid + 1
    }
  }
  return { min, max, fit }
}

const keys = ['x', 'y', 'z', 'stock', 'gap', 'style', 'paper']
export function encodeDesign(v) {
  const query = new URLSearchParams(keys.map((k) => [k, v[k]]))
  if (v.stack) for (const k of ['count', 'sample', 'height']) query.set(k, v.stack[k])
  return query.toString()
}
export function loadDesign(hash) {
  const pairs = new URLSearchParams(hash.replace(/^#/, ''))
  if (!keys.every((k) => pairs.has(k) && pairs.get(k))) throw Error('Missing dimensions.')
  const v = Object.fromEntries(keys.map((k, j) => [k, j < 5 ? Number(pairs.get(k)) : pairs.get(k)]))
  v.calibration = 50
  v.unsure = false
  v.stack = null
  if (['count', 'sample', 'height'].some((k) => pairs.has(k))) {
    v.stack = {
      count: +pairs.get('count'),
      sample: +pairs.get('sample'),
      height: +pairs.get('height'),
    }
    if (depth(v.stack) !== v.z) throw Error('Object height differs from sample.')
  }
  if (![0.15, 0.25, 0.4, 0.6].includes(v.stock) || v.gap > 5 || !Number.isInteger(v.gap * 4))
    throw Error('Unknown stock or gap.')
  plan(v)
  return v
}
