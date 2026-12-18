import { arrange, validate } from "./geometry.mjs";
import { roles, goals, eras, isDate, vehicles } from "./stock.mjs";

export const overlaps = ([a, b], [c, d]) => a <= d && c <= b;
export const sameDate = (f, t) =>
  Date.parse(f + "T00:00:00Z") <= Date.parse(t + "T00:00:00Z");
const validId = (s) => typeof s === "string" && /^[A-Z]-\d{2}$/.test(s);
export function parseBrief(q) {
  if (!q || typeof q !== "object") throw Error("Provide a run.");
  const { scene, goal, from, to, van, cap, extra = 0, pins = {} } = q;
  if (
    ![scene, goal, van].every((s) => typeof s === "string") ||
    !Object.hasOwn(eras, scene) ||
    !Object.hasOwn(goals, goal) ||
    !Object.hasOwn(vehicles, van)
  )
    throw Error("Check the scene, goal and vehicle.");
  if (
    !isDate(from) ||
    !isDate(to) ||
    from > to ||
    Date.parse(to) - Date.parse(from) > 13 * 864e5
  )
    throw Error("Use a valid run of 1–14 calendar days, including both dates.");
  if (!Number.isInteger(extra) || extra < 0 || extra > 30)
    throw Error("Use a second-stop allowance of $0–$30.");
  if (!Number.isInteger(cap) || cap < 0 || cap > 3996)
    throw Error("Enter a whole dollar limit from 0 to 3,996.");
  if (
    !pins ||
    typeof pins !== "object" ||
    Array.isArray(pins) ||
    !Object.entries(pins).every(
      ([key, id]) => Object.hasOwn(roles, key) && validId(id),
    )
  )
    throw Error("Invalid item lock.");
  return {
    scene,
    goal,
    from,
    to,
    van,
    cap,
    extra,
    pins: Object.fromEntries(Object.entries(pins).sort()),
  };
}
export function conflict(item, q, holds = []) {
  const days = [q.from, q.to];
  const closed = item.off.find((range) => overlaps(days, range));
  if (closed) return { kind: "away", until: closed[1], from: closed[0] };
  const held = holds.find(
    (r) => r.ids.includes(item.id) && overlaps([r.from, r.to], days),
  );
  return held ? { kind: "held", until: held.to, from: held.from } : null;
}
function costOrder(goal, cost, match, stops, mass) {
  return goal === "cost"
    ? [cost, -match, stops, mass]
    : goal === "light"
      ? [mass, cost, -match, stops]
      : [-match, cost, stops, mass];
}
function compare(a, b) {
  for (let i = 0; i < 4; i++) {
    const v = a.score[i] - b.score[i];
    if (v) return v;
  }
  return a.codes < b.codes ? -1 : a.codes > b.codes ? 1 : 0;
}
// Reuse exactly one packing search for all 31 discrete overhead scenarios.
// A nonnegative fee can never make an initially unaffordable kit affordable.
export function trips(stock, input, holds = []) {
  const q = parseBrief(input);
  const candidates = [];
  solve(stock, { ...q, extra: 0 }, holds, (c) => candidates.push(c));
  const ranges = [],
    points = [];
  for (let extra = 0; extra <= 30; extra++) {
    let best = null;
    for (const c of candidates) {
      const travel = (c.stops - 1) * extra;
      const cost = c.cost + travel;
      if (cost > q.cap) continue;
      const bid = {
        codes: c.codes,
        base: c.cost,
        cost,
        travel,
        match: c.match,
        stops: c.stops,
        mass: c.mass,
        score: costOrder(q.goal, cost, c.match, c.stops, c.mass),
      };
      if (!best || compare(bid, best) < 0) best = bid;
    }
    points.push(best);
    const last = ranges.at(-1);
    if (last && last.best?.codes === best?.codes) last.end = extra;
    else ranges.push({ start: extra, end: extra, best });
  }
  return { ranges, points };
}
export function solve(stock, input, holds = [], onCandidate) {
  const q = parseBrief(input),
    floor = vehicles[q.van];
  const pool = Object.keys(roles).map((key) =>
    stock.filter(
      (a) =>
        a.role === key &&
        (!q.pins[key] || q.pins[key] === a.id) &&
        !conflict(a, q, holds),
    ),
  );
  const empty = Object.keys(roles).filter((_, i) => !pool[i].length);
  if (empty.length)
    return { ok: false, reason: "availability", empty, stats: { checked: 0 } };
  const stats = {
    checked: 0,
    height: 0,
    payload: 0,
    area: 0,
    shape: 0,
    budget: 0,
    feasible: 0,
  };
  const candidates = [];
  let floorCost = Infinity;
  for (const a of pool[0])
    for (const b of pool[1])
      for (const c of pool[2])
        for (const d of pool[3]) {
          const items = [a, b, c, d];
          stats.checked++;
          if (items.some((x) => x.h > floor.h)) {
            stats.height++;
            continue;
          }
          const mass = a.kg + b.kg + c.kg + d.kg;
          if (mass > floor.kg) {
            stats.payload++;
            continue;
          }
          const area = items.reduce((s, x) => s + x.w * x.d, 0);
          if (area > floor.w * floor.d) {
            stats.area++;
            continue;
          }
          const layout = arrange(items, floor);
          if (!layout) {
            stats.shape++;
            continue;
          }
          if (!validate(items, floor, layout))
            throw Error("Failed internal geometry check");
          const stops = new Set(items.map((i) => i.origin)).size;
          const travel = (stops - 1) * q.extra;
          const cost = a.fee + b.fee + c.fee + d.fee + travel;
          floorCost = Math.min(floorCost, cost);
          if (cost > q.cap) {
            stats.budget++;
            continue;
          }
          stats.feasible++;
          const codes = items.map((x) => x.id).join(".");

          const match = items.filter((x) => x.look === q.scene).length;
          const score = costOrder(q.goal, cost, match, stops, mass);
          candidates.push({
            items,
            layout,
            cost,
            travel,
            mass,
            area,
            match,
            codes,
            stops,
            score,
          });
        }
  if (!candidates.length)
    return {
      ok: false,
      reason: Number.isFinite(floorCost) ? "budget" : "vehicle",
      stats,
      floor: Number.isFinite(floorCost) ? floorCost : null,
    };
  if (onCandidate) for (const c of candidates) onCandidate(c);
  candidates.sort(compare);
  return {
    ok: true,
    best: candidates[0],
    next: candidates.slice(1, 4),
    stats,
    floor: floorCost,
  };
}
export function suggested(stock, q, holds, solved) {
  const options = [];
  if (solved.ok) {
    if (solved.best.cost > solved.floor && q.goal !== "cost")
      options.push({
        title: "Save $" + (solved.best.cost - solved.floor),
        patch: { goal: "cost" },
      });
    if (q.goal !== "light") {
      const other = solve(stock, { ...q, goal: "light" }, holds);
      if (other.ok && other.best.mass < solved.best.mass)
        options.push({
          title: "Shed " + (solved.best.mass - other.best.mass) + " kg",
          patch: { goal: "light" },
        });
    }
  } else if (solved.reason === "budget" && solved.floor <= 3996)
    options.push({
      title: "Set limit to $" + solved.floor,
      patch: { cap: solved.floor },
    });
  else if (solved.reason === "vehicle") {
    for (const [name, v] of Object.entries(vehicles))
      if (name !== q.van && solve(stock, { ...q, van: name }, holds).ok) {
        options.push({ title: "Try " + v.name, patch: { van: name } });
        break;
      }
  }
  if (Object.keys(q.pins).length)
    options.push({ title: "Unlock all", patch: { pins: {} } });
  return options;
}
export async function hash(text) {
  const b = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(b), (u) =>
    u.toString(16).padStart(2, "0"),
  ).join("");
}
export function payload(candidate, q) {
  if (!validate(candidate.items, vehicles[q.van], candidate.layout))
    throw Error("Invalid floor plan");
  const { from, to, scene, goal, van, cap, extra } = parseBrief(q);
  const { cost, mass, layout, match } = candidate;
  return {
    from,
    to,
    scene,
    goal,
    van,
    cap,
    extra,
    travel: candidate.travel,
    cost,
    mass,
    match,
    layout,
    ids: candidate.items.map((i) => i.id),
    items: candidate.items.map(
      ({ id, role, name, w, d, h, kg, turn, fee, origin, look }) => ({
        id,
        role,
        name,
        w,
        d,
        h,
        kg,
        turn,
        fee,
        origin,
        look,
      }),
    ),
  };
}
export async function receipt(candidate, q, when = new Date().toISOString()) {
  const data = { request: crypto.randomUUID(), ...payload(candidate, q) };
  const digest = await hash(JSON.stringify([when, data]));
  return {
    kind: "prop-relay/1",
    ref: "PR-" + digest.slice(0, 10).toUpperCase(),
    digest,
    when,
    ...data,
  };
}
export function summarize(answer) {
  if (!answer.ok) return answer;
  const { items, cost, mass, match, stops, layout, codes } = answer.best;
  return {
    ok: true,
    plan: codes,
    travel: answer.best.travel,
    items: items.map(({ id, name, fee, origin, role }) => ({
      id,
      name,
      fee,
      origin,
      role,
    })),
    layout,
    cost,
    mass,
    match,
    stops,
    floor: answer.floor,
    stats: answer.stats,
  };
}
