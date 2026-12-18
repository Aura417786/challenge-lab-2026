import { agentPage } from "./questions.mjs";
import { Trial } from "./trial.mjs";
import { $, icon, all } from "./ui.mjs";
import { download } from "./files.mjs";
import metrics from "../evidence/benchmarks.json" with { type: "json" };
import independent from "../evidence/spot-independent.json" with { type: "json" };
import development from "../evidence/spot-development.json" with { type: "json" };
import clean from "../evidence/spot-locked.json" with { type: "json" };
import stress from "../evidence/spot-stress.json" with { type: "json" };
import compounds from "../evidence/compounds.json" with { type: "json" };
function newLens(data) {
  return {
    n: data.rows.length,
    original: data.rows.filter((t) => t.original <= 30).length,
    updated: data.rows.filter((t) => t.distance <= 30).length,
  };
}
const names = {
  locked: "Fresh worksheets",
  stress: "Heavier camera distortion",
  field: "OpenIntro · Chapter 1",
};
const notes = {
  locked:
    "New sheet seeds from the same nine edit families used for learning. The views of a page share perturbations between the control and its edited counterpart.",
  stress:
    "Both cameras move. Larger shifts, blur, compression and light variation make it easier for the model to miss changes. The review bucket should grow.",
  field:
    "85 real PDF slide backgrounds from a new layout family. Each received a simulated camera pass and a controlled inserted mark. These are not real photographs.",
};
const lens = {
  locked: clean.summary,
  stress: stress.summary,
  field: newLens(development),
};
const score = (n) => (n * 100).toFixed(1) + "%";
function counts(row) {
  const categories = [
    ["change", "Edit flagged"],
    ["review", "Review"],
    ["repeat", "Likely repeat"],
  ];
  const n = Object.values(row).reduce((a, b) => a + b, 0);
  return (
    '<div class="mix" aria-hidden="true">' +
    categories
      .map(
        ([k]) =>
          '<span class="' +
          k +
          '" style="width:' +
          (100 * row[k]) / n +
          '%"></span>',
      )
      .join("") +
    '</div><div class="mixlabels">' +
    categories
      .map(
        ([k, s]) =>
          '<span><i class="' +
          k +
          '"></i>' +
          s +
          " <b>" +
          row[k] +
          "</b></span>",
      )
      .join("") +
    "</div>"
  );
}
function evidence() {
  const extra = newLens(independent);
  const misses = independent.rows
    .filter((t) => t.distance > 30)
    .map((t) => t.seed);
  const $lab = $("#lab");
  $lab.innerHTML = `<div class="pagehead"><div><span class="eyebrow">Evidence &nbsp; / &nbsp; Image checks</span><h1>What slipped through?</h1><p>The expensive mistake is calling a changed sheet a repeat. The desk can also ask you to review it.</p></div>
 <button id="get-stats">${icon("Download")} Get the results</button></div>
 <div class="switches sets">${Object.entries(names)
   .map(([k, v]) => '<button data-set="' + k + '">' + v + "</button>")
   .join("")}</div>
 <div id="numbers" class="box" aria-live="polite"></div>
 <article class="box improvement"><div><span class="eyebrow">One improvement · New test</span><h2>Stop chasing the edge</h2>
 <p>Dark page borders drew the lens away from small edits. For the lens only, Delta now gives more weight to ink that has no nearby match and less to the frame. A spot counts as a hit within 30 pixels on a 576 × 768 grid.</p>
 <p>OpenIntro Chapter 1 helped design the repair. The revised locator was frozen before looking at Chapter 2. The same scoring model gave both versions the very same advice.</p><p>It still missed pages ${misses.join(", ")} of Chapter 2. Check dense slides yourself.</p></div>
 <div class="gain">${[
   [lens.field, "Repair set · Ch. 1"],
   [extra, "New test · Ch. 2"],
 ]
   .map(
     ([s, name]) =>
       '<div><span class="mono">' +
       name +
       "</span><strong>" +
       s.original +
       " " +
       icon("ArrowRight") +
       " " +
       s.updated +
       "<small> / " +
       s.n +
       "</small></strong><p>First location within 30 px</p></div>",
   )
   .join("")}</div></article>
 <div class="story">
 <article><span class="eyebrow">Input</span><h2>One mark at a time</h2><p>Each worksheet has a control and an edit. Nine synthetic edit families include a decimal, a minus becoming a plus, a superscript and a colour change. The field test uses four inserted marks. Nothing here measures whether an answer is true.</p></article>
 <article><span class="eyebrow">Learning</span><h2>Small model, local work</h2><p>125 boosted trees learn from 3,960 pairs. Another 900 validation pairs set the repeat cutoff. The features describe alignment, stroke distance, colour and local ink. Names, text and document IDs are excluded.</p></article>
 <article><span class="eyebrow">Decision</span><h2>People own the packet</h2><p>A score at or below 0.17 can suggest a repeat only after quality checks. A score of at least 0.68 and usable alignment can flag an edit. Uncertainty gets a review. PDF text differences can veto image matching.</p></article>
 </div>
 <details class="box more"><summary>What was the language test measuring?</summary>
 <p>The vision model learns from pixels. Question handling uses a separate English example matcher with rules. The matcher alone routed 16 of 30 deliberate tricks to the target response. With clause checks, all 30 matched. Each example was visible during repair.</p>
 <p>We also paired each trick with each allowed request, in both orders. This gave ${compounds.stats[0].matched}/720 before and ${compounds.stats[1].matched}/720 after. Those prompts reuse the same words and are not independent trials. Try an indirect expression on the <a href="#boss">Boss Check</a>.</p></details>
 <details class="box more"><summary>Where did the data come from?</summary><p>The synthetic worksheets, diagrams and edits were generated specifically for TinyDelta. Field layouts come from <a target="_blank" rel="noreferrer" href="https://www.openintro.org/book/os/">OpenIntro Statistics</a>, lecture slides for <a target="_blank" rel="noreferrer" href="https://github.com/OpenIntroStat/openintro-statistics-slides/blob/master/Chp%201/chp1.pdf">Chapter 1</a> and <a target="_blank" rel="noreferrer" href="https://github.com/OpenIntroStat/openintro-statistics-slides/blob/master/Chp%202/chp2.pdf">Chapter 2</a>. No source slide images are included.</p>
 <p>OpenAI Codex designed and implemented this project, generated the questions and ran the development tests. There are no claimed student contributions or human study results. PDF.js reads PDFs and pdf-lib writes new image packets. See the <a href="./source.zip" download="TinyDelta-source.zip">source and notices</a> for versions, licensing and reproducibility.</p></details>
 <details class="box more"><summary>What should I avoid?</summary><p>Do not trust the system with exam records or a sole copy of anything important. Severe crops, colour casts, sideways shots, faint pencil and tiny marks can defeat it. Matching page pairs is a convenience, not a complete search for duplicates. Compare original files. The exported copy flattens text, forms, tags and links.</p></details>`;
  function show(name) {
    const info = metrics.reports[name];
    const { classification: c, documents: n, baselines: b } = info;
    const repair = lens[name];
    for (const el of all("[data-set]"))
      el.setAttribute("aria-pressed", String(name === el.dataset.set));
    $("#numbers").innerHTML =
      `<div class="digits"><span class="eyebrow">Changed pages called repeats</span>
   <h2>${c.edits.repeat}<small> / ${n}</small></h2>
   <p>The 95% Wilson interval goes up to <b>${score(info.editMissCI[1])}</b>. Zero observed misses cannot guarantee zero risk.</p>
   <span class="small">First marker hits after the lens repair &nbsp; <b>${repair.updated}/${n}</b></span></div>
   <div class="mixarea"><h3>${n} changed pages</h3>${counts(c.edits)}<h3>${n} unchanged controls</h3>${counts(c.copies)}</div>
   <div class="bottomline"><p><b>${names[name]}.</b> ${notes[name]}</p><div class="baseline"><span>Correct in a forced choice</span><b>Thumbnail ${b.thumbnail.correct}/${n * 2}</b><b>Trees ${b.trees.correct}/${n * 2}</b></div>
   <p class="small">This last comparison forces every page to be a repeat or an edit. The thumbnail uses 0.975 similarity and the model uses 0.5. The desk uses the cautious three-way decision above. File pairing and PDF text are outside this test.</p></div>`;
  }
  for (const b of all("[data-set]")) b.onclick = () => show(b.dataset.set);
  $("#get-stats").onclick = () =>
    download(
      "TinyDelta-evidence.json",
      JSON.stringify(
        {
          metrics,
          updatedLens: { ...lens, chapter2: extra, chapter2Misses: misses },
          compounds,
        },
        null,
        2,
      ),
      "application/json",
    );
  show("locked");
}
export function panels() {
  agentPage();
  const trial = new Trial();
  evidence();
  document.addEventListener("keydown", (e) => {
    if (
      e.defaultPrevented ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      $("#trial").hidden ||
      $("#modal").open ||
      !trial.started
    )
      return;
    if (["s", "d"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      trial.answer(e.key.toLowerCase() === "d");
    }
  });
  return {
    onTab(id) {
      if (id !== "trial") trial.leave();
    },
  };
}
