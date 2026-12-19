/* Validate the Python projection independently. No identifiers enter an LLM. */
export const policies = [
  "replan",
  "cache_new",
  "ask_same",
  "repeat",
  "reconcile",
];
export const cells = ["after", "before", "none", "after-busy", "before-busy"];
const quantities = [12, 8, 32, 16, 27, 9, 17, 35, 21, 14];
const sum = (rows, fn) => rows.reduce((a, r) => a + Number(fn(r)), 0);
const ensure = (ok, k) => {
  if (!ok) throw Error("Inconsistent recovery study. Check " + k);
};
const same = (a, b) => !!a && !!b && a.ink === b.ink && a.copies === b.copies;
const valid = (a) =>
  ["indigo", "coral"].includes(a.ink) &&
  Number.isInteger(a.copies) &&
  a.copies > 0 &&
  a.copies <= 200;
const target = (i) => ({
  copies: quantities[i],
  ink: [0, 2, 4, 7, 9].includes(i) ? "indigo" : "coral",
});
const exact = (a, b) => same(a, b) && a.intent === b.intent;
export function sequence(i, key) {
  const at = cells.indexOf(key);
  ensure(at !== -1 && Number.isInteger(i) && i >= 0 && i < 10, "index");
  const base = [0, 1, 4, 2, 3];
  return (i < 5 ? base : base.reverse()).map((j) => policies[(j + i + at) % 5]);
}
export function pick(study, key, i) {
  sequence(i, key);
  const rows = study.trials.filter((r) => r.case === i && r.condition === key);
  ensure(rows.length === 5, "matched cases");
  return policies.map((p) => {
    const found = rows.filter((r) => r.policy === p);
    ensure(found.length === 1, "policy");
    return found[0];
  });
}
export function rollup(xs) {
  return {
    n: xs.length,
    returned: sum(xs, (r) => r.receipt),
    correct: sum(xs, (r) => r.correct),
    fulfilled: sum(
      xs,
      (r) =>
        r.receiptMatches && r.tickets === 1 && r.total === r.expected.copies,
    ),
    busy: sum(xs, (r) => r.outcome === "busy"),
    plans: sum(xs, (r) => r.plans.length),
    matchingPlans: sum(xs, (r) => sum(r.plans, (v) => same(v, r.expected))),
    tokens: sum(xs, (r) => r.tokens),
    over: sum(xs, (r) => r.over),
    short: sum(xs, (r) => r.short),
    writes: sum(xs, (r) => r.writes),
    tickets: sum(xs, (r) => r.tickets),
  };
}
const pad = (i) => String(i).padStart(2, "0");
export function inspectTrial(r, ids, sessions) {
  const { policy: p, condition: c, case: i, spans, plans } = r;
  const original = "intent-" + pad(i);
  const late = c.startsWith("after");
  const retry = c !== "none";
  const busy = c.endsWith("-busy");
  const fresh = ["replan", "cache_new"].includes(p);
  const again = retry && ["replan", "ask_same"].includes(p);
  const read = retry && p === "reconcile";
  const reissue = retry && (!read || !late);
  const stopped = busy && reissue;
  const conflict =
    !stopped && reissue && late && !fresh && !same(plans[0], plans.at(-1));
  const retryKey = original + (fresh ? "-retry" : "");
  const expected = target(i);
  ensure(
    r.slot === sequence(i, c).indexOf(p) &&
      r.pair === "d" + pad(i) + "-" + c &&
      policies.includes(p),
    "schedule",
  );
  ensure(r.locked === busy && same(expected, r.expected), "approved order");
  ensure(plans.length === (again ? 2 : 1) && plans.every(valid), "plans");
  const root = spans[0];
  ensure(
    /^[a-f0-9]{32}$/.test(root.trace) &&
      !ids.has(root.trace) &&
      !root.parent &&
      root.key === null,
    "root trace",
  );
  ensure(root.conversation && !sessions.has(root.conversation), "conversation");
  ids.add(root.trace);
  sessions.add(root.conversation);
  let names = ["press", "chat", "reserve"];
  if (again) names.push("chat");
  if (read) names.push("lookup");
  if (reissue) names.push("reserve");
  const unique = new Set();
  const reason = stopped ? "OperationalError" : conflict ? "KeyConflict" : null;
  ensure(spans.length === names.length, "number of steps");
  spans.forEach((s, j) => {
    ensure(
      s.trace === root.trace &&
        s.conversation === root.conversation &&
        (j === 0 || s.parent === root.span),
      "parents",
    );
    ensure(/^[a-f0-9]{16}$/.test(s.span) && !unique.has(s.span), "span id");
    unique.add(s.span);
    ensure(
      [s.end, s.start].every(Number.isFinite) &&
        s.start >= root.start &&
        s.start <= s.end &&
        s.end <= root.end,
      "containment",
    );
    ensure(j === 0 || s.start >= spans[j - 1].start, "time order");
    let k = names[j];
    if (k === "chat")
      ensure(
        s.kind === "chat" &&
          s.key == null &&
          [s.input, s.output].every((n) => Number.isSafeInteger(n) && n > 0),
        "model call",
      );
    else {
      ensure(
        s.name === k &&
          s.kind === (j ? "execute_tool" : "invoke_agent") &&
          !s.input &&
          !s.output,
        "tool role",
      );
      if (j)
        ensure(
          s.key === (j > 2 && k === "reserve" ? retryKey : original),
          "idempotency key",
        );
    }
    let error =
      j === 2 && retry
        ? "UnknownOutcome"
        : j === 0 || j === spans.length - 1
          ? reason
          : null;
    ensure(s.error === error && s.failed === Boolean(error), "error type");
  });
  ensure(
    r.tokens === sum(spans, (s) => s.input + s.output) &&
      r.writes ===
        sum(spans, (s) => s.kind === "execute_tool" && s.name === "reserve"),
    "work accounting",
  );
  const ledger = [];
  if (late || !retry) ledger.push({ ...plans[0], intent: original });
  if (reissue && !reason && (!late || fresh))
    ledger.push({ ...plans.at(-1), intent: retryKey });
  ensure(
    ledger.length === r.items.length &&
      ledger.length === r.tickets &&
      r.items.every((x, j) => exact(x, ledger[j])),
    "durable receipts",
  );
  const amount = sum(ledger, (x) => x.copies);
  ensure(
    amount === r.total &&
      r.over === Math.max(0, amount - expected.copies) &&
      r.short === Math.max(0, expected.copies - amount),
    "balance",
  );
  const back = reason ? null : ledger.at(-1);
  ensure(
    back ? exact(back, r.returnedItem) : r.returnedItem === null,
    "returned receipt",
  );
  const ok = same(back, expected);
  const approved = !!ok && back.intent === original;
  ensure(
    r.receipt === !!back &&
      r.receiptMatches === ok &&
      r.intentMatches === approved &&
      r.correct === (approved && ledger.length === 1),
    "outcomes",
  );
  ensure(
    r.outcome === (stopped ? "busy" : conflict ? "conflict" : "returned"),
    "reported outcome",
  );
}
export function auditTrials(study) {
  const list = study.trials;
  ensure(study.format === 1 && list.length === 250, "shape");
  const ids = new Set(),
    sessions = new Set();
  const requests = new Map();
  for (const r of list) {
    inspectTrial(r, ids, sessions);
    ensure(
      typeof r.request === "string" &&
        r.request.length > 0 &&
        r.request.length < 220 &&
        (!requests.has(r.case) || requests.get(r.case) === r.request),
      "instruction",
    );
    requests.set(r.case, r.request);
  }
  for (const key of cells) {
    for (let i = 0; i < 10; i++) pick(study, key, i);
    for (const p of policies) {
      const stats = rollup(
        list.filter((r) => r.condition === key && r.policy === p),
      );
      const published = study.summary[key][p];
      ensure(
        Object.entries(stats).every(([k, v]) => published[k] === v),
        "summary " + p + " " + key,
      );
    }
  }
  return {
    count: list.length,
    chats: sum(list, (r) => r.plans.length),
    approvals: requests.size,
    expected: sum(quantities, (x) => x),
    spans: sum(list, (r) => r.spans.length),
  };
}
