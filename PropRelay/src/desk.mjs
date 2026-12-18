import {
  vehicles,
  brief,
  home,
  roles,
  eras,
  validateCatalog,
} from "./stock.mjs";
import {
  solve,
  parseBrief,
  conflict,
  summarize,
  hash,
  receipt,
  overlaps,
  suggested,
} from "./planner.mjs";
import { validate } from "./geometry.mjs";

const clone = structuredClone;
const failed = (reason) => ({ ok: false, status: "failed", reason });
const declined = () => ({
  ok: false,
  status: "denied",
  reason: "Declined. Nothing changed.",
});
const checkOutcome = () => ({
  ok: false,
  status: "unknown",
  reason: "Outcome unknown. Reopen the ledger before trying again.",
});
export function resolveLedger(list, next) {
  const same = list.find((r) => r.ref === next.ref);
  if (same) return { kind: same.digest === next.digest ? "same" : "refused" };
  if (list.length >= 180) return { kind: "refused" };
  if (
    list.some(
      (r) =>
        r.ids.some((id) => next.ids.includes(id)) &&
        overlaps([next.from, next.to], [r.from, r.to]),
    )
  )
    return { kind: "refused" };
  return { kind: "append" };
}
export async function verifyReceipt(r) {
  try {
    const { kind, when, digest, ref, ...data } = r;
    parseBrief(data);
    if (
      kind !== "prop-relay/1" ||
      !Array.isArray(data.items) ||
      data.items.length !== 4 ||
      !Object.keys(roles).every(
        (k, i) => data.items[i].role === k && data.items[i].id === data.ids[i],
      )
    )
      return false;
    if (
      typeof when !== "string" ||
      !Number.isFinite(Date.parse(when)) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(when) ||
      typeof data.request !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        data.request,
      )
    )
      return false;
    if (
      !Array.isArray(data.ids) ||
      data.ids.length !== 4 ||
      new Set(data.ids).size !== 4
    )
      return false;
    for (const i of data.items) {
      if (
        typeof i.id !== "string" ||
        !/^[A-Z]-[0-9]{2}$/.test(i.id) ||
        typeof i.name !== "string" ||
        !/^[\p{L}\p{M}\p{N} &.'’()#-]{1,38}$/u.test(i.name) ||
        !i.name.trim()
      )
        return false;
      if (
        ![i.w, i.d, i.h, i.kg, i.fee].every(
          (v) => Number.isSafeInteger(v) && v <= 999,
        ) ||
        Math.min(i.w, i.d, i.h, i.kg) < 1 ||
        i.fee < 0 ||
        typeof i.turn !== "boolean"
      )
        return false;
      if (
        !["house", "loft", "local"].includes(i.origin) ||
        !{ house: "ABCD", loft: "EFGH", local: "IJKLMNOPQRSTUVWXYZ" }[
          i.origin
        ].includes(i.id[0]) ||
        !Object.hasOwn(eras, i.look)
      )
        return false;
    }
    if (data.match !== data.items.filter((i) => i.look === data.scene).length)
      return false;
    const floor = vehicles[data.van];
    if (
      !validate(data.items, floor, data.layout) ||
      data.items.some((x) => x.h > floor.h)
    )
      return false;
    const sum = (k) => data.items.reduce((s, i) => s + i[k], 0);
    if (
      data.travel !==
        (new Set(data.items.map((i) => i.origin)).size - 1) * data.extra ||
      sum("fee") + data.travel !== data.cost ||
      data.cost > data.cap ||
      sum("kg") !== data.mass ||
      data.mass > floor.kg
    )
      return false;
    return (
      (await hash(JSON.stringify([when, data]))) === digest &&
      ref === "PR-" + digest.slice(0, 10).toUpperCase()
    );
  } catch {
    return false;
  }
}
export class MemoryBook {
  #list = [];
  async list() {
    return clone(this.#list);
  }
  async append(r) {
    const verdict = resolveLedger(this.#list, r);
    if (verdict.kind === "append") this.#list.push(clone(r));
    return verdict;
  }
  async remove(ref) {
    const count = this.#list.length;
    this.#list = this.#list.filter((r) => r.ref !== ref);
    return count !== this.#list.length;
  }
}
export class BrowserBook {
  #handle;
  async database() {
    if (this.#handle) return this.#handle;
    this.#handle = await new Promise((resolve, reject) => {
      const open = indexedDB.open("prop-relay-desk", 1);
      open.onupgradeneeded = () =>
        open.result.createObjectStore("holds", { keyPath: "ref" });
      open.onerror = () => reject(Error("Cannot open the local ledger."));
      open.onblocked = () =>
        reject(Error("A different tab is holding the local ledger."));
      open.onsuccess = () => resolve(open.result);
    });
    return this.#handle;
  }
  async transact(mode, fn) {
    const db = await this.database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("holds", mode),
        store = tx.objectStore("holds");
      let result;
      const query = store.getAll();
      query.onsuccess = () => {
        try {
          result = fn(query.result, store);
        } catch {
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(Error("Ledger interrupted."));
      tx.onerror = () => reject(Error("Ledger failed."));
    });
  }
  list() {
    return this.transact("readonly", (a) => a);
  }
  append(r) {
    return this.transact("readwrite", (a, store) => {
      const decision = resolveLedger(a, r);
      if (decision.kind === "append") store.add(r);
      return decision;
    });
  }
  remove(ref) {
    return this.transact("readwrite", (a, store) => {
      if (!a.some((r) => r.ref === ref)) return false;
      store.delete(ref);
      return true;
    });
  }
}
export class Desk {
  #book;
  #holds = [];
  #q = clone(brief);
  #stock = validateCatalog(home, "house");
  #plan = solve(this.#stock, this.#q);
  #rev = 1;
  #unverified = false;
  #writing = false;
  constructor(store = new BrowserBook(), notify = () => {}) {
    this.#book = store;
    this.notify = notify;
  }
  get view() {
    return clone({
      rev: this.#rev,
      q: this.#q,
      stock: this.#stock,
      holds: this.#holds,
      plan: this.#plan,
      unknown: this.#unverified,
    });
  }
  choices() {
    return suggested(this.#stock, this.#q, this.#holds, this.#plan);
  }
  #draw() {
    this.#plan = solve(this.#stock, this.#q, this.#holds);
    this.#rev++;
    this.notify();
  }
  async refresh() {
    const list = await this.#book.list();
    if (!(await Promise.all(list.map(verifyReceipt))).every(Boolean))
      throw Error(
        "A stored receipt failed verification. No further write is safe.",
      );
    this.#holds = list;
    this.#unverified = false;
    this.#draw();
  }
  adjust(patch) {
    this.#q = parseBrief({ ...this.#q, ...patch });
    this.#draw();
  }
  pin(role, id) {
    if (!Object.hasOwn(roles, role)) throw Error("Invalid role.");
    const pins = { ...this.#q.pins };
    if (id == null || pins[role] === id) delete pins[role];
    else if (this.#stock.some((i) => i.id === id && i.role === role))
      pins[role] = id;
    else throw Error("The requested prop is not in this catalog.");
    this.adjust({ pins });
  }
  reset() {
    this.#stock = validateCatalog(home, "house");
    this.#q = clone(brief);
    this.#draw();
  }
  replace(items) {
    const local = validateCatalog(items, "local");
    if (!Object.keys(roles).every((k) => local.some((i) => i.role === k)))
      throw Error("Provide each of the four roles.");
    this.#stock = local;
    this.adjust({ pins: {} });
  }
  attach(items) {
    const peer = validateCatalog(items, "loft");
    if (this.#stock.some((a) => a.origin === "local"))
      throw Error(
        "Use a separate desk for the imported catalog. Reset the sample to link a partner.",
      );
    this.#stock = [...this.#stock.filter((i) => i.origin === "house"), ...peer];
    this.#draw();
  }
  detach() {
    this.#stock = this.#stock.filter((i) => i.origin !== "loft");
    const pins = Object.fromEntries(
      Object.entries(this.#q.pins).filter(([, id]) =>
        this.#stock.some((x) => x.id === id),
      ),
    );
    this.adjust({ pins });
  }
  preview(values = {}) {
    if (
      !values ||
      typeof values !== "object" ||
      Array.isArray(values) ||
      Object.keys(values).some((k) => !["van", "cap", "goal"].includes(k))
    )
      throw Error("The preview accepts van, goal and cap only.");
    const request = parseBrief({ ...this.#q, ...values });
    const p = Object.keys(values).length
      ? solve(this.#stock, request, this.#holds)
      : this.#plan;
    return {
      run: request,
      revision: this.#rev,
      roomSize: this.#stock.length,
      temporary: Object.keys(values).length > 0,
      ...summarize(p),
    };
  }
  available(role) {
    if (role !== undefined && !Object.hasOwn(roles, role))
      throw Error("Unknown role.");
    return this.#stock
      .filter((i) => !role || role === i.role)
      .map((i) => ({
        id: i.id,
        name: i.name,
        fee: i.fee,
        look: i.look,
        room: i.origin,
        role: i.role,
        kg: i.kg,
        cm: [i.w, i.d, i.h],
        unavailable: conflict(i, this.#q, this.#holds),
      }));
  }
  async propose(confirm, { signal, expected = this.#rev } = {}) {
    if (this.#writing || this.#unverified)
      return failed("Check your local holds first.");
    if (!this.#plan.ok) return failed("There is no complete kit on screen.");
    if (expected !== this.#rev)
      return failed("The run changed. Read the current quote.");
    this.#writing = true;
    let started = false;
    try {
      const row = await receipt(this.#plan.best, this.#q);
      if (!(await verifyReceipt(row)))
        return failed("The floor proof did not check out.");
      if (signal?.aborted || expected !== this.#rev)
        return failed("The quote has expired.");
      const approved = await confirm(clone(row));
      if (approved !== true) return declined();
      if (signal?.aborted || this.#rev !== expected)
        return failed("The plan changed. Review the updated plan.");
      started = true;
      const decision = await this.#book.append(row);
      await this.refresh();
      if (decision.kind === "refused")
        return failed(
          "Stock changed in another window or the ledger is full. Nothing was saved by this request.",
        );
      return {
        ok: true,
        status: "succeeded",
        scope: "local browser only",
        receipt: row.ref,
        ids: row.ids,
        cost: row.cost,
        from: row.from,
        to: row.to,
      };
    } catch {
      if (started) {
        this.#unverified = true;
        this.notify();
        return checkOutcome();
      }
      return failed("The decision could not be recorded.");
    } finally {
      this.#writing = false;
    }
  }
  async release(ref, confirm) {
    if (this.#writing || this.#unverified)
      return failed("Inspect the ledger first.");
    const r = this.#holds.find((x) => x.ref === ref);
    if (!r) return failed("This reference is not in the ledger.");
    this.#writing = true;
    let started = false;
    try {
      if ((await confirm(clone(r))) !== true) return declined();
      started = true;
      const ok = await this.#book.remove(ref);
      await this.refresh();
      return ok
        ? { ok: true, status: "succeeded", ref }
        : failed("Already released in another tab.");
    } catch {
      if (started) {
        this.#unverified = true;
        this.notify();
        return checkOutcome();
      }
      return failed("No release was recorded.");
    } finally {
      this.#writing = false;
    }
  }
}
