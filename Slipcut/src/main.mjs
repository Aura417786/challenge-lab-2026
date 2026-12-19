import "./slip.css";
import "./words.css";
import "./queue.css";
import "./receipts.css";
import { drawWords } from "./receipts.mjs";
import { batchStudio } from "./queue-ui.mjs";
import { wordStudio } from "./words-ui.mjs";
import swapped from "../assets/swapped.srt";
import hint from "../assets/phone.srt";
import {
  createIcons,
  ShieldCheck,
  Layers,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  SpellCheck,
  ChartNoAxesCombined,
  CircleHelp,
  FolderOpen,
  RefreshCw,
  AudioLines,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Repeat1,
  Volume2,
  Undo2,
  History,
  ScanLine,
  Info,
  ArrowRight,
  Check,
  Download,
  SlidersHorizontal,
  Workflow,
  Expand,
  Unplug,
  ArrowDownToLine,
  X,
  PencilLine,
} from "lucide";
import demo from "../assets/second-tape.wav";
import wrong from "../assets/wrong.srt";
import cut from "../assets/cut.srt";
import late from "../assets/late.srt";
import drift from "../assets/drift.srt";
import aligned from "../assets/aligned.srt";
import { parse, readTime, validate, serialize, stamp } from "./captions.mjs";
import { changeTime, measure, apply, perCue } from "./engine.mjs";
import { coordinate, fingerprint, history, restore } from "./session.mjs";
import { executor } from "./executor.mjs";
import { downmix } from "./features.mjs";
import { paint, clock, signed } from "./timeline.mjs";
import { Player } from "./transport.mjs";
import { showBenchmarks } from "./proof.mjs";

const icons = {
  ShieldCheck,
  Layers,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  SpellCheck,
  ChartNoAxesCombined,
  CircleHelp,
  FolderOpen,
  RefreshCw,
  AudioLines,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Repeat1,
  Volume2,
  Undo2,
  History,
  ScanLine,
  Info,
  ArrowRight,
  Check,
  Download,
  SlidersHorizontal,
  Workflow,
  Expand,
  Unplug,
  ArrowDownToLine,
  X,
  PencilLine,
};
const $ = (id) => document.getElementById(id);
const icon = (root = document) =>
  createIcons({ icons, root, attrs: { "aria-hidden": "true" } });
icon();
const tracks = { cut, drift, late, aligned, wrong, swapped, hint };
const txt = (id, value) => ($(id).textContent = value);
const esc = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const pct = (v) => (100 * v).toFixed(1) + "%";
const pressed = (id, value) =>
  $(id).setAttribute("aria-pressed", String(value));
const listen = (id, fn) => $(id).addEventListener("click", fn);
const announce = (m) => txt("status", m);
const fail = (msg) => {
  $("alert").hidden = !msg;
  txt("alert", msg);
};
const number = (i) => String(i + 1).padStart(2, "0");
const labels = {
  cut: "One cut detected",
  aligned: "Timing fits",
  hold: "Review needed",
  drift: "Clock drift found",
  offset: "One constant shift",
};
const player = new Player(playhead, (playing) => {
  $("play").innerHTML = playing
    ? '<i data-lucide="pause"></i>'
    : '<i data-lucide="play"></i>';
  $("play").setAttribute("aria-label", playing ? "Pause" : "Play");
  icon($("play"));
});
const dialog = (id) => {
  player.pause();
  $(id).showModal();
};
for (const b of document.querySelectorAll("[data-close]"))
  b.onclick = () => b.closest("dialog").close();
listen("help", () => dialog("about"));
listen("metric", () => dialog("about"));
function proofs(showWords) {
  if (!$("evidence").hasChildNodes()) showBenchmarks($("evidence"));
  if (showWords && !$("wordEvidence").hasChildNodes())
    drawWords($("wordEvidence"));
  $("evidence").hidden = showWords;
  $("wordEvidence").hidden = !showWords;
  pressed("timingProof", !showWords);
  pressed("wordProof", showWords);
  if (!$("proof").open) dialog("proof");
  $("proof").scrollTop = 0;
}
listen("showProof", () => proofs(false));
listen("timingProof", () => proofs(false));
listen("wordProof", () => proofs(true));
listen("open", () => {
  formError("upload", "");
  dialog("files");
});
const formError = (id, message) =>
  ($(id).querySelector(".error").textContent = message);

