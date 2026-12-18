import { loft } from "../src/loft.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { home, brief, vehicles, validateCatalog } from "../src/stock.mjs";
import { solve, receipt, parseBrief, overlaps } from "../src/planner.mjs";
import { validate } from "../src/geometry.mjs";
test("role-complete winner, van certificate and cost floor match independently", () => {
  const a = solve(home, brief);
  assert.equal(a.ok, true);
  assert.deepEqual(
    new Set(a.best.items.map((i) => i.role)),
    new Set(["seat", "light", "phone", "case"]),
  );
  assert.ok(validate(a.best.items, vehicles[brief.van], a.best.layout));
  assert.equal(
    a.best.cost,
    a.best.items.reduce((n, i) => n + i.fee, 0),
  );
  const b = solve([...home, ...loft], { ...brief, goal: "cost" });
  assert.ok(b.best.cost < solve(home, { ...brief, goal: "cost" }).best.cost);
});
test("date arithmetic is strict and inclusive", () => {
  assert.equal(
    overlaps(["2027-01-01", "2027-01-07"], ["2027-01-07", "2027-01-15"]),
    true,
  );
  assert.equal(
    overlaps(["2027-01-01", "2027-01-06"], ["2027-01-07", "2027-01-15"]),
    false,
  );
  for (const opts of [
    { from: "2027-02-29" },
    { to: "2027-01-01" },
    { to: "2028-01-01" },
    { cap: Infinity },
    { goal: "magic" },
    { van: "toString" },
    { pins: { seat: "?" } },
  ])
    assert.throws(() => parseBrief({ ...brief, ...opts }));
});
test("two room sources are validated as data, not executable configuration", () => {
  assert.deepEqual(validateCatalog(home, "house"), home);
  for (const items of [
    [...home, home[0]],
    [{ ...home[0], w: 0 }],
    [{ ...home[0], fee: -1 }],
    [{ ...home[0], name: "<script>" }],
    [{ ...home[0], role: "constructor" }],
    [{ ...loft[0] }],
  ])
    assert.throws(() => validateCatalog(items, "house"));
});
test("a cheaper vehicle, budget failure and stale pin stay explainable", () => {
  const best = solve(home, { ...brief, goal: "cost" }).best;
  const short = solve(home, { ...brief, cap: best.cost - 1 });
  assert.equal(short.ok, false);
  assert.equal(short.reason, "budget");
  assert.equal(short.floor, best.cost);
  const blocked = solve(home, { ...brief, pins: { seat: "Z-99" } });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "availability");
});
test("a private hold removes stock while a non-overlapping request can reuse it", async () => {
  const first = solve(home, brief).best;
  const r = await receipt(first, brief, "2026-12-17T12:00:00Z");
  const next = solve(home, brief, [r]);
  assert.ok(!next.ok || !next.best.items.some((i) => r.ids.includes(i.id)));
  const later = solve(
    home,
    { ...brief, from: "2027-03-01", to: "2027-03-04" },
    [r],
  );
  assert.ok(later.ok);
  assert.ok(later.best.items.some((i) => r.ids.includes(i.id)));
});
