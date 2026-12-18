import { schedule, summarize, values } from "./protocol.mjs";
import { surface } from "./samples.mjs";
import { Reader } from "./reader.mjs";
import { thumb } from "./stage.mjs";
import { download, release } from "./files.mjs";
import { $, icon, fmt, all, esc, tell } from "./ui.mjs";
function plate(item, b) {
  const canvas = surface(1060, 832);
  const g = canvas.getContext("2d");
  g.scale(2, 2);
  g.fillStyle = "#fffefa";
  g.fillRect(0, 0, 530, 416);
  if (b) {
    g.translate(265 + item.camera, 208 - item.camera * 0.6);
    g.rotate(item.seed % 2 ? 0.004 : -0.005);
    g.translate(-265, -208);
  }
  g.fillStyle = "#fffef7";
  g.fillRect(0, 0, 530, 416);
  const rows = values(item.seed);
  g.fillStyle = "#264871";
  g.font = "600 23px DM";
  g.fillText("Practice sheet   /   " + (1000 + (item.seed % 9000)), 22, 37);
  g.fillStyle = "#496789";
  g.fillRect(23, 51, 483, 2);
  for (let i = 0; i < 16; i++) {
    const [a, c, d] = rows[i];
    const x = 24 + (i % 2) * 248,
      y = 88 + Math.floor(i / 2) * 43;
    g.fillStyle = i % 4 < 2 ? "#eff3f3" : "#fffef7";
    g.fillRect(x - 2, y - 28, 237, 39);
    g.fillStyle = "#52657a";
    g.font = "15px Plex";
    g.fillText(fmt(i + 1), x + 5, y - 3);
    g.fillStyle = "#132d52";
    g.font = "500 24px DM";
    const plus =
      !!(c % 2) !== (i === item.target && item.changed && b !== item.reverse);
    if (item.kind === "sign") {
      g.fillText(a + " x", x + 48, y);
      g.fillRect(x + 113, y - 10, 17, 2.5);
      if (plus) g.fillRect(x + 120, y - 17, 2.5, 17);
      g.fillText(c + " y", x + 152, y);
    } else if (item.kind === "dot") {
      g.fillText("v  =  " + a, x + 42, y);
      g.fillText(c + "" + d + " m", x + 153, y);
      if (plus) {
        g.beginPath();
        g.arc(x + 145, y - 2, 2.8, 0, 2 * Math.PI);
        g.fill();
      }
    } else {
      g.fillText(a + " x", x + 43, y);
      g.fillText("+ " + c + " y", x + 133, y);
      if (plus) {
        g.font = "650 16px DM";
        g.fillText("2", x + 100, y - 12);
      }
    }
  }
  return { canvas, width: 1060, height: 832 };
}
function pairPreview() {
  const item = { ...schedule(117)[0], changed: true, kind: "sign", target: 10 };
  const g = $("#trial-preview");
  for (const b of [false, true]) {
    const p = plate(item, b);
    g.append(thumb(p, 510));
    release([p]);
  }
}
const when = () => new Date().toISOString();
export class Trial {
  constructor() {
    this.root = $("#trial");
    this.serial = 0;
    this.started = 0;
    this.reset();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.started) this.away = true;
    });
  }
  leave() {
    if (this.started) this.away = true;
  }
  clear() {
    this.serial++;
    this.reader?.stop();
    this.reader = null;
    release(this.pages || []);
    this.pages = [];
    this.started = 0;
  }
  reset() {
    this.clear();
    this.entries = [];
    this.root.innerHTML = `<div class="pagehead"><div><span class="eyebrow">Field test &nbsp; / &nbsp; One browser</span><h1>Does a hint save time?</h1><p>Check six pairs on your own and six with Delta. Accuracy comes first.</p></div></div>
  <article class="box introduction"><div class="practice"><div id="trial-preview"></div><span class="mono">Practice only · One sign changed</span></div>
  <div class="test-start"><h2>Try twelve new pairs</h2>
  <ol><li>Decide whether any symbol changed. Ignore shifts in the photo.</li><li>Both blocks include signs, decimals and powers. A coin flip decides which block gets the lens first.</li><li>Timing begins when each pair is ready. The result separates missed edits, false alarms and time.</li></ol>
  <button id="time-start" class="primary">${icon("Timer")} Prepare the trial</button><p class="small" id="time-state" role="status">No names, accounts or personal files.</p></div></article>
  <p class="fine">Use a large screen if possible. The app makes the worksheets on this device. The lens runs the same local model as the desk. A small personal trial is useful for finding mistakes. It cannot establish a general time saving.</p>`;
    pairPreview();
    $("#time-start").onclick = () => this.prepare();
  }
  async prepare() {
    const token = ++this.serial;
    $("#time-start").disabled = true;
    const status = $("#time-state");
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.items = schedule(this.seed);
    this.pages = this.items.flatMap((t) => [plate(t, false), plate(t, true)]);
    this.reader = new Reader();
    try {
      status.textContent = "Rendering the twelve pairs…";
      const seen = new Map();
      let n = 0;
      for (const [i, t] of this.items.entries()) {
        if (!t.assisted) continue;
        if (token !== this.serial) return;
        status.textContent = "Checking pair " + ++n + " of 6 on this device…";
        const pair = this.pages.slice(i * 2, i * 2 + 2);
        await this.reader.index(pair);
        seen.set(i, await this.reader.compare(pair, [0, 1]));
      }
      if (token !== this.serial) return;
      this.reader.stop();
      this.hints = seen;
      this.i = 0;
      this.ready();
    } catch (e) {
      if (token !== this.serial) return;
      this.clear();
      status.textContent =
        "The browser could not prepare the trial. Close other tabs and try again.";
      $("#time-start").disabled = false;
    }
  }
  ready() {
    this.started = 0;
    const t = this.items[this.i];
    this.root.innerHTML = `<article class="box ready"><span class="eyebrow">Block ${t.block + 1} of 2</span><h1>${t.assisted ? "With Delta" : "On your own"}</h1><p>${t.assisted ? "The lens will show you its first candidate, if it finds one. The hint can be wrong." : "Check each sheet without hints. Nothing moves until you choose."} For each pair, press <kbd>S</kbd> for the same notes or <kbd>D</kbd> for an edit.</p><div class="row"><button class="primary" id="begin">${icon("Play")}Begin six pairs</button><button class="quiet" id="quit">End trial</button></div></article>`;
    $("#begin").onclick = () => this.present();
    $("#quit").onclick = () => this.reset();
    $("#begin").focus({ preventScroll: true });
  }
  present() {
    const index = this.i,
      t = this.items[index],
      hint = this.hints.get(index);
    this.away = false;
    this.started = 0;
    const spot = hint?.hot[0];
    this.root.innerHTML = `<div class="trial-top"><b>${t.assisted ? "With Delta" : "On your own"} &nbsp;·&nbsp; ${(index % 6) + 1} / 6</b><span class="mono">Block ${t.block + 1} of 2</span><button class="quiet" id="quit">End trial</button></div>
   <section class="tray box"><div id="trial-pages"></div>
   <h2>${hint ? { repeat: "Delta sees a likely repeat. Double-check.", change: "Delta sees a possible edit. Check the marks.", review: "Delta is unsure. Check the originals." }[hint.advice] : "Did any symbol change?"}</h2>
   <div class="row t-buttons"><button id="same">Same notes <kbd>S</kbd></button><button id="diff">An edit <kbd>D</kbd></button></div>
   <p class="small">Ignore movement and lighting. Changes in the math count.</p></section>`;
    for (const side of [0, 1]) {
      const el = document.createElement("div"),
        c = this.pages[index * 2 + side].canvas;
      el.className = "test-image";
      c.setAttribute("aria-label", "Sample image " + "AB"[side]);
      el.append(c);
      if (spot) {
        const marker = document.createElement("span");
        marker.className = "locator";
        const { x, y } = spot,
          m = hint.map,
          u = ((x + 0.5) * 2) / 576 - 1,
          v = ((y + 0.5) * 2) / 768 - 1;
        marker.style.left =
          ((x + side * (m[0] + m[2] * u + m[3] * v)) / 576) * 100 + "%";
        marker.style.top =
          ((y + side * (m[1] + m[4] * u + m[5] * v)) / 768) * 100 + "%";
        el.append(marker);
      }
      $("#trial-pages").append(el);
    }
    $("#quit").onclick = () => this.reset();
    $("#same").onclick = () => this.answer(false);
    $("#diff").onclick = () => this.answer(true);
    window.scrollTo(0, 0);
    const serial = this.serial;
    requestAnimationFrame(() => {
      if (serial === this.serial && this.i === index)
        this.started = performance.now();
    });
  }
  answer(changed) {
    if (
      !this.started ||
      this.root.hidden ||
      performance.now() - this.started < 120
    )
      return;
    const t = this.items[this.i];
    this.entries.push({
      sample: this.i + 1,
      assisted: t.assisted,
      block: t.block + 1,
      kind: t.kind,
      changed: t.changed,
      choiceChanged: changed,
      correct: t.changed === changed,
      away: this.away,
      ms: Math.round(performance.now() - this.started),
      advice: this.hints.get(this.i)?.advice || null,
    });
    this.started = 0;
    this.i++;
    if (this.i === this.items.length) this.finish();
    else if (this.i === 6) this.ready();
    else this.present();
  }
  finish() {
    const stats = summarize(this.entries),
      [a, b] = stats;
    const missed = this.entries.filter((r) => !r.correct);
    const away = this.entries.some((r) => r.away);
    const msg = away
      ? "You left the window during this run. Repeat before interpreting the timings."
      : b.missed > a.missed
        ? "The assisted block missed more edits. Check those before comparing time."
        : b.medianSeconds < a.medianSeconds && b.correct >= a.correct
          ? "This run was quicker with a hint. Repeat in a different order before drawing conclusions."
          : "There was no clear time advantage at equal or better accuracy in this run.";
    const data = {
      protocol:
        "TinyDelta v1. Matched changes, randomized block order, 12 generated sheets.",
      completed: when(),
      seed: this.seed,
      entries: this.entries,
      stats,
    };
    this.root.innerHTML = `<div class="pagehead"><div><span class="eyebrow">This session only</span><h1>Your twelve decisions</h1><p>${msg}</p></div></div>
    <article class="box trial-results"><div class="outcomes">${stats.map((s) => '<section><span class="eyebrow">' + (s.assisted ? "With Delta" : "On your own") + "</span><h2>" + s.correct + " / 6 correct</h2><p>" + s.missed + " missed edits · " + s.falseAlarm + " false alarms</p><p>Median " + s.medianSeconds.toFixed(2) + " s · Total " + s.totalSeconds.toFixed(2) + " s</p></section>").join("")}</div>
    <div class="row wrapit"><button class="primary" id="record-time">${icon("Download")}Save anonymous results</button><button id="restart">New trial</button></div></article>
    <h2 class="review-title">${missed.length ? "Look at the misses" : "All twelve matched"}</h2><div class="mistakes"></div><p class="fine">Each block uses different synthetic pages with the same types of changes. The timer includes moments away from this tab and excludes model preparation. A single round is not a population study. JSON stays local unless you share it.</p>`;
    for (const record of missed) {
      const item = this.items[record.sample - 1];
      const p = document.createElement("article");
      p.className = "box";
      p.innerHTML =
        "<h3>Pair " +
        record.sample +
        " · " +
        (record.changed
          ? "Changed in exercise " + fmt(item.target + 1)
          : "No symbol change") +
        '</h3><p class="small">' +
        (record.assisted ? "With Delta" : "On your own") +
        '</p><div class="mispair"></div>';
      for (const page of this.pages.slice(
        2 * (record.sample - 1),
        2 * record.sample,
      ))
        $(".mispair", p).append(thumb(page, 510));
      $(".mistakes").append(p);
    }
    this.clear();
    $("#record-time").onclick = () =>
      download(
        "TinyDelta-trial.json",
        JSON.stringify(data, null, 2),
        "application/json",
      );
    $("#restart").onclick = () => this.reset();
  }
}
