import { analyze } from "./word-client.mjs";
import {
  audition,
  listeningSpan,
  exportCopy,
  groups,
  report,
  same,
} from "./review-copy.mjs";
import { halfSpeed } from "./phrase.mjs";
import { clock } from "./timeline.mjs";

const why = {
  duration: "Duration outside 0.62–18 seconds.",
  quiet: "Very little sound in this window.",
  weak: "Too few distinct letter peaks.",
  format: "Requires short, plain text without numbers or stage marks.",
  length:
    "Use at least two words with eight letters and up to 270 characters.",
  language: "The model uses the English alphabet.",
  window: "No usable playback window.",
  crowded: "Too much text for a reliable alignment.",
};

// The waveform is derived directly from the same time range the user hears.
function envelope(pcm, cue) {
  const begin = 16 * cue.start;
  const end = Math.min(pcm.length, cue.end * 16);
  let bars = [];
  for (let i = 0; i < 72; i++) {
    const a = Math.round(begin + ((end - begin) * i) / 72);
    const b = Math.round(begin + ((end - begin) * (i + 1)) / 72);
    let peak = 0;
    for (let j = a; j < b; j += 3) peak = Math.max(peak, Math.abs(pcm[j]));
    bars.push(peak);
  }
  const max = Math.max(...bars, 0.002);
  return bars
    .map((v, i) => {
      const h = Math.round(1 + 13 * Math.sqrt(v / max));
      return `M${3 * i + 1},${16 - h}v${2 * h}`;
    })
    .join("");
}
const $ = (id) => document.getElementById(id);
const text = (id, v) => ($(id).textContent = v);
const on = (id, fn) => $(id).addEventListener("click", fn);
const fmt = (i) => String(i + 1).padStart(2, "0");

