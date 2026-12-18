import "./press.css";
import study from "../replay.json";
import {
  audit,
  pairs,
  metrics,
  duration,
  since,
  summary,
  ordinal,
} from "./study.mjs";
import {
  createIcons,
  FileCode2,
  Download,
  ChevronLeft,
  ChevronRight,
  Play,
  X,
  MousePointerClick,
} from "lucide";

const $ = (selector) => document.querySelector(selector);
const main = $("#traces"),
  dialog = $("#inspect"),
  run = $("#run");
const icons = {
  FileCode2,
  Download,
  ChevronLeft,
  ChevronRight,
  Play,
  X,
  MousePointerClick,
};
createIcons({ icons, attrs: { "aria-hidden": "true" } });
const facts = audit(study);
let fault = "after",
  selected = 0,
  frame,
  playing = false,
  group,
  scale;
const policies = ["Replan", "Reconcile"];
const modes = {
  after: [
    "One order.<br>Two <em>debits.</em>",
    "A print-room agent confirms success. The ledger tells another story. Follow a lost receipt through two recovery policies.",
    "Reply lost after commit",
    "The debit already exists.",
    "Replanning invents a second key and spends the quota again. Looking up the original intent finds the committed receipt and ends the run.",
  ],
  before: [
    "No receipt.<br>No <em>debit yet.</em>",
    "This time the request vanishes before the write. The agent sees the very same timeout. Does checking the receipt still work?",
    "Request lost before commit",
    "A missing receipt can mean no write.",
    "The lookup finds nothing. Retrying the same intent is safe even if another worker has just committed it. The fresh-key policy gets lucky here and still pays for a second model call.",
  ],
  none: [
    "No timeout.<br>One <em>debit.</em>",
    "Use a healthy request as a control. Both policies receive a receipt on the first try. Compare their work and token counts.",
    "Healthy control",
    "There is no recovery work.",
    "The repair touches the lookup path only after an uncertain outcome. Both policies use one model call and one write on a healthy request.",
  ],
};
const text = (s, val) => ($(s).textContent = val);
const fmt = (v) => v.toLocaleString("en-US");
const ms = (n) => n.toFixed(2) + " ms";
const div = (cls, inner) => '<div class="' + cls + '">' + inner + "</div>";
const txt = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const percent = (n) => (n * 100) / scale + "%";
const row = (s, t, i) => {
  const end = since(t, s) + duration(s);
  const name = s.failed
    ? "Timeout"
    : s.name === "qwen35"
      ? "Qwen3.5"
      : s.name === "press"
        ? "Agent"
        : s.name === "reserve"
          ? "Reserve"
          : "Lookup";
  const hint = s.failed
    ? "UnknownOutcome"
    : s.kind === "chat"
      ? s.input + s.output + " tok"
      : s.key || "Success";
  return (
    '<button class="span ' +
    s.kind +
    (s.failed ? " failed" : "") +
    '" data-sp="' +
    i +
    '" data-end="' +
    end +
    '"><span>' +
    name +
    "</span><small>" +
    txt(hint) +
    '</small><span class="track"><i style="left:' +
    percent(since(t, s)) +
    ";width:" +
    percent(duration(s)) +
    '"></i></span><span>' +
    ms(duration(s)) +
    "</span></button>"
  );
};
function receipt(t, j) {
  const m = metrics(t);
  const info = j === 0 ? "Retry with a new key" : "Check the original key";
  return (
    '<article class="receipt ' +
    (t.correct ? "ok" : "bad") +
    '" data-col="' +
    j +
    '">' +
    '<div class="head"><div><h2><b>' +
    "AB"[j] +
    "</b>" +
    policies[j] +
    "</h2><p>" +
    info +
    '</p></div><div class="amount"><strong>' +
    t.total +
    "<span> / " +
    t.copies +
    "</span></strong>prints debited</div></div>" +
    '<div class="timeline">' +
    t.spans.map((s, i) => row(s, t, i)).join("") +
    "</div>" +
    '<div class="sum"><b>' +
    (t.correct ? "✓ Exact quota" : "+" + m.extra + " extra prints") +
    "</b><span>" +
    m.calls +
    " model " +
    (m.calls === 1 ? "call" : "calls") +
    " · " +
    m.tokens +
    " tokens</span></div></article>"
  );
}
function meaning(t, s, k) {
  if (k === 0)
    return (
      "The agent returned successfully. Its ledger contains " +
      t.total +
      " prints against an approved quantity of " +
      t.copies +
      "."
    );
  if (s.failed)
    return (
      "The client saw a timeout. The fault was injected " +
      (t.fault === "after"
        ? "after SQLite committed the debit."
        : "before the ledger was touched.")
    );
  if (s.kind === "chat")
    return (
      "The local model extracts ink and quantity." +
      (k > 1
        ? " The recovery policy spends a second inference on the same input."
        : "")
    );
  if (s.name === "lookup")
    return (
      "The lookup used the original intent. " +
      (t.fault === "after"
        ? "It found the receipt, so no second write was needed."
        : "There was no receipt yet. The agent can retry with the same key.")
    );
  return (
    "The ledger accepted this reservation." +
    (k > 2 && t.policy === "replan"
      ? " The new key bypassed the uniqueness guarantee on the original intent."
      : "")
  );
}
main.addEventListener("click", (e) => {
  const item = e.target.closest(".span");
  if (!item) return;
  stop();
  const j = +item.closest("article").dataset.col;
  const t = group[selected][j],
    n = +item.dataset.sp,
    s = t.spans[n];
  text("#span-kind", policies[j] + " / " + s.kind.replace("_", " "));
  text("#span-name", s.name);
  text("#span-meaning", meaning(t, s, n));
  const fields = [
    ["Trace ID", s.trace],
    ["Span ID", s.span],
    ["Parent", s.parent || "Root"],
    ["Conversation", s.conversation],
    ["Start UTC", new Date(s.start * 1000).toISOString()],
    ["Duration", ms(duration(s))],
    ["Error", s.error || "None"],
    ["Intent", s.key],
    ["Input tokens", s.input],
    ["Output tokens", s.output],
  ];
  $("#fields").innerHTML = fields
    .filter(([, v]) => v !== null)
    .map(([k, v]) => "<dt>" + k + "</dt><dd>" + txt(v) + "</dd>")
    .join("");
  dialog.showModal();
});
function results() {
  const ab = [summary(group, 0), summary(group, 1)];
  text("#cohort", modes[fault][2] + " · " + group.length + " paired orders");
  const data = [
    ["Correct orders", (a) => a.correct + " / " + a.n],
    ["Extra prints", (a) => a.extra],
    ["Debited prints", (a) => a.debits],
    ["Tool timeouts", (a) => a.timeouts],
    ["Model calls", (a) => a.calls],
    ["Total tokens", (a) => fmt(a.tokens)],
    ["Median time", (a) => ms(a.median)],
    ["95th percentile", (a) => ms(a.p95)],
  ];
  $("#table").innerHTML =
    '<table><caption class="sr">Comparison for ' +
    modes[fault][2] +
    '</caption><thead><tr><th scope="col">Outcome</th><th scope="col">A · Replan</th><th scope="col">B · Reconcile</th></tr></thead><tbody>' +
    data
      .map(
        ([name, fn]) =>
          '<tr><th scope="row">' +
          name +
          "</th>" +
          ab.map((a) => "<td>" + fn(a) + "</td>").join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>";
  const max = Math.max(...group.flat().map((t) => t.elapsed)) * 1.06;
  $("#bars").innerHTML =
    group
      .map(([a, b], i) => {
        const p = (a.elapsed / max) * 100,
          q = (b.elapsed / max) * 100;
        return (
          '<button data-idx="' +
          i +
          '" aria-pressed="' +
          (selected === i) +
          '" aria-description="Compare order ' +
          ordinal(i) +
          ", Replan " +
          ms(a.elapsed) +
          ", Reconcile " +
          ms(b.elapsed) +
          '"><span>' +
          ordinal(i) +
          '</span><span class="axis" style="--p:' +
          p +
          "%;--q:" +
          q +
          "%;--low:" +
          Math.min(p, q) +
          "%;--gap:" +
          Math.abs(p - q) +
          '%"><i></i></span><span class="a">' +
          Math.round(a.elapsed) +
          '</span><span class="b">' +
          Math.round(b.elapsed) +
          "</span></button>"
        );
      })
      .join("") + '<div class="legend"><b>● Replan</b><b>◆ Reconcile</b></div>';
}
function stop() {
  cancelAnimationFrame(frame);
  playing = false;
  main.classList.remove("playing");
  text("#run span", "Replay");
  for (const row of main.querySelectorAll(".pending,.active"))
    row.classList.remove("pending", "active");
  for (const article of main.querySelectorAll("article"))
    article.classList.remove("waiting");
}
function render() {
  stop();
  group = pairs(study, fault);
  const a = group[selected][0];
  scale =
    Math.ceil(Math.max(...group[selected].map((t) => t.elapsed)) / 100) * 100;
  const [title, lead, step, why, how] = modes[fault];
  $("#title").innerHTML = title;
  text("#lead", lead);
  $("#extraSheet").setAttribute(
    "visibility",
    fault === "after" ? "visible" : "hidden",
  );
  $("#fine").setAttribute(
    "visibility",
    fault === "after" ? "hidden" : "visible",
  );
  $(".art").setAttribute(
    "aria-label",
    fault === "after"
      ? "Printing press with two receipts for a single request"
      : "Printing press with one verified receipt",
  );
  for (const b of document.querySelectorAll("#fault button"))
    b.setAttribute("aria-pressed", b.value === fault);
  $("#case").value = String(selected);
  $("#request").innerHTML =
    '<span class="ink ' + a.ink + '"></span>“' + txt(a.request) + "”";
  text("#speed", step + " · 8× slower replay");
  main.innerHTML = group[selected].map(receipt).join("");
  text("#scale", "Shared scale · 0 – " + scale + " ms");
  $("#diagnosis").innerHTML = "<h3>" + why + "</h3><p>" + how + "</p>";
  results();
  text(
    "#announce",
    step +
      ". Order " +
      ordinal(selected) +
      ". Replan " +
      a.total +
      " prints. Reconcile " +
      group[selected][1].total +
      " prints.",
  );
}
function replay() {
  if (playing) {
    stop();
    return;
  }
  const start = performance.now(),
    delay = 8;
  playing = true;
  text("#run span", "Finish");
  main.classList.add("playing");
  const steps = [...main.querySelectorAll(".span")].map((el) => {
    const t = group[selected][+el.closest("article").dataset.col],
      s = t.spans[+el.dataset.sp];
    return { el, from: since(t, s), end: +el.dataset.end };
  });
  const next = (now) => {
    const elapsed = Math.max(0, (now - start) / delay);
    for (const { el, from, end } of steps) {
      el.classList.toggle("pending", elapsed < from);
      el.classList.toggle("active", elapsed >= from && elapsed < end);
      if (el.dataset.sp === "0")
        el.closest("article").classList.toggle("waiting", elapsed < end);
    }
    main.style.setProperty("--progress", percent(elapsed));
    if (elapsed < scale) frame = requestAnimationFrame(next);
    else {
      stop();
      text("#announce", "Replay complete. " + modes[fault][3]);
    }
  };
  next(start);
}
$("#case").innerHTML = pairs(study, fault)
  .map((_, i) => '<option value="' + i + '">' + ordinal(i) + "</option>")
  .join("");
$("#case").onchange = (e) => {
  selected = +e.target.value;
  render();
};
$("#prev").onclick = () => {
  selected = (selected + group.length - 1) % group.length;
  render();
};
$("#next").onclick = () => {
  selected = (selected + 1) % group.length;
  render();
};
$("#fault").onclick = (e) => {
  if (e.target.value) {
    fault = e.target.value;
    render();
  }
};
$("#bars").onclick = (e) => {
  const btn = e.target.closest("[data-idx]");
  if (!btn) return;
  selected = +btn.dataset.idx;
  render();
  $("#experiment").scrollIntoView({ block: "start" });
  run.focus({ preventScroll: true });
};
run.onclick = replay;
text(
  "#origin",
  facts.trials +
    " trials · " +
    facts.pairs +
    " pairs · " +
    facts.models +
    " model calls · " +
    facts.timeouts +
    " injected timeouts. " +
    study.model +
    " on " +
    study.runtime +
    ". Sentry SDK " +
    study.sentry +
    " · " +
    study.transport +
    ". Recorded " +
    study.started.slice(0, 10) +
    " UTC.",
);
render();
