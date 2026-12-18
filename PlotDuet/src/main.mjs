import {
  createIcons,
  createElement,
  Keyboard,
  Upload,
  Download,
  ChevronDown,
  Volume2,
  VolumeX,
  EyeOff,
  Eye,
  Play,
  Pause,
  Headphones,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  LocateFixed,
  Table2,
  X,
} from "lucide";
import grid from "../data/grid.csv";
import renewables from "../data/renewables.csv";
import { parseSeries, at, events, nearest } from "./curves.mjs";
import { Player, render, wav } from "./sound.mjs";
import { graph, fmt, xfmt } from "./graph.mjs";
import "./style.css";
import "./practice.css";
import { install } from "./practice.mjs";

const $ = (id) => document.getElementById(id);
createIcons({
  icons: {
    Keyboard,
    Upload,
    Download,
    ChevronDown,
    Volume2,
    EyeOff,
    Play,
    Headphones,
    ChevronLeft,
    ChevronRight,
    GitCompareArrows,
    LocateFixed,
    Table2,
    X,
  },
  attrs: { "aria-hidden": "true" },
});
const icon = (btn, o) => {
  const svg = createElement(o);
  svg.setAttribute("aria-hidden", "true");
  btn.querySelector("svg").replaceWith(svg);
};
const text = (id, s) => {
  $(id).textContent = s;
};
const speak = (s) => text("announce", s);
const samples = {
  grid,
  renewables,
  exercise:
    "Time,Guitar,Piano\n0,7,2\n1,5,3\n2,4,4\n3,4,4\n4,5,2\n5,6,1\n6,,6\n7,2,7\n8,4,5\n9,7,2\n10,5,4",
};
const player = new Player();
let a,
  ev,
  channels = [true, true],
  running = false,
  pct = 0,
  point = 0,
  which = 0,
  draw,
  unit = "TWh",
  page = 0,
  hidden = false,
  dataKey = "grid",
  customName = "",
  customUnit = "",
  seen = false;
