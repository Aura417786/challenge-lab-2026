import { auditCapture, decodeEvents, isTour, pairs } from "./live-audit.mjs";
import { policies } from "./recovery.mjs";
import demo from "../demo.json";
import "./watch.css";

const q = (id) => document.getElementById(id);
const tell = (id, text) => (q(id).textContent = text);
const format = (x) =>
  new Date(x).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const money = (n) => (n === 1 ? "1 credit" : n + " credits");
const status = {
  "after-busy": [
    "A write failed. Did we pay?",
    "The first reservation committed. Another connection holds the writer slot while the agent retries.",
  ],
  "before-busy": [
    "Nothing to find. No room to write.",
    "The request vanished before commit. This time the busy writer prevents the first debit.",
  ],
  after: [
    "A receipt went missing",
    "The print room committed the debit and lost the reply. Both retries start from the same timeout.",
  ],
  before: [
    "A request went missing",
    "The first reservation vanished before it reached the ledger. The agent sees an identical timeout.",
  ],
  none: [
    "What if nothing breaks?",
    "Each policy gets the first receipt back. This is the control with no timeout and no lock.",
  ],
};
const labels = {
  replan: ["Ask again", "New key"],
  cache_new: ["Save plan", "New key"],
  ask_same: ["Ask again", "Keep key"],
  repeat: ["Write again", "Saved plan · Same key"],
  reconcile: ["Look up first", "Saved plan · Same key"],
};
const variants = [
  ["after-busy", "read", "01   Lost receipt · Busy writer"],
  ["before-busy", "read", "02   Lost request · Busy writer"],
  ["after", "bundle", "03   The double debit"],
  ["after", "plan", "04   Save the plan"],
  ["after", "key", "05   Keep the key"],
  ["after", "ask", "06   Replan with the first key"],
  ["after", "stable", "07   Save on the same key"],
  ["after", "read", "08   Look up first"],
  ["before", "read", "09   Lost request · Writer free"],
  ["none", "read", "10   No timeout"],
];
const letter = (p) => String.fromCharCode(65 + policies.indexOf(p));
const amount = (s) => s.input + s.output;
const step = (s) =>
  ({ invoke_agent: "Agent", chat: "Plan" })[s.kind] ||
  (s.name === "reserve" ? "Reserve" : "Lookup");
const flag = (s) =>
  ({
    OperationalError: "Busy",
    UnknownOutcome: "Timeout",
    KeyConflict: "Conflict",
  })[s.error] || "OK";
const tag = (s) =>
  s.kind === "chat"
    ? amount(s) + " tokens"
    : s.kind === "execute_tool"
      ? s.key
      : "Root span";
const ms = (s) => {
  const t = (s.end - s.start) * 1000;
  return t >= 1000 ? (t / 1000).toFixed(2) + " s" : t.toFixed(2) + " ms";
};
const showError = (msg) => {
  tell("error", msg);
  q("error").hidden = false;
};
const tool = (s, k, i) =>
  `<button class="step ${s.failed ? "bad" : ""}" data-half="${i}" data-step="${k}" ><strong>${step(s)}</strong><i>${flag(s)}</i><span>${tag(s)}</span><span>${ms(s)}</span><span class="sr">See span details</span></button>`;
const decision = (r) =>
  r.correct
    ? "Receipt matched"
    : r.outcome === "busy"
      ? "No reply · busy"
      : r.outcome === "conflict"
        ? "Key conflict"
        : r.tickets > 1
          ? "Two debits"
          : r.receiptMatches
            ? "New key"
            : "Plan differs";
function card(p, r, i, active) {
  const [name, hint] = labels[p];
  const top = `<div class="stub"><h2><span>${letter(p)}</span>${name}</h2><span>${hint}</span></div>`;
  if (!r)
    return `<article class="unit">${top}<div class="waiting ${active ? "running" : ""}">${active ? "Running the local agent…" : "Queued for a new ledger"}</div></article>`;
  return `<article class="unit">${top}
 <div class="rail">${r.spans.map((s, k) => tool(s, k, i)).join("")}</div>
 <div class="charge"><strong>${r.total} <small>/ ${r.expected.copies}</small></strong><span>credits debited</span><em class="${r.correct ? "" : "bad"}">${decision(r)}</em></div>
 <div class="sumline"><span>${r.tickets} on file · ${r.tokens} tokens</span><button data-step="0" data-half="${i}" aria-label="See trace ${r.spans[0].trace}">${r.spans[0].trace}</button></div>
 </article>`;
}
function reason(cond, pair, a, b) {
  const base = `${money(a.total)} on the left, ${money(b.total)} on the right.`;
  if (
    [a, b].some((r) =>
      r.plans.some(
        (v) => v.ink !== r.expected.ink || v.copies !== r.expected.copies,
      ),
    )
  )
    return (
      base +
      " An extraction differed from the approved order. Inspect the payloads before assigning the difference to the retry."
    );
  if (cond === "none")
    return "Both runs finish after one model call and one reservation. Neither run entered its recovery path.";
  if (cond === "before-busy")
    return "An empty ledger offers no receipt to recover. Each retry needs the writer, so neither policy can complete this order during the lock.";
  if (cond === "after-busy")
    return (
      base +
      " " +
      (b.policy === "reconcile"
        ? "The second reservation fails because it needs the writer. A read still finds the original receipt."
        : "Both retries need a writer. The first debit survives even though the agent cannot reply.")
    );
  if (cond === "before")
    return (
      base +
      " The first request never arrived. Only the initial key lets the caller reconcile the returned debit with the original approval."
    );
  if (["plan", "stable"].includes(pair))
    return (
      base +
      ` The saved plan avoids ${a.tokens - b.tokens} model tokens. Reusing that plan alone does not decide how many times the credit is spent.`
    );
  if (pair === "read")
    return "One key limits both runs to one debit. Reading first also avoids a second reservation attempt. Try the busy writer to see when that matters.";
  return (
    base +
    " A new reservation ID turns a retry into a second debit. Only the original ID leads back to the first receipt."
  );
}
let book,
  mode,
  selected = [],
  current,
  liveStarted = 0,
  liveCondition;
