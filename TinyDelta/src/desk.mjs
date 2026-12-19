import { comparePDF } from "./proof-view.mjs";
import { examplePDF } from "./proof-sheet.mjs";
import { Stage, thumb } from "./stage.mjs";
import { Reader } from "./reader.mjs";
import { samples } from "./samples.mjs";
import { pairing, packet, rewire, changeChoice, undo } from "./packet.mjs";
import {
  loadFiles,
  release,
  download,
  exportPDF,
  exportPlan,
} from "./files.mjs";
import { route, replies, labels, identity } from "./route.mjs";
import { reason } from "./judge.mjs";
import { $, all, icon, fmt, bot, esc, tell, modal, close } from "./ui.mjs";
const kinds = {
  change: "Possible edit",
  repeat: "Likely repeat",
  review: "Check manually",
  single: "Single page",
  pending: "Comparing",
};
const certainty = {
  change: "Keep both for now",
  repeat: "Check for a repeat",
  review: "Take a closer look",
  single: "This page stays",
  pending: "Reading each page…",
};
const copyName = (row) =>
  row.choice === "both"
    ? "Both kept"
    : row.choice
      ? "Keeping " + row.choice
      : "";
const progress = (r, i) => "Pair " + fmt(i + 1);
const status = (row) =>
  row.ids.length === 1
    ? "single"
    : row.error
      ? "review"
      : row.result?.advice || "pending";