let nonce = 0;
const mono = () => $("mono").checked;
function position(x) {
  return (x - a.start) / (a.end - a.start);
}
function actual(p) {
  return a.start + p * (a.end - a.start);
}
function speed() {
  return Number($("speed").value);
}
function settings() {
  return {
    duration: speed(),
    channels,
    markers: $("marks").checked,
    mono: mono(),
  };
}
function seriesName(n) {
  return a.labels[n + 1];
}
function sayGap(v) {
  if (v.includes(null)) return "No comparison at this point.";
  const diff = v[0] - v[1];
  if (Math.abs(diff) <= Number.EPSILON * Math.max(1, ...v.map(Math.abs)) * 16)
    return "Both series are level.";
  return (
    seriesName(diff > 0 ? 0 : 1) +
    " leads by " +
    fmt(Math.abs(diff)) +
    " " +
    unit +
    "."
  );
}
function summary(x) {
  const ys = at(a, x);
  return (
    xfmt(x) +
    ". " +
    seriesName(0) +
    ", " +
    fmt(ys[0]) +
    ". " +
    seriesName(1) +
    ", " +
    fmt(ys[1]) +
    ". " +
    sayGap(ys)
  );
}
function setPoint(x, announce = false) {
  point = x;
  pct = Math.max(0, Math.min(1, position(x)));
  const v = at(a, x),
    dur = speed();
  const slider = $("scrub");
  slider.value = Math.round(1e4 * pct);
  slider.style.setProperty("--progress", 100 * pct + "%");
  const exact = a.rows[nearest(a, x)][0] === x;
  const xstr = exact ? xfmt(x) : "≈ " + xfmt(+x.toFixed(3));
  slider.setAttribute(
    "aria-valuetext",
    hidden
      ? (pct * dur).toFixed(1) + " seconds"
      : (exact ? "" : "Interpolated. ") + summary(x),
  );
  text("time", (pct * dur).toFixed(1) + " s");
  text("duration", dur + " s");
  text("year", xstr);
  text("a", fmt(v[0]));
  text("b", fmt(v[1]));
  text("gap", sayGap(v));
  $("prev").disabled = x <= a.start;
  $("next").disabled = x >= a.end;
  if (announce)
    speak(
      hidden
        ? "Position " + Math.round(pct * 100) + " percent"
        : (exact ? "" : "Estimated. ") + summary(x),
    );
  if (draw && !hidden) draw(x, channels);
}
function refreshGraph() {
  if (!hidden) {
    draw = graph($("chart"), a, ev, (x) => stepTo(a.rows[nearest(a, x)][0]));
    draw(point, channels);
  }
}
function describeEvent(e) {
  if (!e) return "No crossing or tie was found. Blank cells stay silent.";
  const labels = e.after
    ? seriesName(e.after > 0 ? 0 : 1) + " takes the lead."
    : "";
  if (!e.observed)
    return (
      "Between " +
      xfmt(e.left) +
      " and " +
      xfmt(e.right) +
      ", " +
      labels +
      " The crossing is estimated."
    );
  const when =
    e.until !== e.x
      ? "from " + xfmt(e.x) + " to " + xfmt(e.until)
      : "at " + xfmt(e.x);
  if (e.kind === "cross") return "The lines tie " + when + ". " + labels;
  if (e.kind === "touch")
    return "The lines touch " + when + ". The lead stays the same.";
  return "A tie " + when + ". There is no evidence of a reversal.";
}
function eventCard() {
  const count = ev.filter((s) => s.kind === "cross").length;
  text(
    "eventTitle",
    count +
      " lead change" +
      (count === 1 ? "" : "s") +
      (ev.length > 1 ? " · Event " + (which + 1) + " of " + ev.length : ""),
  );
  text("event", describeEvent(ev[which]));
  $("jump").disabled = !ev.length;
  $("jump").querySelector("span").textContent =
    ev.length > 1
      ? "Play next event"
      : ev[0]?.kind === "cross"
        ? "Hear crossing"
        : "Hear event";
}
function markPlaying(on) {
  running = on;
  icon($("listen"), on ? Pause : Play);
  $("listen").setAttribute("aria-label", on ? "Pause chart" : "Play chart");
}
function stop() {
  nonce++;
  player.stop();
  markPlaying(false);
}
async function play(start = pct, until = 1) {
  stop();
  const request = nonce;
  try {
    await player.ready();
    if (request !== nonce) return;
    if (start >= 0.99999) start = 0;
    setPoint(actual(start));
    const data = render(a, settings());
    markPlaying(true);
    player.play(data, start, (p, ended) => {
      if (nonce !== request) return;
      setPoint(actual(Math.min(until, p)));
      if (ended || p >= until) {
        if (hidden && start < 0.01 && until === 1) seen = true;
        stop();
        speak(hidden ? "Playback finished. Pick a voice." : summary(point));
      }
    });
  } catch (err) {
    stop();
    speak("Audio unavailable. The keyboard reader and table still work.");
    text("gap", "Audio unavailable on this device.");
  }
}
const toggle = () => (running ? stop() : play(hidden ? 0 : pct));
async function stepTo(x) {
  stop();
  const req = nonce;
  setPoint(x, true);
  try {
    await player.ready();
    if (nonce === req) player.ping(a, at(a, x), channels, mono());
  } catch {}
}
function step(dir) {
  let i = nearest(a, point);
  if ((dir > 0 && a.rows[i][0] <= point) || (dir < 0 && a.rows[i][0] >= point))
    i += dir;
  stepTo(a.rows[Math.max(0, Math.min(i, a.rows.length - 1))][0]);
}
let nextEvent = 0;
function jump() {
  if (!ev.length || hidden) return;
  which = nextEvent;
  nextEvent = (nextEvent + 1) % ev.length;
  eventCard();
  const e = ev[which],
    k = position(e.x),
    k2 = position(e.until ?? e.x),
    margin = 1.1 / speed();
  speak(describeEvent(e));
  play(Math.max(0, k - margin), Math.min(1, k2 + margin));
}
function refreshChannels() {
  for (const [j, id] of ["left", "right"].entries()) {
    $(id).setAttribute("aria-pressed", String(channels[j]));
    $(id).title = channels[j] ? "Mute this voice" : "Listen to this voice";
    icon($(id), channels[j] ? Volume2 : VolumeX);
  }
}
function mute(n) {
  channels[n] = !channels[n];
  if (!channels.some(Boolean)) channels[1 - n] = true;
  refreshChannels();
  if (running) play();
  else setPoint(point);
}
function populateQuiz() {
  $("quizBtns").replaceChildren();
  const last = a.rows.at(-1);
  const answer =
    last[1] === null || last[2] === null
      ? 3
      : last[1] === last[2]
        ? 2
        : last[1] > last[2]
          ? 0
          : 1;
  const labels = [seriesName(0), seriesName(1), "Level", "Missing"];
  for (const [i, name] of labels.entries()) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      if (!seen) {
        text("quizResult", "Play to the end before answering.");
        return;
      }
      text(
        "quizResult",
        (i === answer
          ? "Correct. "
          : "The answer is " + labels[answer] + ". ") + summary(a.end),
      );
    };
    $("quizBtns").append(b);
  }
}
function mask(value = !hidden) {
  stop();
  hidden = value;
  seen = false;
  $("hide").setAttribute("aria-pressed", String(hidden));
  $("hide").querySelector("span").textContent = hidden
    ? "Show plot"
    : "Hide plot";
  $("hide").setAttribute("aria-label", hidden ? "Show plot" : "Hide plot");
  icon($("hide"), hidden ? Eye : EyeOff);
  for (const id of ["chart", "readout", "pass"]) $(id).hidden = hidden;
  $("quiz").hidden = !hidden;
  $("left").disabled = $("right").disabled = hidden;
  $("marks").disabled = hidden;
  text("quizResult", "");
  if (hidden) {
    channels = [true, true];
    refreshChannels();
    populateQuiz();
    setPoint(a.start);
    speak("Listening exercise. Press K, then pick the higher final voice.");
  } else {
    refreshGraph();
    setPoint(point);
  }
  document.body.classList.toggle("masked", hidden);
}
function choose(key) {
  stop();
  dataKey = key;
  a = parseSeries(samples[key]);
  ev = events(a);
  nextEvent = which = page = 0;
  const real = ["grid", "renewables"].includes(key);
  unit = real ? "TWh" : key === "exercise" ? "units" : customUnit;
  text(
    "title",
    real
      ? "U.S. electricity generation"
      : key === "exercise"
        ? "Where the signal breaks"
        : customName || "My comparison",
  );
  text(
    "subtitle",
    xfmt(a.start) +
      " – " +
      xfmt(a.end) +
      "   ·   " +
      a.rows.length +
      " observations" +
      (unit ? "   ·   " + unit : ""),
  );
  for (const id of ["nameA", "labelA"]) text(id, seriesName(0));
  for (const id of ["nameB", "labelB"]) text(id, seriesName(1));
  $("example").value = key;
  if (real) {
    const source = document.createElement("a");
    source.textContent =
      "U.S. EIA · Monthly Energy Review, table 7.2a · Dec 2026 snapshot";
    source.href =
      "https://www.eia.gov/totalenergy/data/browser/index.php?tbl=T07.02A";
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    $("source").replaceChildren(source);
  } else
    text(
      "source",
      key === "exercise"
        ? "Illustrative data · one deliberately missing observation"
        : "Your file · read locally in this tab",
    );
  channels = [true, true];
  point = a.start;
  mask(false);
  eventCard();
  refreshChannels();
  setPoint(a.start, true);
}
function save() {
  const bytes = wav(render(a, settings()));
  const link = document.createElement("a");
  link.download = "PlotDuet-" + dataKey + ".wav";
  link.href = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
  speak("WAV exported.");
}
const sections = {
  shortcuts: "Keyboard shortcuts",
  uploader: "Open a CSV",
  notes: "How to listen",
  tabular: "Measured observations",
};
function dialog(section) {
  stop();
  for (const name in sections) $(name).hidden = name !== section;
  text("dialogTitle", sections[section]);
  if (section === "tabular") {
    page = Math.floor(nearest(a, point) / 20);
    table();
  }
  if (section === "uploader") {
    text("csvError", "");
    $("paste").value = samples[dataKey];
    $("file").value = "";
  }
  $("dialog").showModal();
}
function table() {
  const t = document.createElement("table"),
    head = t.createTHead().insertRow();
  for (const label of a.labels) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = label;
    head.append(th);
  }
  const body = t.createTBody();
  for (const r of a.rows.slice(page * 20, page * 20 + 20)) {
    const tr = body.insertRow();
    r.forEach((v, j) => {
      const cell = tr.insertCell();
      cell.textContent = v === null ? "Missing" : j ? String(v) : xfmt(v);
    });
  }
  $("dataGrid").replaceChildren(t);
  $("dataGrid").scrollTop = 0;
  text("page", page + 1 + " / " + Math.ceil(a.rows.length / 20));
  $("before").disabled = !page;
  $("after").disabled = (page + 1) * 20 >= a.rows.length;
}
$("apply").onclick = () => {
  try {
    parseSeries($("paste").value);
    samples.custom = $("paste").value;
    customName = $("customTitle").value.trim();
    customUnit = $("customUnit").value.trim();
    if (!$("example").querySelector('option[value="custom"]'))
      $("example").add(new Option("My CSV", "custom"));
    $("dialog").close();
    choose("custom");
    play(0);
  } catch (e) {
    text("csvError", e.message);
  }
};
$("file").onchange = async () => {
  const f = $("file").files[0];
  if (!f) return;
  if (f.size > 2000000) {
    text("csvError", "This file exceeds 2 MB.");
    $("paste").value = "";
    return;
  }
  try {
    $("paste").value = await f.text();
    text("csvError", "");
  } catch {
    text("csvError", "Could not read this file.");
  }
};
$("close").onclick = () => $("dialog").close();
$("before").onclick = () => {
  page--;
  table();
};
$("after").onclick = () => {
  page++;
  table();
};
$("example").onchange = (e) => choose(e.target.value);
$("scrub").oninput = (e) => {
  stop();
  setPoint(actual(e.target.value / 10000));
};
$("scrub").onchange = () => stepTo(a.rows[nearest(a, point)][0]);
for (const id of ["speed", "mono", "marks"])
  $(id).onchange = () => {
    if (running) play();
    else setPoint(point);
  };