const render = () => {
  const { setup: s, complete: t } = book;
  const tour = isTour(s);
  const [c, pair] = tour
    ? variants[+q("pair").value]
    : [liveCondition || book.rows[0].condition, s.pair];
  const active = pairs[pair];
  current = c;
  selected = active.map((p) =>
    book.rows.find((r) => r.condition === c && r.policy === p),
  );
  tell(
    "source",
    mode === "live"
      ? t
        ? "Local run complete"
        : "Running locally"
      : mode === "own"
        ? "Opened on this device"
        : "Recorded example",
  );
  tell(
    "record",
    t
      ? `${t.traces} traces · ${t.modelCalls} model calls · ${t.spans} SDK spans`
      : `${book.rows.length} of ${s.count} traces checked`,
  );
  tell("heading", status[c][0]);
  tell("intro", status[c][1]);
  tell("order", "Order " + String(s.order).padStart(2, "0"));
  tell("request", "“" + s.request + "”");
  tell(
    "approval",
    s.expected.copies + " " + s.expected.ink + " · One approval",
  );
  q("choose").hidden = !tour;
  q("restore").hidden = mode !== "own";
  q("two").innerHTML = active
    .map((p, i) => card(p, selected[i], i, liveStarted > i))
    .join("");
  q("story-end").hidden = !selected.every(Boolean);
  if (selected.every(Boolean)) tell("explain", reason(c, pair, ...selected));
  tell(
    "transport",
    "Sentry SDK " +
      s.sentry +
      " · " +
      (s.transport === "local only"
        ? "Local capture"
        : "Forwarding requested · Receipt unverified"),
  );
  tell("utc", format(s.started));
};
function showDetail(r, s) {
  const encode = (a) => a.copies + " " + a.ink;
  const fields = [
    ["Trace", s.trace],
    ["Span", s.span],
    ["Parent", s.parent || "Root span"],
    ["Conversation", s.conversation],
    ["Started", new Date(s.start * 1000).toISOString()],
    ["Duration", ((s.end - s.start) * 1000).toFixed(3) + " ms"],
    ["Operation", s.name],
    ["Error", s.error || "None"],
    ["Key", s.key],
    [
      "Input / output",
      s.kind === "chat" ? s.input + " / " + s.output + " tokens" : null,
    ],
    ["Plans", r.plans.map(encode).join(" → ")],
    [
      "Final ledger",
      r.items.map((item) => item.intent + " · " + encode(item)).join(" / ") ||
        "Empty",
    ],
    ["Reply", r.returnedItem?.intent || "Unresolved"],
  ];
  tell("label", "Policy " + letter(r.policy) + " / " + current);
  tell("what", step(s) + " · " + flag(s));
  const cells = fields
    .filter(([, v]) => v != null)
    .flatMap(([key, v]) => {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = key;
      dd.textContent = v;
      return [dt, dd];
    });
  q("detail-data").replaceChildren(...cells);
  q("detail").showModal();
}
q("two").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const r = selected[+b.dataset.half];
  showDetail(r, r.spans[+b.dataset.step]);
};
q("pair").replaceChildren(
  ...variants.map(([, , v], i) => new Option(v, String(i))),
);
q("pair").onchange = render;
function saved(x, m) {
  auditCapture(x);
  book = x;
  mode = m;
  q("pair").value = "0";
  q("error").hidden = true;
  render();
}
q("restore").onclick = () => saved(demo, "example");
q("open-file").onclick = () => q("capture").click();
q("capture").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 512000) throw Error("Too large");
    saved(JSON.parse(await file.text()), "own");
  } catch {
    showError(
      "Could not verify this file. Choose a complete JSON file under 500 KB from show.py or live.py. The previous result is still visible.",
    );
  } finally {
    e.target.value = "";
  }
};
async function follow(token) {
  document.body.classList.add("stream");
  document.querySelector("header .brand").removeAttribute("href");
  tell("source", "Listening on this device");
  tell(
    "intro",
    "The terminal chooses the cases. This tab reads the local stream.",
  );
  let size = 0;
  const began = Date.now();
  while (Date.now() - began < 420000) {
    const res = await fetch("/progress", {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      headers: { "X-Once-View": token },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error();
    const events = await res.json();
    if (events.length > size) {
      const state = decodeEvents(events);
      size = events.length;
      if (state?.condition) {
        mode = "live";
        book = state.book;
        liveCondition = state.condition;
        liveStarted = state.started;
        render();
        if (book.complete) return;
      }
    }
    await new Promise((r) => setTimeout(r, 170));
  }
  throw Error();
}
const link = /^#watch-([0-9a-f]{48})$/.exec(location.hash);
if (
  link &&
  location.hostname === "127.0.0.1" &&
  location.protocol === "http:"
) {
  follow(link[1]).catch(() => {
    tell("source", "Local connection stopped");
    q("two").replaceChildren();
    q("story-end").hidden = true;
    showError(
      "The local run did not finish cleanly. Inspect the terminal and reopen the new link after restarting live.py.",
    );
  });
} else saved(demo, "example");