const round = (x) => Number(x.toFixed(2));
const percent = (x) => (100 * x).toFixed(1) + "%";
const anonymous = (p) => (p.pdf ? "PDF page " + p.slot : "Sheet " + p.slot);
let busy = false;
export class Desk {
  constructor() {
    this.pages = [];
    this.rows = [];
    this.i = 0;
    this.samples = true;
    this.history = [];
    this.reader = null;
    this.epoch = 0;
    this.stage = new Stage();
    $("#mini").innerHTML = bot();
    $("#next").onclick = () => this.move(1);
    $("#prev").onclick = () => this.move(-1);
    $("#undo").onclick = () => this.undo();
    $("#details").onclick = () => this.details();
    $("#open-card").onclick = () => {
      location.hash = "card";
    };
    $("#review").onclick = () => this.review();
    $("#load").onclick = () => this.load();
    $("#text-check").onclick = () => this.proof();
    $("#rearrange").onclick = () => this.arrange();
    $("#sample").onclick = () => this.reset();
    $("#privacy").onclick = () => this.privacy();
    $("#tips").onclick = () => this.tips();
    for (const b of all("[data-choice]"))
      b.onclick = () => this.choose(b.dataset.choice);
    for (const b of all("[data-q]")) b.onclick = () => this.ask(b.dataset.q);
    $("#ask").onsubmit = (e) => {
      e.preventDefault();
      const input = $("#query"),
        q = input.value;
      input.value = "";
      if (q.trim()) this.ask(q);
    };
    document.addEventListener("keydown", (e) => {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        $("#modal").open ||
        $("#desk").hidden ||
        busy ||
        ["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)
      )
        return;
      const actions = {
        ArrowLeft: () => this.move(-1),
        ArrowRight: () => this.move(1),
        z: () => this.undo(),
        b: () => this.stage.blink(),
        f: () => this.stage.detect(),
        "/": () => $("#query").focus(),
        "?": () => this.tips(),
      };
      if (Object.hasOwn(actions, e.key)) {
        e.preventDefault();
        actions[e.key]();
      }
    });
  }
  async install(pages, sample = false, method = "order", on = () => {}) {
    const reader = new Reader();
    try {
      await reader.index(pages, (n, t) =>
        on("Indexing " + n + " of " + t + "…"),
      );
      const rows = pairing(pages, method);
      const active = rows.findIndex((r) => r.ids.length === 2);
      if (active < 0) throw Error("Choose at least two pages.");
      on("Looking for a small difference…");
      rows[active].result = await reader.compare(pages, rows[active].ids);
      this.stage.stop();
      this.reader?.stop();
      release(this.pages);
      this.reader = reader;
      this.pages = pages;
      this.rows = rows;
      this.samples = sample;
      this.history = [];
      this.select(active);
      this.run();
    } catch (e) {
      if (this.reader !== reader) {
        reader.stop();
        release(pages);
      }
      throw e;
    }
  }
  async run() {
    const ticket = ++this.epoch;
    for (;;) {
      const missing = (r) => r?.ids.length === 2 && !r.result && !r.error;
      const i = missing(this.row) ? this.i : this.rows.findIndex(missing);
      if (i < 0) return;
      const aim = this.rows[i];
      try {
        const result = await this.reader.compare(this.pages, aim.ids);
        if (this.epoch !== ticket) return;
        aim.result = result;
      } catch {
        if (this.epoch !== ticket) return;
        aim.error = true;
      }
      this.rail();
      if (this.i === i) {
        this.stage.update(aim.result);
        this.summary();
      }
    }
  }
  get row() {
    return this.rows[this.i];
  }
  get selected() {
    return packet(this.rows, this.pages.length);
  }
  get reviewed() {
    return this.rows.filter((r) => r.choice).length;
  }
  get required() {
    return this.rows.filter((r) => r.ids.length === 2).length;
  }
  select(i) {
    if (!this.rows[i]) return;
    this.i = i;
    $("#query").value = "";
    this.stage.render(this.pages, this.row);
    this.rail();
    this.summary();
    $("#pair-title").textContent =
      (this.row.ids.length === 2 ? "Pair " : "Single ") + fmt(i + 1);
    const b = all("#pairs button")[i];
    const box = $("#pairs");
    if (
      b.offsetTop < b.parentElement.scrollTop ||
      b.offsetTop + b.offsetHeight > box.scrollTop + box.clientHeight
    )
      box.scrollTop = b.offsetTop - 8;
    if (box.clientWidth < box.scrollWidth) box.scrollLeft = b.offsetLeft - 8;
  }
  move(amount) {
    if (this.rows.length > 1)
      this.select((this.i + this.rows.length + amount) % this.rows.length);
  }
  rail() {
    const root = $("#pairs");
    const items = all("button", root);
    const focus = items.indexOf(document.activeElement);
    const keep = this.selected;
    const frag = document.createDocumentFragment();
    this.rows.forEach((r, i) => {
      const k = status(r);
      const b = document.createElement("button");
      const p = this.pages[r.ids[0]],
        q = this.pages[r.ids[1]];
      b.className = "pair " + k + (r.choice ? " chosen" : "");
      if (this.i === i) b.setAttribute("aria-current", "true");
      const title =
        this.samples && (!q || q.title === p.title)
          ? p.title
          : "Page" + (q ? "s " : " ") + p.slot + (q ? " + " + q.slot : "");
      const sub = copyName(r) || kinds[k];
      b.title = progress(r, i) + ", " + title + ", " + sub;
      b.innerHTML =
        '<span class="tile"></span><span class="pair-copy"><span class="mono">' +
        fmt(i + 1) +
        "</span><b>" +
        esc(title) +
        '</b><span class="kind">' +
        (r.choice ? icon("Check") : '<span class="dot"></span>') +
        sub +
        "</span></span>";
      $(".tile", b).append(thumb(p, 84));
      b.onclick = () => {
        this.select(i);
        all("#pairs button")[i]?.focus({ preventScroll: true });
      };
      frag.append(b);
    });
    root.replaceChildren(frag);
    if (focus >= 0) all("button", root)[focus]?.focus({ preventScroll: true });
    $("#count").textContent = keep.length;
    $("#undo").disabled = this.history.length === 0;
    $("#pair-count").textContent =
      this.reviewed + " / " + this.required + " checked";
    $("#progress").style.width = (this.reviewed / this.required) * 100 + "%";
    $("#sample").innerHTML =
      icon("RotateCcw") +
      (this.samples ? "Reset sample" : "Clear & load sample");
    $("#set-name").textContent =
      (this.samples ? "Sample" : this.pages[0].pdf ? "PDF" : "Photos") +
      "  ·  " +
      this.pages.length +
      " pages";
    $("#prev").disabled = $("#next").disabled = this.rows.length <= 1;
    for (const el of all("[data-choice]")) {
      const r = this.row;
      el.disabled = r.ids.length === 1 || status(r) === "pending";
      el.setAttribute("aria-pressed", String(el.dataset.choice === r.choice));
      el.classList.toggle(
        "suggested",
        !r.choice && el.dataset.choice === "both" && status(r) !== "repeat",
      );
    }
    $("#saved").textContent =
      this.row.ids.length === 1
        ? "Unpaired pages are always included."
        : this.row.choice
          ? copyName(this.row) + ". You can change this any time."
          : "Unreviewed pages stay in the packet.";
  }
  summary() {
    const r = this.row;
    if (!r) return;
    const k = status(r);
    const p = r.result;
    const check = $("#text-check");
    const pdf = this.pages[r.ids[0]].pdf;
    check.disabled = Boolean(pdf && r.ids.length !== 2);
    check.textContent = pdf ? "Compare text" : "Try a PDF";
    check.classList.toggle("rs-notice", p?.why === "text");
    const words = {
      single:
        "This sheet has no partner. You can pair it with a different page.",
      pending: "I am aligning the images and checking for a missing stroke.",
      change:
        p?.why === "text"
          ? "The PDF text differs. Choose Compare text above, then verify the change in both pictures."
          : "I found a local difference. Compare the two close-ups before choosing a page.",
      repeat:
        "These pages look alike. Check the edges and fine marks first." +
        (p?.sharper ? " " + p.sharper + " has stronger edges." : ""),
      review: p
        ? reason(p)
        : "I could not read this pair. Compare the pages yourself.",
    };
    $("#ai-result").className = "ai-result " + k;
    $("#ai-result").innerHTML =
      '<span class="kind"><span class="dot"></span>' +
      kinds[k] +
      "</span><h3>" +
      certainty[k] +
      "</h3><p>" +
      words[k] +
      "</p>";
    $("#details").disabled = !p;
    for (const b of all("[data-q]")) b.disabled = !p;
  }
  ask(question) {
    const r = this.row;
    if (!r) return;
    const answer = route(question);
    const p = r.result;
    let text = replies[answer];
    if (answer === "review") {
      this.review();
      return;
    }
    if (answer === "pair") {
      this.move(1);
      return;
    }
    if (!text && !p)
      text =
        "There is no comparison ready for this page. You can still inspect the originals.";
    if (!text && answer === "advise") {
      this.summary();
      return;
    }
    if (!text && answer === "explain")
      text =
        reason(p) + " Ink alignment " + percent(p.features.correlation) + ".";
    if (!text && answer === "toggle")
      text = this.stage.blink()
        ? "Showing B over A. Use Blink again to return to the two pages."
        : "The pages are side by side again.";
    if (!text && ["inspect", "more"].includes(answer)) {
      const n = this.stage.detect(answer === "more");
      const [x, y] = this.stage.pos;
      text = n
        ? "Spot " +
          (this.stage.step + 1) +
          " of " +
          n +
          " on A is " +
          Math.round(x / 5.76) +
          "% across and " +
          Math.round(y / 7.68) +
          "% down." +
          (p.advice === "change"
            ? " Compare the strokes below."
            : " This may just be scan noise.")
        : "No strong spot stands out. Tap any point on a page to compare that area.";
    }
    $("#ai-result").className = "ai-result reply";
    $("#ai-result").innerHTML =
      '<span class="kind">' +
      icon("MessageCircle") +
      esc(labels[answer]) +
      "</span><p>" +
      esc(text || replies.clarify) +
      '</p><button class="plain back">Back to suggestion</button>';
    $(".back").onclick = () => this.summary();
  }
  choose(value) {
    const r = this.row;
    if (!r || r.ids.length !== 2 || status(r) === "pending") return;
    if (value !== "both" && status(r) !== "repeat") {
      const omit = r.ids[value === "A" ? 1 : 0],
        p = this.pages[omit];
      modal(
        "Leave out page " + p.slot + "?",
        '<p class="lead">I cannot confirm these are duplicates. If that mark matters, keep both.</p><div class="warning-scan"></div><p>This changes the new packet only. Your original is untouched.</p><div class="row flex-end"><button id="cancel">Go back</button><button class="primary" id="anyway">Leave out page ' +
          p.slot +
          "</button></div>",
      );
      $(".warning-scan").append(thumb(p, 270));
      $("#cancel").onclick = close;
      $("#anyway").onclick = () => {
        close();
        this.commit(value);
      };
      return;
    }
    this.commit(value);
  }
  commit(value) {
    const prior = this.i;
    changeChoice(this.rows, prior, value, this.history);
    this.rail();
    for (let offset = 1; offset < this.rows.length; offset++) {
      const i = (prior + offset) % this.rows.length;
      if (!this.rows[i].choice && this.rows[i].ids.length > 1) {
        this.select(i);
        tell("Pair " + fmt(prior + 1) + " · " + copyName(this.rows[prior]));
        return;
      }
    }
    this.summary();
    tell("All pairs checked. Review your packet to save a copy.");
  }
  undo() {
    const i = undo(this.rows, this.history);
    if (i >= 0) {
      this.select(i);
      tell("Restored pair " + fmt(i + 1));
    }
  }
  details() {
    const p = this.row?.result;
    if (!p) return;
    const f = p.features;
    const items = [
      ["Aligned ink similarity", percent(f.correlation)],
      ["Thumbnail similarity", percent(f.affinity)],
      ["Area outside overlap", percent(f.areaLost)],
      ["Shift at centre", round(f.shift) + " px"],
      ["Change score", p.risk.toFixed(4)],
      ["Potential spots", p.hot.length],
      ["Edge detail", p.sharper ? "Stronger on " + p.sharper : "Similar"],
    ];
    modal(
      "What Delta saw",
      '<p class="lead">' +
        reason(p) +
        '</p><dl class="facts">' +
        items
          .map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>")
          .join("") +
        '</dl><p>The change score ranks visual evidence from 0 to 1. It is not a probability of being safe. At most 0.17 can suggest a repeat if the quality checks also pass. PDF text can override the image score.</p><p>Both photographs are measured at 576 × 768. Faint ink, tiny marks, shadows and perspective can fool the comparison. Check the full originals.</p><a href="#lab" id="learn">See evaluation results ' +
        icon("ArrowRight") +
        "</a>",
    );
    $("#learn").onclick = close;
  }
  privacy() {
    modal(
      "Your pages stay here",
      '<p class="lead">Delta compares images and reads PDF text in this browser tab.</p><ul class="plainlist"><li>No account, remote AI call, page upload or analytics.</li><li>Compare text can reveal hidden PDF text. Open the excerpts only if it is safe to display them.</li><li>Your questions only control the view or ask for an explanation. Text found in a PDF is compared as data.</li><li>Reload the page to clear the active session. Any downloads you choose remain on this device.</li></ul><p>Use your own material. Only open files you trust. Keep personal information out of this demo, including the question field.</p><p>The host receives ordinary requests for the site itself. For fully offline use, open the standalone file.</p>',
    );
  }
  tips() {
    modal(
      "Get around the desk",
      '<p class="lead">Open a PDF or use pictures of the same sheet. Take both pictures straight on, with all four corners visible. Choose Try a PDF to practise. In a PDF pair, choose Compare text to inspect the text layers.</p><dl class="facts">' +
        [
          ["Previous or next pair", "←  →"],
          ["Move lens on a focused page", "Arrow keys"],
          ["Move farther", "Shift + arrow"],
          ["Centre on first spot", "F"],
          ["Alternate aligned copies", "B"],
          ["Undo a choice", "Z"],
          ["Ask Delta", "/"],
          ["Show this guide", "?"],
        ]
          .map(([a, b]) => "<div><dt>" + a + "</dt><dd>" + b + "</dd></div>")
          .join("") +
        "</dl><p>With reduced motion enabled, Blink switches to a still overlay. Press it again to return. Save only after checking the originals.</p>",
    );
  }
  arrange() {
    if (this.pages.length < 3) {
      tell("Open at least three pages to change pairs.");
      return;
    }
    const options = this.pages
      .map((p, i) => '<option value="' + i + '">' + anonymous(p) + "</option>")
      .join("");
    const e = modal(
      "Change pairs",
      '<p class="lead">Compare any two pages directly.</p><div class="duo"><label>First page<select id="aa">' +
        options +
        '</select></label><label>Second page<select id="bb">' +
        options +
        '</select></label></div><p id="swap-note">Choices on affected pairs will be cleared. Their old partners will be matched together if possible.</p><p id="pair-error" role="alert"></p><button id="swap" class="primary">Compare this pair</button><hr><h3>Start pairing again</h3><p>These options clear all decisions. No page is left out until you choose.</p><div class="row wrapit"><button id="similar">Match similar pages</button><button id="order">Pair in source order</button></div>',
    );
    $("#aa").value = this.row.ids[0];
    $("#bb").value = this.row.ids[1] ?? (this.row.ids[0] ? 0 : 1);
    $("#swap").onclick = () => {
      const a = Number($("#aa").value),
        b = Number($("#bb").value);
      if (a === b) {
        $("#pair-error").textContent = "Select two different pages.";
        return;
      }
      const replacement = rewire(this.rows, a, b);
      if (this.rows !== replacement) this.history = [];
      this.rows = replacement;
      close();
      this.select(this.rows.findIndex((r) => r.ids.includes(a)));
      this.run();
    };
    for (const method of ["similar", "order"])
      $("#" + method).onclick = () => {
        this.history = [];
        this.rows = pairing(this.pages, method);
        this.select(this.rows.findIndex((r) => r.ids.length === 2));
        close();
        this.run();
      };
  }
  async installProof(on = () => {}) {
    const file = new File([await examplePDF()], "Paper-flight.pdf", {
      type: "application/pdf",
    });
    const pages = await loadFiles([file], "", on);
    for (const p of pages) p.practice = true;
    await this.install(pages, true, "order", on);
  }
  proof() {
    if (busy || !this.row) return;
    if (this.pages[this.row.ids[0]].pdf) {
      comparePDF(this);
      return;
    }
    modal(
      "Read the fine print",
      '<p class="lead">Can you spot a tenfold change in a paper glider experiment?</p><p>Try four pairs of practice pages. The text comparison runs in this tab. Opening the example replaces the current desk, including any unsaved choices. Downloading it leaves your desk as it is.</p><p id="practice-status" role="status"></p><div class="row wrapit flex-end"><button class="quiet" id="practice-no">Cancel</button><button id="download-practice">Download PDF</button><button class="primary" id="practice-open">Open example</button></div>',
    );
    const msg = $("#practice-status");
    $("#practice-no").onclick = close;
    $("#download-practice").onclick = async () => {
      this.lock(true);
      try {
        download("Paper-flight.pdf", await examplePDF(), "application/pdf");
      } catch {
        msg.textContent = "Could not prepare the example file.";
      } finally {
        this.lock(false);
      }
    };
    $("#practice-open").onclick = async () => {
      this.lock(true);
      try {
        msg.textContent = "Preparing eight practice pages…";
        await this.installProof((s) => {
          msg.textContent = s;
        });
      } catch (e) {
        msg.textContent =
          e.message || "Try opening the sample in a recent browser.";
        return;
      } finally {
        this.lock(false);
      }
      if (msg.isConnected && $("#modal").open) comparePDF(this);
    };
  }
  load() {
    const el = modal(
      "Open pages",
      '<p class="lead">Compare up to 24 pages at a time, right here on this device.</p><form id="import"><label class="drop">' +
        icon("FileImage") +
        '<b>Pick a PDF or 2–24 photos</b><span>JPEG, PNG or WebP · up to 40 MB in total</span><input id="files" type="file" multiple accept=".jpg,.jpeg,.webp,.png,.pdf,image/jpeg,image/webp,image/png,application/pdf" required aria-label="Select files"></label><label for="range" class="field">PDF pages <span>optional</span></label><input id="range" type="text" maxlength="170" autocomplete="off" placeholder="For example, 1–8, 12, 15"><label for="mode" class="field">Pairing method</label><select id="mode"><option value="similar">Start with similar pages</option><option value="order">Use source order, 1 + 2, 3 + 4…</option></select><p>Opening replaces this session. Save your existing packet first if needed. Only use files you trust and have permission to use.</p><p id="load-msg" role="status"></p><div class="row flex-end"><button id="back" type="button">Cancel</button><button class="primary" id="go">Compare pages ' +
        icon("ArrowRight") +
        "</button></div></form>",
    );
    $("#back").onclick = close;
    const file = $("#files"),
      zone = $(".drop");
    file.onchange = () => {
      const pdf = file.files[0]?.type === "application/pdf";
      $("#range").disabled = !pdf && file.files.length > 0;
      $(".drop b").textContent = file.files.length
        ? file.files.length +
          (file.files.length > 1 ? " files selected" : " file selected")
        : "Pick a PDF or 2–24 photos";
    };
    zone.ondragover = (e) => {
      e.preventDefault();
      zone.classList.add("over");
    };
    zone.ondragleave = () => zone.classList.remove("over");
    zone.ondrop = (e) => {
      e.preventDefault();
      zone.classList.remove("over");
      if (e.dataTransfer.files.length) {
        file.files = e.dataTransfer.files;
        file.onchange();
      }
    };
    $("#import").onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const status = $("#load-msg"),
        method = $("#mode").value;
      const post = (t) => {
        status.textContent = t;
      };
      this.lock(true);
      try {
        post("Opening locally…");
        const pages = await loadFiles([...file.files], $("#range").value, post);
        await this.install(pages, false, method, post);
        close();
        tell("Opened " + pages.length + " pages on this device.");
      } catch (err) {
        post(err.message || "Could not import these files.");
      } finally {
        this.lock(false);
      }
    };
  }
  lock(value) {
    busy = value;
    for (const b of all("#modal button, #modal input, #modal select"))
      b.disabled = value;
    $("#modal").oncancel = value ? (e) => e.preventDefault() : null;
  }
  reset() {
    modal(
      "Open the sample again?",
      '<p>Replace this session with the eight example sheets. This clears current choices and leaves your original files untouched.</p><div class="row flex-end"><button id="no">Cancel</button><button id="yes" class="primary">Open sample</button></div>',
    );
    $("#no").onclick = close;
    $("#yes").onclick = async () => {
      this.lock(true);
      try {
        await this.install(samples(), true);
        close();
      } catch {
        tell("Unable to start the sample. Reload to try again.");
      } finally {
        this.lock(false);
      }
    };
  }
  review() {
    if (!this.rows.length) return;
    this.stage.stop();
    const kept = this.selected,
      rest = this.pages.length - kept.length;
    const pending = this.required - this.reviewed;
    const sourceNumbers = kept.map((i) => this.pages[i].slot).join(", ");
    const el = modal(
      "Review packet",
      '<div class="packet-intro"><div><h3>' +
        kept.length +
        " of " +
        this.pages.length +
        " pages</h3><p>" +
        (rest ? rest + " left out of this copy." : "No pages left out.") +
        (pending
          ? " " +
            pending +
            " unchecked " +
            (pending === 1 ? "pair stays" : "pairs stay") +
            " in full."
          : " All pairs checked.") +
        '</p></div><span class="mono">SOURCE ORDER</span></div><div class="packet-grid"></div><p>Choose a thumbnail to return to its pair. Kept pages in order <b>' +
        sourceNumbers +
        '</b>.</p><div class="export-info"><b>Image-only copy</b><p>Downloads a new PDF of rendered pages, up to 1,728 pixels per side. Searchable text, forms, links and accessibility tags are not preserved. For full fidelity, use the page list with the original instead.</p></div><div class="row flex-end wrapit"><button id="plan">' +
        icon("FileText") +
        'Save page list</button><button class="primary" id="pdf">' +
        icon("Download") +
        'Save packet PDF</button></div><p id="export-state" role="status"></p>',
      "review-modal",
    );
    for (const [i, p] of this.pages.entries()) {
      const b = document.createElement("button");
      const yes = kept.includes(i);
      b.className = "packet-page" + (yes ? "" : " excluded");
      b.innerHTML =
        "<span>" + p.slot + (yes ? " · Keep" : " · Out") + "</span>";
      b.prepend(thumb(p, 170));
      b.onclick = () => {
        this.select(this.rows.findIndex((r) => r.ids.includes(i)));
        close();
      };
      $(".packet-grid", el).append(b);
    }
    $("#plan").onclick = () =>
      download("TinyDelta-pages.txt", exportPlan(this.pages, this.rows));
    $("#pdf").onclick = async () => {
      if (busy) return;
      this.lock(true);
      const report = (msg) => {
        $("#export-state", el).textContent = msg;
      };
      try {
        const bytes = await exportPDF(this.pages, this.rows, report);
        download("TinyDelta-packet.pdf", bytes, "application/pdf");
        report(
          "PDF prepared · " +
            kept.length +
            " pages · " +
            (bytes.length / 1048576).toFixed(2) +
            " MB. Check your browser downloads.",
        );
      } catch (err) {
        report(
          "Unable to prepare this packet. Save the page list or try fewer pages.",
        );
      } finally {
        this.lock(false);
      }
    };
  }
}