let project,
  proposed,
  activeJob,
  serial = 0;
let selected = 0,
  track = "B",
  looping = false,
  accepted = false,
  undo = [],
  lastCue = -2;
let originalInput;
const words = wordStudio({
  player,
  icon,
  output,
  locate(i) {
    audition(project.kind === "hold" ? "A" : "B");
    showRow(i, true);
    $("cues")
      .querySelector('[data-cue="' + i + '"] .cue-text')
      ?.focus();
  },
});
const batch = batchStudio({
  player,
  demo,
  tracks,
  output,
  async edit(input, review) {
    if (await start(input)) {
      if (review) words.open();
      else $("play").focus();
    }
  },
});
function busy(yes) {
  $("openBatch").disabled = yes;
  $("desk").setAttribute("aria-busy", yes);
  $("desk").inert = yes || !project;
  $("loading").hidden = !yes;
  for (const id of ["restart", "open", "scenario", "loadList", "editList"])
    $(id).disabled =
      yes ||
      (!project && id !== "open" && id !== "scenario") ||
      (project?.kind === "hold" && ["editList", "loadList"].includes(id));
}
function stage(msg) {
  txt("stage", msg);
}
async function start(input, interrupt = false, preserve = null) {
  const token = ++serial;
  player.pause();
  activeJob?.abort();
  const job = new AbortController();
  activeJob = job;
  fail("");
  busy(true);
  stage("Checking the file pair…");
  try {
    const cues = parse(input.text);
    const buffer = await player.decode(input.bytes);
    const duration = Math.round(buffer.duration * 1000);
    if (duration > 600000 || duration < 600)
      throw Error("Choose audio between 0.6 seconds and ten minutes.");
    if (job.signal.aborted) throw Error("Analysis cancelled.");
    const samples = downmix(
      Array.from({ length: buffer.numberOfChannels }, (_, i) =>
        buffer.getChannelData(i),
      ),
      buffer.sampleRate,
    );
    const fingerprintValue = await fingerprint(input.bytes, cues);
    const start = performance.now();
    const plan = await coordinate(
      { audio: samples, cues, duration },
      executor(job.signal, interrupt, (op, attempt) => {
        stage(
          op === "recover"
            ? "Checking the noisy track with Reed-72…"
            : op === "listen"
              ? "Listening every 20 ms…"
              : attempt
                ? "Restoring speech checkpoint…"
                : "Comparing clock and cut hypotheses…",
        );
      }),
    );
    if (job.signal.aborted || token !== serial) return;
    const elapsed = Math.round(performance.now() - start);
    player.bind(buffer);
    project = {
      ...plan,
      cues,
      duration,
      digest: fingerprintValue,
      pcm: samples,
      elapsed,
      demo: input.mode !== "custom",
    };
    originalInput = input;
    proposed = plan.kind === "hold" ? cues : apply(cues, plan, duration);
    accepted = false;
    undo = [];
    selected = 0;
    track = plan.kind === "hold" ? "A" : "B";
    looping = false;
    if (
      preserve &&
      plan.kind !== "hold" &&
      validate(preserve.edits, duration, cues).ok
    ) {
      proposed = preserve.edits;
      undo = preserve.undo;
      accepted = preserve.accepted;
      selected = preserve.selected;
      track = preserve.track;
    }
    if (input.mode === "custom") {
      if (!$("scenario").querySelector('[value="custom"]'))
        $("scenario").add(new Option("Imported pair", "custom"));
      $("scenario").querySelector('[value="custom"]').disabled = false;
    } else $("scenario").querySelector('[value="custom"]')?.remove();
    $("scenario").value = input.mode;
    txt("name", input.title);
    txt(
      "properties",
      (project.demo ? "Audio drama · Example" : "Local file") +
        " · " +
        clock(duration) +
        " · " +
        cues.length +
        " cues",
    );
    $("seek").max = duration;
    txt("length", " / " + clock(duration));
    render();
    $("cues").scrollTop = 0;
    player.seek(
      Math.min(duration - 50, Math.max(0, proposed[selected].start + 240)),
    );
    announce(labels[project.kind] + ". " + project.reason);
    if (["swapped", "hint"].includes(input.mode) && !preserve) words.start();
    return true;
  } catch (e) {
    if (token === serial) {
      fail(e.message);
      if (originalInput) $("scenario").value = originalInput.mode;
    }
  } finally {
    if (token === serial) busy(false);
  }
}
function sample(mode) {
  if (!Object.hasOwn(tracks, mode)) return;
  return start({
    bytes: demo.slice().buffer,
    text: tracks[mode],
    mode,
    title: "The Second Tape",
  });
}
$("scenario").onchange = (e) => sample(e.target.value);
listen("cancel", () => activeJob?.abort());
listen("restart", () => rerun(false));