const actions = {
  prev: () => step(-1),
  next: () => step(1),
  listen: toggle,
  jump,
  left: () => mute(0),
  right: () => mute(1),
  keys: () => dialog("shortcuts"),
  table: () => dialog("tabular"),
  how: () => dialog("notes"),
  import: () => dialog("uploader"),
  save,
  hide: () => mask(),
};
for (const [id, fn] of Object.entries(actions)) $(id).onclick = fn;
document.addEventListener("keydown", (e) => {
  if (
    $("dialog").open ||
    $("earSession").open ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    ["TEXTAREA", "SELECT"].includes(e.target.tagName)
  )
    return;
  if (e.target.tagName === "INPUT" && e.target.id !== "scrub") return;
  const map = {
    k: toggle,
    e: () => $("earOpen").click(),
    arrowleft: actions.prev,
    arrowright: actions.next,
    home: () => stepTo(a.start),
    end: () => stepTo(a.end),
    j: jump,
    1: actions.left,
    2: actions.right,
    h: actions.hide,
    t: actions.table,
    "?": actions.keys,
  };
  const k = e.key.toLowerCase();
  if (
    !Object.hasOwn(map, k) ||
    (hidden && ["1", "2", "j"].includes(k)) ||
    (k.length === 1 && !$("letters").checked)
  )
    return;
  e.preventDefault();
  if (!e.repeat || k.startsWith("arrow")) map[k]();
});
choose("grid");
new ResizeObserver(refreshGraph).observe($("chart-holder"));

install({ player, stop });
