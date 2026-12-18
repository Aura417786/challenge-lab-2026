import { deck, choose, summarize, cues, setFromHash } from "./ear.mjs";
import { render } from "./sound.mjs";
import { events } from "./curves.mjs";

const $ = (id) => document.getElementById("ear" + id);
const el = (tag, text = "") => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};
const label = (id, str) => {
  $(id).textContent = str;
};
const makeSVG = (tag, attrs = {}) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
function solution(q) {
  const rows = q.chart.rows,
    svg = makeSVG("svg", {
      viewBox: "0 0 480 134",
      role: "img",
      "aria-label":
        "Answer graph. Solid purple is the pure tone, dashed green is the reed. Measurements follow the explanation.",
    });
  const x = (i) => 20 + i * 73.3,
    y = (v) => 108 - (v - 1) * 11.5;
  for (let i = 0; i <= 6; i++) {
    svg.append(
      makeSVG("line", {
        x1: x(i),
        x2: x(i),
        y1: 9,
        y2: 111,
        stroke: "#38394b",
      }),
    );
    const t = makeSVG("text", {
      x: x(i),
      y: 130,
      "text-anchor": "middle",
      fill: "#c8c9d5",
      "font-size": 13,
    });
    t.textContent = i;
    svg.append(t);
  }
  for (const j of [1, 2]) {
    const color = j === 1 ? "#c4acff" : "#81e4c9";
    let path = "",
      start = true;
    for (const row of rows) {
      if (row[j] === null) {
        start = true;
        continue;
      }
      path += (start ? " M" : " L") + x(row[0]) + " " + y(row[j]);
      start = false;
    }
    svg.append(
      makeSVG("path", {
        d: path,
        stroke: color,
        "stroke-width": 3,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "stroke-dasharray": j === 1 ? "none" : "7 6",
        fill: "none",
      }),
    );
    for (const row of rows)
      if (row[j] !== null)
        svg.append(
          makeSVG("circle", {
            cx: x(row[0]),
            cy: y(row[j]),
            r: 4,
            fill: color,
          }),
        );
  }
  for (const mark of events(q.chart)) {
    const a = rows[Math.floor(mark.x)],
      b = rows[Math.ceil(mark.x)],
      value = a[1] + (mark.x - a[0]) * (b[1] - a[1]);
    svg.append(
      makeSVG("circle", {
        cx: x(mark.x),
        cy: y(value),
        r: 8,
        fill: "none",
        stroke: "#ffd388",
        "stroke-width": 2,
      }),
    );
  }
  svg.append(
    makeSVG("line", {
      id: "earMarker",
      x1: 20,
      x2: 20,
      y1: 8,
      y2: 110,
      stroke: "#fcf8f0",
      "stroke-width": 1.7,
      opacity: 0,
    }),
  );
  $("Graph").replaceChildren(svg);
  const t = el("table");
  t.setAttribute("aria-label", "Values at each beat");
  const head = t.createTHead().insertRow();
  q.chart.labels.forEach((s) => {
    const h = el("th", s);
    h.scope = "col";
    head.append(h);
  });
  const body = t.createTBody();
  for (const row of rows) {
    const r = body.insertRow();
    row.forEach((v, i) => {
      if (!i) {
        const h = el("th", String(v));
        h.scope = "row";
        r.append(h);
      } else r.insertCell().textContent = v === null ? "Missing" : String(v);
    });
  }
  $("Data").querySelector("div").replaceChildren(t);
}
function number() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
function save(record) {
  const link = el("a");
  link.download = "PlotDuet-ear-" + record.seed + ".json";
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(record, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
}
export function install({ player, stop }) {
  const modal = $("Session");
  let set = [],
    seed,
    answers = [],
    current = 0,
    heard = 0,
    ticket = 0,
    playing = "",
    report = null;
  const pilot = document.getElementById("letters");
  const topics = {
    finish: "Pitch",
    turns: "Lead changes",
    gap: "Missing data",
  };
  const resolved = () => answers.length > current;
  const message = (s) => label("Announce", s);
  function focus(id) {
    $(id).focus({ preventScroll: true });
    modal.scrollTop = 0;
  }
  function menu() {
    for (const b of $("Choices").children)
      b.disabled = !heard || Boolean(playing) || resolved();
    $("Play").querySelector("span").textContent =
      playing === "clip" ? "Stop clip" : heard ? "Replay clip" : "Play clip";
    $("Studio").classList.toggle("playing", playing === "clip");
    $("Mono").disabled = resolved();
    for (const id of ["Pure", "Reed"])
      $(id).setAttribute("aria-pressed", String(playing === id));
  }
  function resetAudio() {
    ++ticket;
    player.stop();
    playing = "";
    $("Line").firstElementChild.style.transform = "scaleX(0)";
    $("Marker")?.setAttribute("opacity", "0");
    menu();
  }
  function track() {
    $("Track").replaceChildren(
      ...set.map((q, i) => {
        const b = el("span");
        if (answers[i]) b.className = answers[i].correct ? "good" : "miss";
        else if (i === current) b.className = "now";
        return b;
      }),
    );
  }
  function ready() {
    return heard
      ? "Choose an answer or replay the clip."
      : "Listen to the full clip to unlock the answers.";
  }
  function idle() {
    message(
      resolved() ? "Replay the clip to compare it with the graph." : ready(),
    );
  }
  function reply(i) {
    if (playing || !heard || resolved() || report) return;
    const q = set[current];
    const r = choose(q, i, heard, $("Mono").checked);
    answers.push(r);
    track();
    menu();
    $("Choices").hidden = true;
    $("Graph").hidden = false;
    $("Spectrum").hidden = true;
    solution(q);
    label(
      "Message",
      r.correct
        ? "You got it · " + r.answer
        : "You picked " + r.choice + ". Answer · " + r.answer,
    );
    $("Feedback").classList.toggle("miss", !r.correct);
    label("Why", q.explanation);
    $("After").hidden = false;
    label("Next", current === set.length - 1 ? "See results" : "Next clip");
    idle();
    $("Feedback").focus();
    $("Next").scrollIntoView({ block: "nearest" });
  }
  async function play(what) {
    if (report || !modal.open) return;
    const abort = what === playing;
    resetAudio();
    if (abort) {
      idle();
      return;
    }
    const token = ticket;
    playing = what;
    const full = what === "clip",
      mono = $("Mono").checked;
    const q = set[current];
    menu();
    message(
      full
        ? "Listening…"
        : what === "Pure"
          ? "Pure tone sample."
          : "Reed sample.",
    );
    try {
      await player.ready();
      if (token !== ticket || !modal.open) return;
      const pcm = full
        ? render(q.chart, { ...q.audio, mono })
        : cues(what === "Pure" ? 0 : 1, mono);
      player.play(pcm, 0, (pos, ended) => {
        if (token !== ticket) return;
        if (full)
          $("Line").firstElementChild.style.transform = `scaleX(${pos})`;
        const marker = $("Marker");
        if (full && marker) {
          marker.setAttribute("opacity", ended ? 0 : 1);
          marker.setAttribute("transform", "translate(" + 439.8 * pos + ",0)");
        }
        if (ended) {
          if (full && !resolved()) heard++;
          playing = "";
          menu();
          idle();
        }
      });
    } catch {
      if (token !== ticket) return;
      resetAudio();
      message(
        "Audio is unavailable. Allow audio playback, or close this exercise and use the main data table.",
      );
    }
  }
  function question() {
    resetAudio();
    track();
    const q = set[current];
    heard = 0;
    $("Panel").hidden = false;
    $("Finish").hidden = true;
    const shared =
      "https://plotduet-listen.huafeihua560.chatgpt.site/#ear=" + seed;
    $("ID").value = shared;
    $("Share").title =
      "Set " + seed + " · link contains only the lesson number";
    $("Share").setAttribute("aria-expanded", "false");
    $("Copy").hidden = true;
    if (
      location.protocol === "https:" &&
      location.hostname === "plotduet-listen.huafeihua560.chatgpt.site"
    ) {
      try {
        history.replaceState(null, "", "#ear=" + seed);
      } catch {}
    }
    label("Step", `Clip ${current + 1} of 6 · ${topics[q.skill]}`);
    label("Title", q.prompt);
    label("Hint", q.hint);
    $("Data").open = false;
    $("Graph").replaceChildren();
    $("Data").querySelector("div").replaceChildren();
    $("Graph").hidden = true;
    $("After").hidden = true;
    $("Spectrum").hidden = false;
    $("Choices").hidden = false;
    $("Choices").replaceChildren(
      ...q.options.map((ans, i) => {
        const b = el("button", ans);
        b.onclick = () => reply(i);
        return b;
      }),
    );
    label("Message", "");
    label("Why", "");
    menu();
    idle();
    focus("Title");
  }
  function begin(value) {
    seed = value;
    set = deck(seed);
    current = 0;
    answers = [];
    report = null;
    question();
  }
  function finish() {
    report = summarize(seed, answers);
    $("Panel").hidden = true;
    $("Finish").hidden = false;
    label("Step", "Set complete");
    label("Title", `${report.correct} of 6 correct`);
    const missed = Object.keys(topics).filter((k) =>
      answers.some((a) => a.skill === k && !a.correct),
    );
    label(
      "Summary",
      missed.length
        ? "Try again with a focus on " +
            missed.map((k) => topics[k].toLowerCase()).join(" and ") +
            "."
        : "You recognized all three patterns. Try a new set or repeat these clips in mono.",
    );
    $("Scores").replaceChildren(
      ...answers.map((r, i) => {
        const li = el("li");
        const txt = el("span", i + 1 + " · " + topics[r.skill]);
        const verdict = el("strong", r.correct ? "Correct" : "Review");
        const solution = el("span", r.answer);
        if (!r.correct) li.className = "miss";
        li.append(txt, solution, verdict);
        return li;
      }),
    );
    focus("Title");
  }
  $("Next").onclick = () => {
    if (!resolved()) return;
    resetAudio();
    if (++current === set.length) {
      finish();
      return;
    }
    question();
  };
  $("Mono").onchange = () => {
    resetAudio();
    heard = 0;
    menu();
    message("Playback changed. Listen to this clip from the start.");
  };
  $("Again").onclick = () => begin(number());
  $("Replay").onclick = () => begin(seed);
  $("Export").onclick = () => {
    if (report) save(report);
  };
  $("Play").onclick = () => play("clip");
  $("Pure").onclick = () => play("Pure");
  $("Reed").onclick = () => play("Reed");
  $("Share").onclick = () => {
    $("Copy").hidden = !$("Copy").hidden;
    $("Share").setAttribute("aria-expanded", String(!$("Copy").hidden));
    if (!$("Copy").hidden) {
      $("ID").focus();
      $("ID").select();
      $("Copy").scrollIntoView({ block: "nearest" });
    }
  };
  $("ID").onclick = () => $("ID").select();
  $("Close").onclick = () => modal.close();
  modal.addEventListener("close", () => {
    resetAudio();
    if (location.hash === "#ear" || setFromHash(location.hash) !== null)
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch {}
    $("Open").focus({ preventScroll: true });
  });
  modal.addEventListener("keydown", (e) => {
    if (
      e.defaultPrevented ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.repeat ||
      report ||
      e.target === $("ID") ||
      !pilot.checked
    )
      return;
    if (e.key.toLowerCase() === "k") {
      e.preventDefault();
      play("clip");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && modal.open && playing) {
      resetAudio();
      idle();
    }
  });
  const open = (lesson = null) => {
    if (modal.open || document.getElementById("dialog").open) return;
    stop();
    modal.showModal();
    if (!set.length || (lesson !== null && lesson !== seed)) {
      $("Mono").checked = document.getElementById("mono").checked;
      begin(lesson ?? number());
    } else {
      if (!report) idle();
      focus("Title");
    }
  };
  $("Spectrum").replaceChildren(
    ...Array.from({ length: 49 }, (_, i) => {
      const bar = el("i");
      bar.style.setProperty(
        "--n",
        String(
          8 +
            Math.round(
              32 * Math.sin(i * 0.34) ** 2 + 28 * Math.cos(i * 0.61) ** 2,
            ),
        ),
      );
      bar.style.setProperty("--offset", String((-i * 0.083).toFixed(3)) + "s");
      return bar;
    }),
  );
  $("Open").onclick = () => open();
  function fromURL() {
    const lesson = setFromHash(location.hash);
    if (lesson !== null || location.hash === "#ear") open(lesson);
  }
  window.addEventListener("hashchange", fromURL);
  fromURL();
}