function rerun(fault) {
  if (!originalInput) return;
  start(originalInput, fault, {
    edits: proposed,
    undo,
    accepted,
    selected,
    track,
  });
}
$("upload").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const a = $("audioFile").files[0],
      s = $("srtFile").files[0];
    if (!a || !s) throw Error("Select both files.");
    $("upload").querySelector("button").disabled = true;
    if (a.size > 45 * 1024 * 1024 || s.size > 1024 * 1024)
      throw Error("Maximum 45 MB for audio and 1 MB for captions.");
    const text = await s.text();
    parse(text);
    const bytes = await a.arrayBuffer();
    $("files").close();
    start({ bytes, text, title: a.name, mode: "custom" });
  } catch (err) {
    formError("upload", err.message);
  } finally {
    $("upload").querySelector("button").disabled = false;
  }
};
function playhead(ms) {
  if (!project) return;
  const target = Math.round(ms);
  $("timeline").style.setProperty("--x", Math.min(1, ms / project.duration));
  $("seek").value = target;
  $("seek").setAttribute("aria-valuetext", clock(target));
  txt("clock", clock(target));
  const cues = track === "A" ? project.cues : proposed;
  const current = cues.findIndex((c) => c.start <= target && target < c.end);
  if (current !== lastCue) {
    txt("line", current < 0 ? "—" : cues[current].text);
    $("line").classList.toggle("quiet", current < 0);
    txt(
      "onCue",
      current < 0
        ? "Pause"
        : number(current) + " / " + number(cues.length - 1),
    );
    lastCue = current;
  }
}
function redraw() {
  paint($("scope"), project, proposed, selected);
}
new ResizeObserver(redraw).observe($("timeline"));
function audition(value) {
  if (!project) return;
  track = value;
  pressed("trackA", value === "A");
  pressed("trackB", value === "B");
  $("captionStage").classList.toggle("a", value === "A");
  txt(
    "onAir",
    value === "A" ? "Original" : accepted ? "Accepted" : "Proposed",
  );
  lastCue = -2;
  playhead(player.now);
}
function bounds() {
  pressed("loop", looping);
  if (!looping) {
    player.bounds = null;
    return;
  }
  const c = proposed[selected],
    s = project.cues[selected];
  const end = Math.min(project.duration, Math.max(s.end, c.end) + 320);
  player.bounds = [
    Math.max(0, Math.min(end - 250, s.start - 240, c.start - 240)),
    end,
  ];
}
function showRow(i, scroll = false) {
  if (!project || !proposed[i]) return;
  selected = i;
  const rows = $("cues").querySelectorAll(".cue");
  rows.forEach((row, index) => {
    row.classList.toggle("selected", i === index);
    row
      .querySelector("button")
      .setAttribute("aria-pressed", i === index ? "true" : "false");
  });
  if (scroll) rows[i].scrollIntoView({ block: "nearest" });
  if (undo.length && $("solution").querySelector(".rule:last-child .value"))
    $("solution").querySelector(".rule:last-child .value").textContent =
      number(selected);
  bounds();
  const cue = proposed[i];
  player.seek(
    player.bounds
      ? player.bounds[0]
      : Math.min(
          cue.start + (player.source ? 0 : 110),
          project.duration - 50,
        ),
  );
  redraw();
}
function rowList() {
  const { cues, kind, split, prob } = project;
  const quality = perCue(proposed, prob);
  $("cues").innerHTML = proposed
    .map((c, i) => {
      const a = cues[i],
        warn = quality[i] < 0.46,
        highlight = i === selected;
      const flag =
        kind === "cut" && i === split
          ? '<div class="cutFlag">Cut between ' +
            number(i - 1) +
            " and " +
            number(i) +
            "</div>"
          : "";
      return (
        flag +
        '<div class="cue' +
        (highlight ? " selected" : "") +
        (warn ? " weak" : "") +
        '" data-cue="' +
        i +
        '"><span class="n">' +
        (warn ? "! " : "") +
        number(i) +
        '</span><button class="cue-text" aria-pressed="' +
        highlight +
        '" title="' +
        esc(c.text) +
        '">' +
        esc(c.text) +
        '</button><span class="tc old">' +
        clock(a.start) +
        '</span><span class="tc new">' +
        clock(c.start) +
        '</span><span class="delta">' +
        signed(c.start - a.start) +
        '</span><button class="icon edit" aria-label="Edit cue ' +
        (i + 1) +
        '"><i data-lucide="pencil-line"></i></button></div>'
      );
    })
    .join("");
  icon($("cues"));
  txt("count", proposed.length);
}
function render() {
  const t = project,
    kind = t.kind;
  const manual = undo.length > 0;
  const after = measure(proposed, t.prob);
  const rule = (a, b) =>
    '<div class="rule"><span>' +
    a +
    '</span><span class="value">' +
    b +
    "</span></div>";
  const delta = (i) => signed(proposed[i].start - t.cues[i].start);
  let solution = rule("All cues", delta(0));
  if (kind === "cut")
    solution =
      rule("Cues 01 – " + number(t.split - 1), signed(t.first)) +
      rule(
        "Cues " + number(t.split) + " – " + number(t.cues.length - 1),
        signed(t.second),
      );
  if (kind === "drift")
    solution =
      rule("Clock rate", t.rate.toFixed(4) + "×") +
      rule("Start shift", signed(t.first));
  if (manual)
    solution =
      rule("Manual edits", undo.length) +
      rule("Selected cue", number(selected));
  if (kind === "hold") solution = "";
  $("solution").innerHTML = solution;
  txt(
    "finding",
    accepted ? "Timing accepted" : manual ? "Edited by hand" : labels[kind],
  );
  txt(
    "reason",
    accepted
      ? "Export a new subtitle file or save just the edit times."
      : kind === "cut" && !manual
        ? "The offset changes after cue " +
          number(t.split - 1) +
          ". Listen across the break before accepting."
        : t.reason,
  );
  txt("was", pct(t.before));
  txt("is", pct(after));
  $("fill-old").style.width = pct(t.before);
  $("fill-new").style.width = pct(after);
  const weak = perCue(proposed, t.prob).flatMap((v, i) =>
    v < 0.46 ? [number(i)] : [],
  );
  const warning =
    weak.length && kind !== "hold"
      ? "Low speech coverage. Listen to " +
        weak.slice(0, 6).join(", ") +
        (weak.length > 6 ? " and more." : ".")
      : kind === "hold"
        ? "The original is available for playback."
        : t.noiseFit
          ? "A second model checked a cleaned copy. Both percentages here use the original audio."
          : "";
  $("warning").hidden = !warning;
  txt("warning", warning);
  $("apply").disabled = kind === "hold";
  $("review").disabled = kind === "hold";
  $("apply").hidden = accepted;
  $("export").hidden = !accepted;
  $("undo").disabled = !manual && !accepted;
  $("reset").disabled = !manual && !accepted;
  $("editList").disabled = kind === "hold";
  $("trackB").disabled = kind === "hold";
  $("trackB").querySelector("span").textContent = accepted
    ? "Accepted"
    : "Proposed";
  txt(
    "interrupt",
    t.retries ? "Recovered · inspect log" : "Test worker interruption",
  );
  $("interrupt").insertAdjacentHTML(
    "afterbegin",
    '<i data-lucide="' + (t.retries ? "check" : "unplug") + '"></i>',
  );
  icon($("interrupt"));
  const step = (name, note, halt = false) =>
    '<div class="step ' +
    (halt ? "hold" : "") +
    '">' +
    name +
    '<span class="step-note">' +
    note +
    "</span></div>";
  $("tasks").innerHTML =
    step(
      "Listener",
      t.prob.length.toLocaleString("en-US") + " frames · Reed-48",
    ) +
    step(
      "Aligner",
      t.trials.length + " fits" + (t.retries ? " · checkpoint reused" : ""),
    ) +
    (t.filtered ? step("Restorer", "Spectral filter · Reed-72") : "") +
    step(
      "Reviewer",
      kind === "hold"
        ? "Automatic edit blocked"
        : t.cues.length + " texts preserved · " + t.elapsed + " ms",
      kind === "hold",
    );
  rowList();
  words.bind(project, proposed, accepted);
  if (kind === "hold")
    for (const b of $("cues").querySelectorAll(".edit")) b.disabled = true;
  bounds();
  audition(track);
  redraw();
}
function editor(i) {
  if (project.kind === "hold") return;
  player.pause();
  showRow(i);
  txt("editTitle", "Edit cue " + number(i));
  txt("editing", proposed[i].text);
  $("from").value = stamp(proposed[i].start);
  $("until").value = stamp(proposed[i].end);
  formError("change", "");
  dialog("editor");
}
$("cues").onclick = (e) => {
  const row = e.target.closest("[data-cue]");
  if (!row) return;
  const i = +row.dataset.cue;
  if (e.target.closest(".edit")) editor(i);
  else showRow(i);
};
listen("review", () => editor(selected));
$("change").onsubmit = (e) => {
  e.preventDefault();
  try {
    const patched = changeTime(
      proposed,
      selected,
      readTime($("from").value),
      readTime($("until").value),
      project.duration,
    );
    undo.push(proposed);
    proposed = patched;
    accepted = false;
    track = "B";
    $("editor").close();
    render();
    showRow(selected, true);
  } catch (err) {
    formError("change", err.message);
  }
};
listen("undo", () => {
  if (accepted) accepted = false;
  else if (undo.length) proposed = undo.pop();
  render();
});
listen("reset", () => {
  accepted = false;
  undo = [];
  proposed = project.corrected;
  render();
});
listen("apply", () => {
  if (project.kind === "hold") return;
  const c = validate(proposed, project.duration, project.cues);
  if (!c.ok) return fail(c.issues[0]);
  player.pause();
  accepted = true;
  track = "B";
  render();
  announce("Timing accepted. Export is ready.");
  $("export").focus();
});
listen("trackA", () => audition("A"));
listen("trackB", () => audition("B"));
listen("back", () => showRow(Math.max(0, selected - 1), true));
listen("forward", () =>
  showRow(Math.min(proposed.length - 1, selected + 1), true),
);
listen("play", () =>
  player
    .play()
    .catch(() => fail("Playback could not start. Click Play again.")),
);
listen("loop", () => {
  looping = !looping;
  bounds();
  player.seek(looping ? player.bounds[0] : player.now);
});
$("volume").oninput = (e) => player.setVolume(+e.target.value / 100);
$("seek").oninput = (e) => {
  looping = false;
  bounds();
  player.seek(+e.target.value);
};
$("seek").onkeydown = (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    looping = false;
    bounds();
    player.seek(
      player.now +
        (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1000 : 100),
    );
  }
};
window.addEventListener("keydown", (e) => {
  if (
    !project ||
    document.querySelector("dialog[open]") ||
    $("desk").inert ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.repeat ||
    e.target.matches("input,select,textarea")
  )
    return;
  if (e.code === "Space" && !e.target.closest("button,a")) {
    e.preventDefault();
    $("play").click();
  }
  if (e.key.toLowerCase() === "a") $("trackA").click();
  if (e.key.toLowerCase() === "b") $("trackB").click();
});
function output(value, filename, type = "application/json") {
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(new Blob([value], { type }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function save(kind) {
  if (!accepted || project.kind === "hold") return;
  const checked = validate(proposed, project.duration, project.cues);
  if (!checked.ok) {
    $("download").close();
    fail(checked.issues[0]);
    return;
  }
  const raw = serialize(proposed, kind);
  if (JSON.stringify(parse(raw)) !== JSON.stringify(proposed))
    throw Error("Export round trip failed.");
  output(
    raw,
    "slipcut." + kind,
    kind === "vtt"
      ? "text/vtt;charset=utf-8"
      : "application/x-subrip;charset=utf-8",
  );
}
listen("export", () => {
  txt(
    "finalCheck",
    proposed.length +
      " captions · " +
      clock(project.duration) +
      " audio. This export keeps the original text. " +
      (words.summary()?.flag || words.summary()?.pins
        ? "Open word review to listen and save your text changes separately."
        : "Check the wording before publishing."),
  );
  dialog("download");
});
listen("saveSrt", () => save("srt"));
listen("saveVtt", () => save("vtt"));
function backup(show = true) {
  if (!project || project.kind === "hold") return;
  output(
    JSON.stringify(history(proposed, project.digest), null, 2),
    "slipcut-edits.json",
  );
  if (show) announce("Text-free edit list downloaded.");
}
listen("saveDecision", () => backup());
listen("editList", () => backup());
listen("loadList", () => $("checkpoint").click());
$("checkpoint").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    if (file.size > 100000)
      throw Error("Select an edit list smaller than 100 kB.");
    if (project.kind === "hold") throw Error("This clip is on hold.");
    const restored = restore(
      JSON.parse(await file.text()),
      project.cues,
      project.digest,
      project.duration,
    );
    fail("");
    undo.push(proposed);
    proposed = restored;
    accepted = false;
    track = "B";
    render();
    announce("Restored. Check the timing before accepting.");
  } catch (e) {
    fail(e.message);
  }
};
function audit() {
  txt(
    "traceHeader",
    project.elapsed +
      " ms in workers · " +
      project.retries +
      (project.retries === 1 ? " retry" : " retries") +
      ". The listener checkpoints speech scores in memory. No recording leaves this tab.",
  );
  $("trace").innerHTML = project.log
    .map(
      (l) =>
        '<li class="' +
        l.flag +
        '"><strong>' +
        esc(l.agent) +
        " · " +
        esc(l.tool) +
        "</strong><p>" +
        esc(l.detail) +
        "</p></li>",
    )
    .join("");
  const data = words.summary();
  if (data) {
    $("trace").insertAdjacentHTML(
      "beforeend",
      '<li class="' +
        (data.flag || data.pins ? "hold" : "") +
        '"><strong>Letter check · English</strong><p>' +
        data.checked +
        " assessed · " +
        data.skip +
        " skipped · " +
        data.flag +
        " flagged · " +
        data.pairs +
        " suggested pairs · " +
        data.pins +
        " word hints. " +
        data.mode.toUpperCase() +
        " · " +
        data.ms +
        " ms. Timing unchanged.</p></li>",
    );
  }
  dialog("audit");
}
listen("trail", audit);
$("interrupt").onclick = () => (project.retries ? audit() : rerun(true));
listen("traceSave", () => {
  const {
    kind,
    before,
    after,
    elapsed,
    retries,
    log,
    trials,
    noiseFit,
    filtered,
  } = project;
  output(
    JSON.stringify(
      {
        kind,
        before,
        after,
        elapsed,
        retries,
        log,
        trials,
        wordCheck: words.summary(),
        noiseFit,
        filtered,
      },
      null,
      2,
    ),
    "slipcut-analysis.json",
  );
});
document.fonts.ready.then(redraw);
sample(
  location.hash === "#swap"
    ? "swapped"
    : location.hash === "#word"
      ? "hint"
      : "cut",
).then((ok) => {
  if (ok && location.hash === "#queue") batch.open(true);
  if (ok && ["#evidence", "#exception"].includes(location.hash)) proofs(true);
});