export function wordStudio({ player, icon, output, locate }) {
  let source,
    cues,
    accepted,
    task,
    ticket,
    attempt = 0,
    order = [],
    page = 0,
    error = "";
  const choices = new Set(),
    edits = new Map();
  const changeCount = () => choices.size + edits.size;
  let audio,
    epoch = 0;
  const modal = $("words");
  const changed = () => !ticket || !same(ticket, cues);
  const active = () => task != null;
  function stop() {
    epoch++;
    if (audio) {
      audio.onended = null;
      try {
        audio.stop();
      } catch {
        /* No source if context.resume failed. */
      }
      audio.disconnect();
      audio = null;
    }
    for (const button of $("wordCards").querySelectorAll(
      "button[aria-pressed]",
    )) {
      button.setAttribute("aria-pressed", "false");
      button.style.setProperty("--wp", "0%");
    }
  }
  async function play(i, b, range, rate = 1) {
    const was = b.getAttribute("aria-pressed") === "true";
    stop();
    if (was || !modal.open) return;
    const token = epoch;
    text("wordFault", "");
    try {
      await player.context.resume();
      if (token !== epoch || !modal.open || !ticket) return;
      const cue = range || ticket.source[i];
      const t0 = cue.start * 0.001;
      const span = Math.min(
        (cue.end - cue.start) * 0.001,
        player.buffer.duration - t0,
      );
      const origin = player.context.currentTime;
      const clip = player.context.createBufferSource();
      audio = clip;
      if (rate === 0.5) {
        const sample = halfSpeed(
          source.pcm.subarray(cue.start * 16, cue.end * 16),
        );
        const slow = player.context.createBuffer(1, sample.length, 16000);
        slow.copyToChannel(sample, 0);
        clip.buffer = slow;
      } else clip.buffer = player.buffer;
      clip.connect(player.gain);
      b.setAttribute("aria-pressed", "true");
      clip.onended = () => {
        if (token !== epoch) return;
        audio = null;
        clip.disconnect();
        b.setAttribute("aria-pressed", "false");
        b.style.setProperty("--wp", "0%");
      };
      if (rate === 0.5) clip.start(0);
      else clip.start(0, t0, span);
      const draw = () => {
        if (token !== epoch || audio !== clip) return;
        b.style.setProperty(
          "--wp",
          Math.min(
            100,
            (rate * 100 * (player.context.currentTime - origin)) / span,
          ) + "%",
        );
        requestAnimationFrame(draw);
      };
      draw();
    } catch {
      stop();
      text(
        "wordFault",
        "Audio could not start. Return to the player and try again.",
      );
    }
  }
  function annotate(el, i, item, cue) {
    const { a, b, start, end } = listeningSpan(ticket.source, i, item.pin);
    const svg = el.querySelector(".wordAudio button svg:last-child");
    const strip = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect",
    );
    const scale = 216 / (cue.end - cue.start);
    strip.setAttribute("x", String((start - cue.start) * scale));
    strip.setAttribute("y", "0");
    strip.setAttribute("width", String((end - start) * scale));
    strip.setAttribute("height", "32");
    strip.setAttribute("fill", "#ffc785");
    strip.setAttribute("opacity", "0.22");
    strip.setAttribute("rx", "2");
    svg.prepend(strip);
    const touched = edits.has(i);
    const original = ticket.source[i].text;
    const p = el.querySelector("p");
    const mark = document.createElement("mark");
    mark.textContent = touched ? edits.get(i) : original.slice(a, b);
    p.replaceChildren(
      document.createTextNode(original.slice(0, a)),
      mark,
      document.createTextNode(original.slice(b)),
    );
    const div = document.createElement("div");
    div.className = "pinControl";
    div.innerHTML =
      '<button type="button" class="loopPin" aria-pressed="false"><i data-lucide="play"></i><i data-lucide="pause"></i>Hear ½×</button><span></span>';
    const button = div.firstChild;
    button.setAttribute(
      "aria-label",
      "Hear ½× · highlighted phrase at half speed, cue " + fmt(i),
    );
    button.onclick = () => play(i, button, { start, end }, 0.5);
    div.lastChild.textContent = clock(start) + " – " + clock(end);
    el.append(div);
    if (source.kind === "hold") return;
    const form = document.createElement("form");
    form.className = "typePin";
    if (touched) {
      const note = document.createElement("span");
      note.textContent = "Original · " + original.slice(a, b);
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "soft";
      undo.textContent = "Undo word";
      undo.onclick = () => {
        edits.delete(i);
        draw();
        $("wordCards").querySelector(".typePin input")?.focus();
      };
      form.append(note, undo);
    } else {
      form.innerHTML =
        '<label>Replace word<input aria-label="Type one replacement word" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="60" required placeholder="Type what you hear"></label><button class="soft" type="submit">Use word</button>';
      form.onsubmit = (e) => {
        e.preventDefault();
        if (changed()) return;
        const field = form.querySelector("input");
        const word = field.value.trim();
        try {
          audition(ticket, [], new Map([[i, word]]));
        } catch {
          text(
            "wordFault",
            "Type one different English word. Apostrophes are allowed.",
          );
          field.focus();
          return;
        }
        edits.set(i, word);
        draw();
        $("wordCards").querySelector(".typePin button")?.focus();
      };
    }
    el.append(form);
  }
  function mark() {
    const metrics = ticket && report(ticket);
    const n = metrics ? metrics.flag + metrics.pins : 0;
    const state = active()
      ? "running"
      : n
        ? "alert"
        : metrics
          ? "done"
          : "fresh";
    $("checkWords").dataset.phase = state;
    const title = active()
      ? "Checking…"
      : n
        ? `${n} to review`
        : metrics
          ? "Word review"
          : "Check words";
    text("wordAction", title);

    const list = $("cues").querySelectorAll(".cue");
    list.forEach((el, i) => {
      const flag =
        ticket?.rows[i]?.state === "flag" || !!ticket?.rows[i]?.pin;
      el.classList.toggle("wordFlag", flag);
      const tag = el.querySelector(".n");
      if (flag) {
        tag.title = "Check words · listen to this cue";
        tag.setAttribute("aria-label", "Cue " + fmt(i) + ", check words");
      } else {
        tag.removeAttribute("title");
        tag.removeAttribute("aria-label");
      }
    });
  }
  function bind(project, lines, ok) {
    const replace = source !== project || cues !== lines;
    if (replace) {
      clear();
      source = project;
      cues = lines;
    }
    accepted = ok;
    mark();
  }
  function clear() {
    if (modal.open) modal.close();
    task?.abort();
    task = null;
    stop();
    ticket = null;
    order = [];
    choices.clear();
    edits.clear();
    page = 0;
    error = "";
    attempt = 0;
    $("wordCards").replaceChildren();
    text("wordFault", "");
  }
  function progress({ attempt, processed, total }) {
    const prefix = attempt ? "Retry · " : "";
    text(
      "wordBrief",
      prefix +
        "Listening to the English track · " +
        processed +
        " of " +
        total +
        " cues",
    );
    $("wordMeter").value = (100 * processed) / total;
  }
  async function start() {
    if (active() || !source) return;
    error = "";
    const control = new AbortController();
    task = control;
    mark();
    draw();
    try {
      const result = await analyze(
        cues,
        source.pcm,
        control.signal,
        progress,
      );
      if (control !== task) return;
      ticket = result.record;
      attempt = result.attempt;
      order = groups(ticket);
      page = 0;
      choices.clear();
      edits.clear();
    } catch (e) {
      if (control !== task) return;
      error = e.message;
    } finally {
      if (control === task) {
        task = null;
        mark();
        draw();
      }
    }
  }
  function enabled() {
    return (
      !changed() && accepted && source.kind !== "hold" && changeCount() > 0
    );
  }
  function draw() {
    if (!modal.open) return;
    stop();
    text("wordFault", error);
    $("wordRetry").hidden = !error;
    $("wordLoad").hidden = !active();
    $("wordPanel").hidden = !ticket;
    if (active()) return;
    if (!ticket) {
      text("wordBrief", "Your timing review is unchanged.");
      return;
    }
    const m = report(ticket);
    const group = order[page];
    const view = audition(ticket, [...choices], edits);
    const pinned = ticket.rows[group[0]].pin;
    const dual = group.length === 2;
    const moved = choices.has(group[0]);
    const label = ticket.rows[group[0]].state;
    const main =
      source.kind === "hold"
        ? "A · Original"
        : "B · " + (accepted ? "Accepted" : "Proposed");
    text(
      "wordBrief",
      main +
        " timing · " +
        m.checked +
        " checked · " +
        m.flag +
        " flagged · " +
        m.pins +
        (m.pins === 1 ? " word hint · " : " word hints · ") +
        m.skip +
        " skipped",
    );
    text("wordIndex", `${page + 1} / ${order.length}`);
    text(
      "wordBadge",
      dual
        ? moved
          ? "Swapped preview"
          : "Possible swap"
        : pinned
          ? edits.has(group[0])
            ? "Your word preview"
            : "Check one word"
          : label === "flag"
            ? "Listen again"
            : label === "skip"
              ? "Not assessed"
              : "No warning",
    );
    $("wordBadge").dataset.tone =
      moved || edits.has(group[0]) ? "preview" : pinned ? "pin" : label;
    $("wordPrev").disabled = page === 0;
    $("wordNext").disabled = page >= order.length - 1;
    $("wordCards").replaceChildren();
    for (const i of group) {
      const item = ticket.rows[i],
        cue = view[i];
      const el = document.createElement("div");
      el.className = "wordCard";
      const peaks =
        item.state === "skip"
          ? "Skipped"
          : item.hits + " / " + item.letters + " direct hits";
      el.innerHTML = `<div class="wordAudio"><div class="wordTime">${fmt(i)} <span>${clock(cue.start)}</span></div>
    <button type="button" aria-pressed="false" aria-label="Play cue ${fmt(i)}"><i data-lucide="play"></i><i data-lucide="pause"></i>
    <svg viewBox="0 0 216 32" aria-hidden="true"><path d="${envelope(source.pcm, cue)}"/></svg></button></div>
    <div class="wordPrint"><span>${moved ? "From cue " + fmt(item.partner) + " · preview" : "Caption " + fmt(i) + " · " + peaks}</span><p></p></div>`;
      el.querySelector("p").textContent = cue.text;
      const b = el.querySelector("button");
      b.onclick = () => play(i, b);
      if (item.pin) annotate(el, i, item, cue);
      $("wordCards").append(el);
    }
    icon($("wordCards"));
    $("wordSwap").hidden = !dual;
    $("wordSwap").setAttribute("aria-pressed", String(moved));
    $("wordSwap").querySelector("span").textContent = moved
      ? "Undo swap"
      : "Try swap";
    const suggestion = dual
      ? moved
        ? "Listen again. The audio stays in place. Only the copy will change."
        : "Each caption fits the other recording better. Play both, then try exchanging the text."
      : pinned
        ? edits.has(group[0])
          ? "Your edit is in the preview. The highlight shows where to listen in the original recording."
          : "Listen to the whole line or slow down this phrase. The highlight is a listening hint. Check the sound before making a change."
        : label === "flag"
          ? "The words and the sound disagree. Check the language, text and timing."
          : label === "skip"
            ? why[ticket.rows[group[0]].reason]
            : "No large mismatch detected. Check names, numbers and small edits by ear.";
    text("wordHint", suggestion);
    text("wordLocate", "Go to cue " + fmt(group[0]));
    $("wordApply").hidden = !changeCount() || source.kind === "hold";
    $("wordTiming").hidden = accepted;
    $("wordCopy").hidden = !enabled();
    let note = "";
    if (source.kind === "hold")
      note = "Preview only. This track is on timing hold.";
    else if (changeCount())
      note =
        changeCount() +
        " change" +
        (changeCount() > 1 ? "s" : "") +
        " selected. " +
        (accepted
          ? "The standard export keeps the original text."
          : "Accept timing first, then return here to save a new SRT.");
    else if (m.pairs || m.pins)
      note =
        "Save changes to a separate copy. Editing times clears these choices.";
    text("wordNote", note);
    text(
      "wordTech",
      "Letter model · " +
        (m.mode === "js" ? "JavaScript" : "WebAssembly SIMD") +
        " · " +
        m.ms +
        " ms · " +
        attempt +
        " retries. Audio and text stay on this device.",
    );
  }
  function open() {
    if (!source) return;
    player.pause();
    if (!modal.open) modal.showModal();
    if (!ticket && !active()) start();
    else draw();
  }
  on("checkWords", open);
  on("wordRetry", start);
  on("wordPrev", () => {
    if (page > 0) {
      page--;
      draw();
    }
  });
  on("wordNext", () => {
    if (page + 1 < order.length) {
      page++;
      draw();
    }
  });
  on("wordCancel", () => task?.abort());
  on("wordSwap", () => {
    if (changed() || order[page].length !== 2) return;
    const i = order[page][0];
    if (choices.has(i)) choices.delete(i);
    else choices.add(i);
    draw();
  });
  on("wordLocate", () => {
    const i = order[page][0];
    modal.close();
    locate(i);
  });
  on("wordTiming", () => {
    modal.close();
    $("apply").focus();
  });
  on("wordCopy", () => {
    try {
      if (!enabled()) return;
      const blob = exportCopy(
        ticket,
        cues,
        [...choices],
        accepted,
        source.duration,
        edits,
      );
      output(
        blob,
        "slipcut-reviewed.srt",
        "application/x-subrip;charset=utf-8",
      );
      text(
        "wordNote",
        "Saved a separate SRT with " +
          changeCount() +
          " selected change" +
          (changeCount() > 1 ? "s." : "."),
      );
    } catch {
      text(
        "wordFault",
        "Cannot verify this copy. Recheck the timing and try again.",
      );
    }
  });
  modal.addEventListener("close", stop);
  function summary() {
    return !ticket ? null : { ...report(ticket), retries: attempt };
  }
  return { bind, clear, start, open, summary };
}
