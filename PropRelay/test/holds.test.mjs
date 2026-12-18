import { loft } from "../src/loft.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  Desk,
  resolveLedger,
  MemoryBook,
  verifyReceipt,
} from "../src/desk.mjs";
import { home } from "../src/stock.mjs";

test("a denied dialog does not change the desk or ledger", async () => {
  const desk = new Desk(new MemoryBook());
  const rev = desk.view.rev;
  let card;
  const result = await desk.propose(async (v) => {
    card = v;
    return false;
  });
  assert.equal(result.status, "denied");
  assert.equal(rev, desk.view.rev);
  assert.equal(card.cost, 77);
  assert.equal(desk.view.holds.length, 0);
});
test("a human sees the exact snapshot. A changed budget invalidates the granted approval", async () => {
  const d = new Desk(new MemoryBook());
  const result = await d.propose(async (card) => {
    assert.equal(card.items.length, 4);
    assert.equal(card.from, "2027-02-12");
    d.adjust({ cap: 70 });
    return true;
  });
  assert.equal(result.status, "failed");
  assert.equal(d.view.holds.length, 0);
});
test("two windows compete to hold the same dates and only one whole kit is committed", async () => {
  const book = new MemoryBook(),
    a = new Desk(book),
    b = new Desk(book);
  const [first, second] = await Promise.all(
    [a, b].map((d) => d.propose(() => true)),
  );
  assert.deepEqual([first.status, second.status].sort(), [
    "failed",
    "succeeded",
  ]);
  const list = await book.list();
  assert.equal(list.length, 1);
  assert.ok(await verifyReceipt(list[0]));
  assert.equal(await verifyReceipt({ ...list[0], cost: 0 }), false);
  await b.refresh();
  assert.equal(b.view.holds.length, 1);
  const denied = await b.release(list[0].ref, () => false);
  assert.equal(denied.status, "denied");
  const result = await b.release(list[0].ref, () => true);
  assert.equal(result.status, "succeeded");
  assert.equal(b.view.holds.length, 0);
});
test("a lost acknowledgement is unknown and must not be repeated without ledger inspection", async () => {
  const book = new MemoryBook();
  let writes = 0;
  const d = new Desk({
    list: () => book.list(),
    append: async (r) => {
      writes++;
      await book.append(r);
      throw Error("interrupted");
    },
  });
  assert.equal((await d.propose(() => true)).status, "unknown");
  assert.equal((await d.propose(() => true)).status, "failed");
  assert.equal(writes, 1);
  await d.refresh();
  assert.equal(d.view.holds.length, 1);
});
test("unmet budget is recovered only with validated external data", () => {
  const d = new Desk(new MemoryBook());
  d.adjust({ cap: 50 });
  assert.equal(d.view.plan.floor, 53);
  assert.equal(d.view.plan.ok, false);
  assert.throws(() => d.attach([{ origin: "mine" }]));
  assert.equal(d.view.plan.ok, false);
  d.attach(loft);
  assert.equal(d.view.plan.best.cost, 49);
  assert.equal(d.view.plan.best.match, 4);
  d.pin("seat", "A-01");
  assert.equal(d.view.plan.best.cost, 50);
  d.adjust({ cap: 49 });
  assert.equal(d.view.plan.ok, false);
  d.detach();
  assert.equal(d.view.stock.length, 12);
});
test("lookups cannot commit a quote, set fields outside the schema or inject data", () => {
  const d = new Desk(new MemoryBook());
  const old = d.view.rev;
  assert.equal(d.preview({ cap: 50 }).ok, false);
  assert.equal(d.view.rev, old);
  assert.throws(() => d.preview({ secret: "never" }));
  assert.throws(() => d.preview({ cap: "12" }));
  const copy = d.view;
  copy.q.cap = 3;
  copy.stock.length = 0;
  assert.equal(d.view.q.cap, 85);
  assert.equal(d.view.stock.length, 12);
});
test("no duplicate hold, duplicate request ID or unlocked partial reservation", async () => {
  const b = new MemoryBook(),
    d = new Desk(b);
  const v = await d.propose(() => true);
  assert.ok(v.ok);
  const [r] = await b.list();
  assert.equal(resolveLedger([r], r).kind, "same");
  assert.equal(resolveLedger([r], { ...r, digest: "wrong" }).kind, "refused");
  assert.equal(resolveLedger([r], { ...r, ref: "different" }).kind, "refused");
});
test("a catalog can be imported as a replacement without changing published inventory", () => {
  const d = new Desk(new MemoryBook());
  const imported = home.map((x) => ({
    ...x,
    id: String.fromCharCode(x.id.charCodeAt(0) + 8) + x.id.slice(1),
    origin: "local",
  }));
  d.replace(imported);
  assert.equal(d.view.stock.length, 12);
  assert.equal(d.view.plan.best.items[0].origin, "local");
  assert.throws(() => d.attach(loft));
  d.reset();
  assert.equal(d.view.plan.best.items[0].origin, "house");
});
