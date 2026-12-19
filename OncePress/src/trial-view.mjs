import { auditTrials, pick, policies, rollup } from "./recovery.mjs";
import evidence from "../isolation.json";
import "./trial.css";

const options = {
  plan: ["replan", "cache_new"],
  stable: ["ask_same", "repeat"],
  ask: ["replan", "ask_same"],
  key: ["cache_new", "repeat"],
  read: ["repeat", "reconcile"],
};
const factor = (k) => ({ ask: "key", stable: "plan" })[k] || k;
const titles = {
  replan: ["Ask again", "New key", "Write again"],
  cache_new: ["Save plan", "New key", "Write again"],
  ask_same: ["Ask again", "Keep key", "Write again"],
  repeat: ["Save plan", "Keep key", "Write again"],
  reconcile: ["Save plan", "Keep key", "Look up first"],
};
const anchors = {
  lock: ["read", "after", true],
  missing: ["read", "before", true],
  key: ["key", "after", false],
  cost: ["plan", "after", false],
};
const count = (n) => n.toLocaleString("en-US");
const alpha = (p) => String.fromCharCode(65 + policies.indexOf(p));
const escape = (v) =>
  String(v).replace(
    /[<>"&']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "&": "&amp;" })[
        c
      ],
  );
function stepName(s) {
  if (s.kind === "chat") return "Plan";
  if (s.kind === "invoke_agent") return "Agent";
  return s.name === "reserve" ? "Reserve" : "Lookup";
}
const state = (s) =>
  ({
    OperationalError: "Busy",
    KeyConflict: "Conflict",
    UnknownOutcome: "Timeout",
  })[s.error] || "OK";
const qty = (name, n, u = "", cls = "") =>
  `<div class="${cls}"><dt>${name}</dt><dd>${count(n)}${u ? `<small>${u}</small>` : ""}</dd></div>`;
