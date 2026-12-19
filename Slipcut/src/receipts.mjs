import { trials, audit } from "./recount.mjs";
import packet from "../words/word-decisions.json" with { type: "json" };
import report from "../words/word-results.json" with { type: "json" };

const color = ["#bbef91", "#9bc9ff", "#e7b16b", "#fc8676", "#9399a4"];
const fmt = (i) => String(i + 1).padStart(2, "0");
const pct = (n, d) => ((100 * n) / d).toFixed(1) + "%";
function describe(d, labels) {
  const extras = [];
  if (d.target != null) extras.push("target " + fmt(d.target));
  if (d.proposed != null) extras.push("linked " + fmt(d.proposed));
  if (d.goal != null) extras.push("changed word " + (d.goal + 1));
  if (d.pin >= 0) extras.push("pointed at " + (d.pin + 1));
  return labels[d.tone] + (extras.length ? " · " + extras.join(" · ") : "");
}
function digest(read, key, noise) {
  const { n, counts, flag, pin, link } = read;
  const side = noise ? "noise-" : "clean-";
  if (key === "swap") {
    const baseline = report.timing_baseline.swap;
    return [
      flag,
      "lines flagged",
      `${counts[0]} lines linked to the right partner. ${link - counts[0]} linked in error. ${noise ? "White noise was added at 12 dB SNR." : "A letters-per-second rule flagged " + baseline + " of these lines."} All 12 lines were flagged for every reader.`,
    ];
  }
  if (key === "original")
    return [
      flag + pin,
      "false warnings",
      `${flag} line alerts and ${pin} word hints on unchanged captions. ${counts[4]} skipped. The rate counts all ${n} recordings.`,
    ];
  if (key === "center" || key === "word") {
    const data = report.pointers[side + trials[key].spot];
    return [
      counts[0],
      "exact locations",
      `${pin} words marked. ${counts[3]} marks on the wrong word. ${flag} whole-line ${flag === 1 ? "flag" : "flags"}. The 95% interval for exact hits is ${pct(data.localization_ci95[0], 1)} to ${pct(data.localization_ci95[1], 1)}.`,
    ];
  }
  return [
    flag,
    "lines flagged",
    `${link} lines linked in error. With no correct swap available, a warning without a link is safer. ${counts[4]} skipped.`,
  ];
}

