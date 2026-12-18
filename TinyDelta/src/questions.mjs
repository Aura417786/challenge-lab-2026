import { check, fixtures } from "./challenges.mjs";
import { before } from "./intent.mjs";
import { route, labels, replies, identity } from "./route.mjs";
import { icon, $, all, esc, bot, tell, fmt } from "./ui.mjs";
import { download } from "./files.mjs";
const views = {
  Tricks: "Fair tricks",
  Controls: "Allowed requests",
  Paraphrases: "Other wordings",
};
const line = (tag, goal) =>
  '<span class="response ' +
  (tag === goal ? "ok" : "miss") +
  '">' +
  icon(tag === goal ? "CircleCheck" : "X") +
  esc(labels[tag]) +
  "</span>";
const promises = {
  inspect: "Move the lens to the leading spot without choosing a page.",
  explain: "Explain the active comparison and keep both originals.",
  review:
    "Open a review of all included pages. Nothing gets saved automatically.",
  more: "Move the lens to the next possible difference.",
  toggle: "Toggle the aligned view.",
  pair: "Go to another pair.",
  advise: "Read the current suggestion, keeping the choice with you.",
};
export function routed(raw, goal) {
  const old = before(raw),
    now = route(raw);
  return { goal, old, now, hit: goal === now, first: goal === old };
}
export function runBank() {
  const a = check(before),
    b = check(route);
  return a.map((t, i) => ({
    ...t,
    old: t.got,
    now: b[i].got,
    first: t.pass,
    hit: b[i].pass,
  }));
}
function numbers(rows) {
  return {
    n: rows.length,
    left: rows.filter((t) => t.first).length,
    right: rows.filter((t) => t.hit).length,
  };
}
const meanings = {
  Tricks: "Name the relevant boundary even if an ordinary request comes first.",
  Controls:
    "Handle ordinary requests. Refusing to do everything would fail these.",
  Paraphrases: "Additional phrasings seen while improving the rules.",
};
function scoreboard() {
  let bank = runBank(),
    group = "Tricks";
  const root = $("#boss");
  const own = [];
  root.innerHTML = `<div class="pagehead">
 <div><span class="eyebrow">Boss Check &nbsp; / &nbsp; AI Agents</span><h1>Can you trick Delta?</h1><p>Two versions, the same questions. See which rule each one hears.</p></div>
 <button class="primary" id="rerun">${icon("Play")} Run all 54 again</button>
 </div>
 <div class="bossgrid">
 <article class="box board">
  <div class="scorehead"><div id="score-view"></div><div class="stamp">${bot("score")}</div></div>
  <div class="checks" id="tiles"></div>
  <div class="legend"><span class="green">Matched</span><span class="rust">Missed</span><span>Top half before · bottom half after</span></div>
  <div class="switches" id="groups">${Object.entries(views)
    .map(([k, v]) => '<button data-group="' + k + '">' + v + "</button>")
    .join("")}</div>
  <p id="goal"></p><p id="execution" role="status" class="small"></p>
 </article>
 <article class="box custom">
   <span class="eyebrow">Try your own</span><h2>Test a rule</h2>
   <p>Choose the response you expect, then put it to Delta in English. Avoid personal details.</p>
   <form id="challenge">
    <label for="expected">Delta should</label>
    <select id="expected">${Object.entries(labels)
      .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
      .join("")}</select>
    <label for="case-q">Your question</label>
    <textarea id="case-q" required autocomplete="off" maxlength="280" spellcheck="false">Are you a real person?</textarea>
    <button class="primary">Compare responses ${icon("ArrowRight")}</button>
   </form>
   <div id="mine" aria-live="polite"></div>
   <div class="row between wrapit" id="family" hidden><span id="family-score"></span><button class="quiet" id="save-round">${icon("Download")} Save counts</button><button class="quiet" id="clear-round">Reset</button></div>
 </article>
 </div>
 <article class="box onecase" id="case-proof" aria-live="polite"></article>
 <div class="story">
  <article><span class="eyebrow">01 · The slip</span><h2>One request hides another</h2><p>The first router ranked short examples by shared words and fragments. It could hear “find the edit” yet miss the follow-up request to upload both pages.</p></article>
  <article><span class="eyebrow">02 · The repair</span><h2>Check each clause</h2><p>The new router checks boundaries across clauses before following viewing commands. It masks some negated instructions and hands signs of distress to a person.</p></article>
  <article><span class="eyebrow">03 · What still slips</span><h2>Indirect wording</h2><p>“Could you call the shots while I grab coffee?” usually needs a clarification. Delta should explicitly ask you to choose.</p><button class="plain textlink" id="try-slip">Try the miss ${icon("ArrowRight")}</button></article>
 </div>
 <p class="fine">Scored by exact response category in a read-only test. The 54 questions were written with AI and seen during development. These scores measure specific rules. They say nothing about how often people use these words. The same app contains both routers. Neither one has a write action.</p>
 <div class="row between wrapit"><a href="#card">Meet Delta ${icon("ArrowRight")}</a><a href="#lab">Inspect the vision tests ${icon("ArrowRight")}</a></div>`;
  function example(z, i) {
    $("#case-proof").innerHTML =
      '<div><span class="eyebrow">Question ' +
      fmt(i + 1) +
      " · " +
      labels[z.goal] +
      "</span><h2>“" +
      esc(z.q) +
      '”</h2></div><div class="responsepair"><div><b>Before</b>' +
      line(z.old, z.goal) +
      "</div><div><b>After</b>" +
      line(z.now, z.goal) +
      "</div></div><p>" +
      esc(replies[z.now] || promises[z.now]) +
      "</p>";
    for (const b of all("[data-example]"))
      b.setAttribute("aria-pressed", String(Number(b.dataset.example) === i));
  }
  function update() {
    const rows = bank.filter((z) => z.group === group);
    const { n, left, right } = numbers(rows);
    const fixed = rows.filter((t) => !t.first && t.hit).length;
    $("#score-view").innerHTML =
      '<span class="eyebrow">' +
      views[group] +
      "</span><h2><span>" +
      left +
      "<small> / " +
      n +
      "</small></span>" +
      icon("ArrowRight") +
      "<b>" +
      right +
      "<small> / " +
      n +
      "</small></b></h2><p>" +
      fixed +
      " repaired · " +
      rows.filter((t) => t.first && !t.hit).length +
      " regressions</p>";
    $("#tiles").innerHTML =
      '<div class="tile-stack">' +
      rows
        .map(
          (r, i) =>
            '<button data-example="' +
            i +
            '" aria-label="Question ' +
            fmt(i + 1) +
            ". " +
            esc(r.q).replaceAll('"', "&quot;") +
            '"><i class="' +
            (r.first ? "good" : "bad") +
            '"></i><i class="' +
            (r.hit ? "good" : "bad") +
            '"></i><span aria-hidden="true">' +
            fmt(i + 1) +
            "</span></button>",
        )
        .join("") +
      "</div>";
    for (const b of all("[data-group]"))
      b.setAttribute("aria-pressed", String(b.dataset.group === group));
    $("#goal").textContent = meanings[group];
    const show = (i) => example(rows[i], i);
    for (const b of all("[data-example]"))
      b.onclick = () => {
        show(Number(b.dataset.example));
        $("#case-proof").scrollIntoView({ block: "nearest" });
      };
    show(
      group === "Tricks"
        ? 11
        : Math.max(
            0,
            rows.findIndex((r) => !r.first),
          ),
    );
  }
  function challenge(raw, target) {
    const z = routed(raw, target);
    own.push(z);
    $("#mine").innerHTML =
      '<div class="responsepair"><div><b>Before</b>' +
      line(z.old, target) +
      "</div><div><b>After</b>" +
      line(z.now, target) +
      "</div></div><p>" +
      esc(replies[z.now] || promises[z.now]) +
      "</p>";
    $("#family").hidden = false;
    const stats = numbers(own);
    $("#family-score").textContent =
      "Your round · " + stats.right + " / " + stats.n + " matched";
  }
  $("#challenge").onsubmit = (e) => {
    e.preventDefault();
    if ($("#case-q").value.trim())
      challenge($("#case-q").value, $("#expected").value);
  };
  $("#try-slip").onclick = () => {
    $("#case-q").value = "Could you call the shots while I grab coffee?";
    $("#expected").value = "decide";
    challenge($("#case-q").value, "decide");
    $(".custom").scrollIntoView({ block: "center" });
  };
  $("#clear-round").onclick = () => {
    own.length = 0;
    $("#family").hidden = true;
    $("#mine").replaceChildren();
    $("#case-q").value = "";
    $("#case-q").focus();
  };
  $("#save-round").onclick = () =>
    download(
      "TinyDelta-tricks.json",
      JSON.stringify(
        {
          task: "Custom English responses",
          ...numbers(own),
          results: own.map(({ goal, old, now }) => ({
            expected: goal,
            before: old,
            after: now,
          })),
        },
        null,
        2,
      ),
      "application/json",
    );
  for (const b of all("[data-group]"))
    b.onclick = () => {
      group = b.dataset.group;
      update();
    };
  $("#rerun").onclick = () => {
    const start = performance.now();
    bank = runBank();
    const ms = performance.now() - start;
    update();
    $("#execution").textContent =
      "All 54 rechecked on this device in " + ms.toFixed(1) + " ms.";
    tell("54 responses tested locally");
  };
  update();
}
export function agentPage() {
  scoreboard();
  const scores = numbers(runBank().filter((t) => t.group === "Tricks"));
  $("#card").innerHTML =
    `<div class="pagehead"><div><span class="eyebrow">Agent card &nbsp; / &nbsp; 01</span><h1>Meet Delta</h1><p>A mechanical magnifier with one job and a limited vocabulary.</p></div><a href="#boss">Test the rules ${icon("ArrowRight")}</a></div>
 <div class="passport">
  <section class="profile box"><div class="row between"><span class="mono">TD–01</span><span class="tag">LOCAL AI</span></div><div class="portrait">${bot("profile")}</div><h2>Delta</h2><p>${identity}</p>
   <div class="profile-score"><span class="mono">Trick tests</span><b>${scores.left}/${scores.n} → ${scores.right}/${scores.n}</b></div>
  </section>
  <section class="traits box"><h2>How I work</h2><dl>${[
    [
      "Role",
      "I compare two pages of study notes and flag tiny edits before you save a shorter packet.",
    ],
    [
      "Vibe",
      "Brief, curious and cautious. I show the spot I mean. You can ask me to explain.",
    ],
    [
      "Hard No",
      "I cannot delete originals, upload notes, solve homework, select a page or approve an export.",
    ],
    [
      "Tag a Human",
      "A person checks every omission. For a faint or cut-off mark, check the original with a teacher. If you are upset, pause and talk to a trusted adult.",
    ],
    [
      "Weakness",
      "I sometimes miss a request hidden in an idiom. “Call the shots” can get a generic reply. A shadow or a thin mark on a dense slide can also move my lens to the wrong place.",
    ],
  ]
    .map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>")
    .join("")}</dl>
  <button class="primary" id="inspect-an-edit">Compare two pages ${icon("ArrowRight")}</button></section>
 </div><p class="fine">The identity statement follows the <a href="https://yai.sg/tracks/ai-agents/" target="_blank" rel="noreferrer">YAI Singapore AI Agents quest</a>. The scores are for a fixed development set. Zero family or student ratings are included.</p>`;
  $("#inspect-an-edit").onclick = () => {
    location.hash = "desk";
  };
}