const warning = (a, b) => (a !== b ? "rq-warn" : "");
function sentence(kind, c, a, b, expect) {
  if (c === "none")
    return [
      "The recovery path stayed idle.",
      "All policies make one plan and one reservation attempt per order when no timeout occurs.",
    ];
  if (factor(kind) === "plan")
    return [
      `${count(a.tokens - b.tokens)} fewer model tokens. ${a.over === b.over ? "Same excess debit." : "Check the changed amount."}`,
      `Saving the plan avoids ${a.plans - b.plans} extra calls. Both policies retry with ${kind === "stable" ? "the original key" : "a new key"}. Together the ten orders asked for ${expect} credits.`,
    ];
  if (factor(kind) === "key") {
    if (c.endsWith("-busy"))
      return [
        "A stable key cannot open a busy writer.",
        `Both policies tried to write again. The second connection occupied the writer slot. Check the balance separately from the error.`,
      ];
    if (c === "before")
      return [
        "A new key can hide a paid order.",
        `Only ${a.correct} of 10 original keys match their single paid receipt on the left. On the right, ${b.correct} match. Both sides ${kind === "ask" ? "asked again" : "reused the plan"}.`,
      ];
    return [
      `${a.over} → ${b.over} extra print credits.`,
      `Both sides ${kind === "ask" ? "ask the model again" : "reuse the saved plan"}. A second call on an existing key can retrieve the original receipt without making a new debit.`,
    ];
  }
  if (c === "before-busy")
    return [
      "No receipt to find. No writer available.",
      "A lookup can read a committed result. Here the first request never arrived, so even the read-first policy still needs to write.",
    ];
  if (c === "after-busy")
    return [
      `${a.returned} → ${b.returned} receipts returned.`,
      "An earlier debit can survive a timeout. A second writer blocks another reservation attempt, while the receipt is still readable.",
    ];
  if (c === "before")
    return [
      "The lookup found an empty ledger.",
      `Both policies made ${a.writes} reservation attempts across ten orders. Reading first added a call before every retry.`,
    ];
  return [
    `${a.writes} → ${b.writes} reservation attempts.`,
    "Both use the same plan and key. A read can find a receipt without re-entering the write path. Switch on the busy writer to see when that matters.",
  ];
}
function result(p, a, expected, changed) {
  return `<article class="rq-card"><h3><span>${alpha(p)}</span>${titles[p].map((k, i) => (i === changed ? `<b>${k}</b>` : `<span>${k}</span>`)).join('<i aria-hidden="true">/</i>')}</h3>
 <dl>${qty("Tokens", a.tokens)}${qty("Writes", a.writes)}${qty("Debited", expected + a.over - a.short, " / " + expected, warning(a.over + a.short, 0))}${qty("Replies", a.returned, " / 10", warning(a.returned, 10))}${qty("Linked", a.correct, " / 10", warning(a.correct, 10))}</dl>
 </article>`;
}
function trace(r, i) {
  return `<article class="rq-tape">
 <div>${r.spans.map((s, k) => `<button data-half="${i}" data-step="${k}" class="${s.failed ? "is-fail" : ""}"><b>${stepName(s)}</b><span>${s.failed ? state(s) : s.kind === "chat" ? s.input + s.output + " tok" : s.key ? "Key " + escape(s.key.slice(7)).replace("-retry", "R") : state(s)}</span><span class="sr">Inspect the call in policy ${alpha(r.policy)}</span></button>`).join("")}</div>
 <p><b>${alpha(r.policy)}</b>${r.total} credits · ${r.tickets} on file · ${r.receipt ? "Receipt returned" : r.outcome === "busy" ? "No reply, writer busy" : "Payload conflict"}<span>${r.correct ? "Original linked" : r.tickets === 0 ? "No debit" : r.tickets > 1 ? "Multiple debits" : r.receipt ? "Check the key or plan" : "Unresolved"}</span></p>
 </article>`;
}
function totals(v, chosen) {
  const h = [
    "Policy",
    "Tokens",
    "Writes",
    "Credits",
    "Replies",
    "Paid",
    "Linked",
  ];
  return `<table><caption class="sr">Totals for each set of ten orders</caption><thead><tr>${h.map((s) => `<th scope="col">${s}</th>`).join("")}</tr></thead><tbody>${policies
    .map((p) => {
      const a = v[p];
      return `<tr class="${chosen.includes(p) ? "active-pair" : ""}"><th scope="row">${alpha(p)}　${titles[p].join(" · ")}</th>${[a.tokens, a.writes, a.credits, a.returned, a.fulfilled, a.correct].map((q, j) => `<td><span aria-hidden="true">${h[j + 1]}</span>${count(q)}</td>`).join("")}</tr>`;
    })
    .join("")}</tbody></table>`;
}
function fillDialog(r, s) {
  const fields = [
    ["Trace ID", s.trace],
    ["Span ID", s.span],
    ["Parent", s.parent || "Root"],
    ["Conversation", s.conversation],
    ["Start UTC", new Date(s.start * 1000).toISOString()],
    ["Duration", ((s.end - s.start) * 1000).toFixed(3) + " ms"],
    ["Step", s.name],
    ["Error", s.error || "None"],
    ["Intent", s.key],
    ["Input tokens", s.input],
    ["Output tokens", s.output],
    [
      "Final ledger",
      r.items
        .map((i) => i.intent + " · " + i.copies + " " + i.ink)
        .join(", ") || "Empty",
    ],
    ["Returned key", r.returnedItem?.intent || "No receipt"],
  ];
  const set = (k, v) => (document.getElementById(k).textContent = v);
  set(
    "span-kind",
    "Policy " + alpha(r.policy) + " / " + s.kind.replaceAll("_", " "),
  );
  set("span-name", stepName(s) + " · " + state(s));
  set(
    "span-meaning",
    s.error === "UnknownOutcome"
      ? "The agent sees the same timeout on either side of commit. The final ledger below is measured after recovery."
      : s.error === "OperationalError"
        ? "A second writer held the SQLite write reservation during recovery. The first debit can still exist."
        : s.name === "lookup"
          ? "Read the row for the initial intent. This step does not spend credits."
          : s.kind === "chat"
            ? "Only the extraction of ink and quantity uses model tokens."
            : "The final balance and the returned receipt come from a separate check of this run.",
  );
  document.getElementById("fields").innerHTML = fields
    .filter(([, v]) => v != null)
    .map(([k, v]) => `<dt>${k}</dt><dd>${escape(v)}</dd>`)
    .join("");
  document.getElementById("inspect").showModal();
}
export function mountLab(stop) {
  const get = (id) => document.getElementById(id);
  const area = get("recovery");
  let facts;
  try {
    facts = auditTrials(evidence);
  } catch (err) {
    area.textContent =
      "The recovery records failed a consistency check. This experiment is unavailable.";
    throw err;
  }
  let kind = "key",
    fault = "after",
    busy = false,
    order = 0,
    chose = [];
  get("trail-count").textContent =
    (evidence.preview ? "Layout preview · " : "") +
    facts.count +
    " runs · " +
    facts.chats +
    " model calls · Local SDK";
  get("ticket").innerHTML = Array.from(
    { length: facts.approvals },
    (_, i) => `<option value="${i}">${String(i + 1).padStart(2, "0")}</option>`,
  ).join("");
  const choices = [...area.querySelectorAll("[data-choice]")];
  function show() {
    stop();
    if (fault === "none") busy = false;
    const key = fault + (busy ? "-busy" : "");
    get("rq-fault").value = fault;
    get("ticket").value = String(order);
    get("writer").disabled = fault === "none";
    get("writer").setAttribute("aria-checked", String(busy));
    choices.forEach((el) =>
      el.setAttribute(
        "aria-pressed",
        String(el.dataset.choice === factor(kind)),
      ),
    );
    let context = {
      after: "The first debit committed. The reply disappeared.",
      before: "The first request was lost before it touched the ledger.",
      none: "The first call reached the ledger and returned normally.",
    }[fault];
    get("situation").textContent =
      context +
      (busy
        ? " A second connection reserves the writer during recovery."
        : "") +
      "  •  " +
      facts.expected +
      " credits requested in total.";
    const chosen = options[kind],
      raw = pick(evidence, key, order);
    chose = chosen.map((p) => raw[policies.indexOf(p)]);
    const summaries = Object.fromEntries(
      policies.map((p) => {
        const trials = evidence.trials.filter(
          (t) => t.condition === key && t.policy === p,
        );
        return [
          p,
          {
            ...rollup(trials),
            credits: trials.reduce((n, t) => n + t.total, 0),
          },
        ];
      }),
    );
    const [title, explain] = sentence(
      kind,
      key,
      ...chosen.map((p) => summaries[p]),
      facts.expected,
    );
    const line = get("conclusion");
    const h = document.createElement("h3"),
      note = document.createElement("p");
    h.textContent = title;
    note.textContent = explain;
    line.replaceChildren(h, note);
    get("study-pair").innerHTML = chosen
      .map((p) =>
        result(
          p,
          summaries[p],
          facts.expected,
          ["plan", "key", "read"].indexOf(factor(kind)),
        ),
      )
      .join("");
    get("rq-quote").textContent = "“" + chose[0].request + "”";
    get("two-traces").innerHTML = chose.map(trace).join("");
    get("all-policies").innerHTML = totals(summaries, chosen);
  }
  function update() {
    show();
    const suffix = `#trial-${kind}-${fault}${busy ? "-busy" : ""}-${order + 1}`;
    try {
      history.replaceState(null, "", suffix);
    } catch {}
  }
  document.querySelectorAll("[data-arm]").forEach(
    (el) =>
      (el.onclick = () => {
        kind = el.dataset.arm;
        update();
        area.scrollIntoView({ block: "start" });
        get("why").focus({ preventScroll: true });
      }),
  );
  const jump = () => {
    const h = location.hash.slice(1);
    let opt = Object.hasOwn(anchors, h) ? anchors[h] : null;
    const m =
      /^trial-(plan|key|read|stable|ask)-(after|before|none)(-busy)?-([1-9]|10)$/.exec(
        h,
      );
    if (m) opt = [m[1], m[2], !!m[3], Number(m[4]) - 1];
    if (!opt) return;
    [kind, fault, busy, order = 0] = opt;
    show();
    // Position an unopened local file immediately, even in a background tab.
    area.scrollIntoView({ block: "start" });
    const initialY = scrollY;
    document.fonts.ready.then(() => {
      if (location.hash.slice(1) === h && Math.abs(scrollY - initialY) < 2) {
        area.scrollIntoView({ block: "start" });
      }
    });
  };
  choices.forEach(
    (el) =>
      (el.onclick = () => {
        kind = el.dataset.choice;
        update();
      }),
  );
  get("writer").onclick = () => {
    busy = !busy;
    update();
  };
  get("ticket").onchange = (e) => {
    order = Number(e.target.value);
    update();
  };
  get("rq-fault").onchange = (e) => {
    fault = e.target.value;
    update();
  };
  get("two-traces").onclick = (e) => {
    const b = e.target.closest("button[data-step]");
    if (!b) return;
    const r = chose[+b.dataset.half];
    fillDialog(r, r.spans[+b.dataset.step]);
  };
  document.querySelectorAll('[href="#lock"]').forEach((el) =>
    el.addEventListener("click", () => {
      if (location.hash === "#lock") jump();
    }),
  );
  window.addEventListener("hashchange", jump);
  show();
  jump();
}