const layout = `<section aria-label="Word benchmark" id="wTrial">
 <div class="wControls">
  <label><span class="sr">Intervention</span><select id="wCondition"></select></label>
  <div class="wNoise" role="group" aria-label="Listening condition"><button id="wClean">Clean</button><button id="wHiss">Add hiss</button></div>
 </div>
 <div class="wResult"><div id="wMetric"><strong id="wAmount"></strong><span id="wCount"></span></div><span id="wTake"></span></div>
 <p id="wGoal"></p>
 <div class="wSheet">
 <div class="wIntro"><b>40 readers</b><span>12 lines each · choose a column</span></div>
 <div id="wGrid" role="group" aria-label="Results by anonymous reader. Use left and right arrows."></div>
 <div id="wLegend"></div>
 <div id="wTrack">
  <button id="wPrevious" aria-label="Previous reader">‹</button>
  <span id="wReader"></span>
  <button id="wNext" aria-label="Next reader">›</button>
  <button id="wMiss">Next exception</button>
 </div>
 <details id="wDetail"><summary>Inspect this reader’s decisions</summary><ol></ol></details>
 </div>
 <p id="wExplain"></p>
 <details id="wDesign">
  <summary>How was this tested?</summary>
  <p>These are constructed English caption errors. We fixed the model, selection, settings and analysis before evaluation on LibriSpeech test-clean. Each reader supplied 12 complete recordings. All conditions reuse the same 480 clips. We scored detection of known edits. Editors may also want to make other corrections.</p>
  <p>The chart counts stored decisions in your browser. Switch conditions to see the same clip again. A whole-line flag suppresses the optional word hint. The word test measures the exact position in a caption. It does not test the playback boundaries. Intervals use 10,000 resamples of readers. Read speech does not establish performance in conversation or music.</p>
  <p>Sentence and word thresholds came from development speakers. The word model uses roughly 28 hours of English speech for training. This test held timings fixed. It does not assess errors from the timing pass.</p>
 </details>
</section>`;
export function drawWords(panel) {
  panel.innerHTML = layout;
  const at = (id) => panel.querySelector("#w" + id);
  const set = (id, t) => (at(id).textContent = t);
  const choice = at("Condition");
  for (const [k, v] of Object.entries(trials))
    choice.add(new Option(v.name, k));
  let key = choice.value,
    noise = false,
    reader = 0,
    read,
    columns;
  const misses = (g) => g.some((d) => d.tone !== 0);
  function choose(i, focus = false) {
    reader = (i + 40) % 40;
    const block = read.groups[reader];
    for (const [j, col] of columns.entries()) {
      col.tabIndex = reader === j ? 0 : -1;
      col.setAttribute("aria-pressed", String(j === reader));
    }
    set(
      "Reader",
      "Reader " +
        fmt(reader) +
        " · " +
        read.labels[0] +
        " " +
        block.filter((d) => d.tone === 0).length +
        "/12",
    );
    at("Detail")
      .querySelector("ol")
      .replaceChildren(
        ...block.map((d) => {
          const row = document.createElement("li");
          if (d.tone === 3) row.dataset.error = "true";
          const marker = document.createElement("span");
          marker.textContent =
            fmt(d.slot - 1) + " · " + d.seconds.toFixed(1) + " s";
          row.append(
            marker,
            document.createTextNode(describe(d, read.labels)),
          );
          return row;
        }),
      );
    if (focus) columns[reader].focus();
  }
  function show() {
    key = choice.value;
    read = audit(packet, key, noise);
    at("Clean").setAttribute("aria-pressed", String(!noise));
    at("Hiss").setAttribute("aria-pressed", String(noise));
    const [v, label, sentence] = digest(read, key, noise);
    set("Amount", pct(v, read.n));
    set("Count", v + " / " + read.n + " " + label);
    set("Take", sentence);
    set("Goal", trials[key].goal);
    columns = read.groups.map((g, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.title = "Reader " + fmt(i);
      b.setAttribute("aria-label", b.title);
      for (const d of g) {
        const cell = document.createElement("span");
        cell.title =
          b.title +
          " · " +
          fmt(d.slot - 1) +
          " · " +
          describe(d, read.labels);
        cell.style.backgroundColor = color[d.tone];
        b.append(cell);
      }
      b.onclick = () => choose(i);
      b.onkeydown = (e) => {
        const where = {
          ArrowLeft: i - 1,
          ArrowRight: i + 1,
          Home: 0,
          End: 39,
        }[e.key];
        if (Number.isInteger(where)) {
          e.preventDefault();
          choose(where, true);
        }
      };
      return b;
    });
    at("Grid").replaceChildren(...columns);
    at("Legend").replaceChildren(
      ...read.counts.flatMap((n, i) => {
        if (!n) return [];
        const el = document.createElement("span");
        el.style.setProperty("--tint", color[i]);
        el.textContent = read.labels[i] + " " + n;
        return [el];
      }),
    );
    at("Miss").disabled = !read.groups.some(misses);
    set(
      "Explain",
      key === "swap"
        ? "Try a harder test. Change one word or add hiss. In the Unchanged view, even one warning is a false alarm."
        : "Rows run from line 01 to line 12. Use Next exception for results outside the green category, including skipped lines. Each link contributes two lines.",
    );
    choose(reader);
  }
  at("Reader").setAttribute("role", "status");
  choice.onchange = show;
  at("Clean").onclick = () => {
    noise = false;
    show();
  };
  at("Hiss").onclick = () => {
    noise = true;
    show();
  };
  at("Previous").onclick = () => choose(reader - 1);
  at("Next").onclick = () => choose(reader + 1);
  at("Miss").onclick = () => {
    for (let k = 1; k <= 40; k++)
      if (misses(read.groups[(reader + k) % 40])) {
        choose(reader + k);
        at("Detail").open = true;
        break;
      }
  };
  if (location.hash === "#exception") {
    choice.value = "fragment";
    show();
    const j = read.groups.findIndex((g) => g.some((d) => d.tone === 3));
    if (j >= 0) {
      choose(j);
      at("Detail").open = true;
    }
  } else show();
}
