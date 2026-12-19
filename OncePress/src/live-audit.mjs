import { policies, cells, inspectTrial } from "./recovery.mjs";

export const pairs = {
  read: ["repeat", "reconcile"],
  key: ["cache_new", "repeat"],
  plan: ["replan", "cache_new"],
  ask: ["replan", "ask_same"],
  stable: ["ask_same", "repeat"],
  bundle: ["replan", "reconcile"],
};
const prompts = [
  "Please hold twelve prints in indigo for my zine.",
  "Run me off 8 copies with coral ink.",
  "Reserve thirty-two indigo posters.",
  "Coral for all sixteen of my handbills, please.",
  "I decided on indigo ink. I need 27 prints.",
  "Save nine impressions in coral.",
  "Seventeen coral postcards, please.",
  "Please set aside 35 copies. Use indigo ink.",
  "I need twenty-one prints, all coral.",
  "One run of 14 indigo flyers.",
];
const check = (ok, note) => {
  if (!ok) throw new Error("Capture check failed. Review " + note + ".");
};
export const isTour = (setup) => setup.pair === "tour";
export function orderOf(set, condition) {
  check(cells.includes(condition), "condition");
  return isTour(set)
    ? cells.flatMap((c) =>
        (c === "after" ? policies : pairs.read).map((p) => [c, p]),
      )
    : pairs[set.pair].map((p) => [condition, p]);
}
export function auditCapture(book, partial = false) {
  check(book.format === "oncepress-live/1", "file type");
  const { setup: b, rows, complete: end } = book;
  check(
    b?.type === "setup" &&
      Number.isInteger(b.order) &&
      b.order >= 1 &&
      b.order <= 10 &&
      b.request === prompts[b.order - 1],
    "order",
  );
  check(
    Number.isFinite(Date.parse(b.started)) && /^\d+\.\d+\.\d+$/.test(b.sentry),
    "run metadata",
  );
  check(
    ["local only", "local + forwarding requested"].includes(b.transport),
    "transport",
  );
  check(isTour(b) || Object.hasOwn(pairs, b.pair), "policy");
  check(
    Array.isArray(rows) &&
      rows.length <= b.count &&
      b.count === (isTour(b) ? 13 : 2),
    "record count",
  );
  if (!partial || end) check(rows.length === b.count, "completed policy set");
  const expected = orderOf(b, rows[0]?.condition || "after");
  const ids = new Set(),
    sessions = new Set();
  let calls = 0,
    tokens = 0,
    spans = 0;
  rows.forEach((r, i) => {
    check(
      r.case === b.order - 1 && r.request === b.request && r.number === i + 1,
      "case",
    );
    check(
      r.expected.ink === b.expected.ink &&
        r.expected.copies === b.expected.copies,
      "target",
    );
    check(
      r.policy === expected[i][1] && r.condition === expected[i][0],
      "order of runs",
    );
    check(Number.isFinite(r.wallMs) && r.wallMs >= 0, "wall clock");
    inspectTrial({ ...r, slot: r.designSlot }, ids, sessions);
    check(/^press-[a-f0-9]{16}$/.test(r.spans[0].conversation), "conversation");
    check(
      r.spans.every(
        (s) =>
          s.kind !== "chat" ||
          (typeof s.name === "string" && s.name.length <= 128),
      ),
      "model label",
    );
    tokens += r.tokens;
    calls += r.plans.length;
    spans += r.spans.length;
  });
  if (!partial || end) {
    check(end?.type === "complete" && end.traces === rows.length, "traces");
    check(
      end.spans === spans && end.tokens === tokens && end.modelCalls === calls,
      "calls and tokens",
    );
    check(Date.parse(end.ended) >= Date.parse(b.started), "timestamps");
  }
  return { calls, tokens, spans };
}
export function decodeEvents(events) {
  check(Array.isArray(events) && events.length <= 6, "live event count");
  if (events.length === 0) return null;
  if (events.at(-1).type === "failed")
    throw new Error("The agent stopped. See the local terminal for details.");
  const b = { format: "oncepress-live/1", setup: events[0], rows: [] };
  check(!isTour(b.setup) && b.setup.transport === "local only", "local stream");
  const pending = [];
  for (let i = 1; i < events.length; i++) {
    const e = events[i];
    if (i === 5) {
      check(e.type === "complete", "end");
      b.complete = e;
    } else if (i % 2) {
      check(
        e.type === "begin" && e.number === pending.length + 1,
        "start order",
      );
      const plan = orderOf(b.setup, pending[0]?.condition || e.condition);
      check(
        e.condition === plan[pending.length][0] &&
          e.policy === plan[pending.length][1],
        "start policy",
      );
      pending.push(e);
    } else {
      const before = events[i - 1];
      check(
        e.type === "result" &&
          e.row.condition === before.condition &&
          e.row.policy === before.policy,
        "completed policy",
      );
      b.rows.push(e.row);
    }
  }
  const count = auditCapture(b, true);
  return {
    book: b,
    condition: pending[0]?.condition,
    started: pending.length,
    count,
  };
}
