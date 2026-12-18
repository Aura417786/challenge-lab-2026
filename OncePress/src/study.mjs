export const faults = ["after", "before", "none"];
export const strategies = ["replan", "reconcile"];
export const ordinal = (i) => String(i + 1).padStart(2, "0");
export const duration = (s) => (s.end - s.start) * 1000;
export const since = (t, s) => (s.start - t.spans[0].start) * 1000;
const requireFact = (b, reason) => {
  if (!b) throw Error("Invalid replay: " + reason);
};
const sum = (rows, fn) => rows.reduce((total, r) => total + Number(fn(r)), 0);

export function metrics(trial) {
  const spans = trial.spans;
  return {
    calls: sum(spans, (s) => s.kind === "chat"),
    tools: sum(spans, (s) => s.kind === "execute_tool"),
    tokens: sum(spans, (s) => s.input + s.output),
    timeouts: sum(spans, (s) => s.error === "UnknownOutcome"),
    extra: trial.total - trial.copies,
    elapsed: trial.elapsed,
  };
}

export function pairs(study, fault) {
  const groups = new Map();
  for (const trial of study.trials.filter((t) => t.fault === fault)) {
    if (!groups.has(trial.pair)) groups.set(trial.pair, []);
    const row = groups.get(trial.pair);
    const index = strategies.indexOf(trial.policy);
    requireFact(index >= 0 && !row[index], "duplicate policy or unknown run");
    row[index] = trial;
  }
  const ordered = [...groups.keys()].sort().map((k) => groups.get(k));
  for (const [a, b] of ordered) {
    requireFact(
      a &&
        b &&
        a.order !== b.order &&
        [a.order, b.order].every((k) => k === 0 || k === 1),
      "broken pair",
    );
    requireFact(
      ["ink", "request", "copies", "fault", "pair"].every((k) => a[k] === b[k]),
      "mismatched inputs",
    );
  }
  return ordered;
}

export function audit(study) {
  const seen = new Set(),
    conversations = new Set();
  let models = 0,
    timeouts = 0,
    n = 0;
  for (const fault of faults) {
    const runs = pairs(study, fault);
    requireFact(
      runs.length && (n === 0 || n === runs.length),
      "unmatched conditions",
    );
    n = runs.length;
    for (const group of runs)
      for (const trial of group) {
        const root = trial.spans[0],
          spans = new Set();
        requireFact(
          root.kind === "invoke_agent" &&
            !root.parent &&
            /^[0-9a-f]{32}$/.test(root.trace) &&
            !seen.has(root.trace),
          "invalid root",
        );
        requireFact(
          root.conversation && !conversations.has(root.conversation),
          "reused conversation",
        );
        seen.add(root.trace);
        conversations.add(root.conversation);
        let end = root.start;
        for (const s of trial.spans) {
          requireFact(
            s.trace === root.trace &&
              s.conversation === root.conversation &&
              !spans.has(s.span),
            "crossed trace",
          );
          requireFact(
            s === root ||
              (["chat", "execute_tool"].includes(s.kind) &&
                s.parent === root.span),
            "wrong parent",
          );
          requireFact(
            s.start >= end && s.end >= s.start && s.end <= root.end,
            "invalid timing",
          );
          requireFact(
            [s.input, s.output].every(
              (v) =>
                Number.isInteger(v) && (s.kind === "chat" ? v > 0 : v === 0),
            ),
            "invalid usage",
          );
          if (s !== root) end = s.end;
          spans.add(s.span);
        }
        const m = metrics(trial);
        requireFact(
          Math.abs(duration(root) - m.elapsed) < 0.0051 &&
            m.tokens === trial.tokens,
          "inconsistent counters",
        );
        requireFact(
          m.timeouts === (fault === "none" ? 0 : 1),
          "unexpected timeout count",
        );
        requireFact(
          trial.correct === (trial.extracted && trial.total === trial.copies),
          "mismatched business outcome",
        );
        models += m.calls;
        timeouts += m.timeouts;
      }
  }
  requireFact(seen.size === study.trials.length, "unknown trials");
  return { trials: seen.size, pairs: n * 3, models, timeouts };
}

export function summary(group, index) {
  const rows = group.map((g) => g[index]),
    n = rows.length;
  const sorted = rows.map((t) => t.elapsed).sort((a, b) => a - b);
  return {
    n,
    correct: sum(rows, (t) => t.correct),
    debits: sum(rows, (t) => t.total),
    requested: sum(rows, (t) => t.copies),
    extra: sum(rows, (t) => metrics(t).extra),
    tokens: sum(rows, (t) => t.tokens),
    calls: sum(rows, (t) => metrics(t).calls),
    timeouts: sum(rows, (t) => metrics(t).timeouts),
    median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    p95: sorted[Math.ceil(0.95 * n) - 1],
  };
}
