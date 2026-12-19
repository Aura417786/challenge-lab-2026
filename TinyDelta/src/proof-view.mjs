import { $, modal, close, tell, fmt } from "./ui.mjs";
import { findEdits } from "./proofread.mjs";
import { paperCases } from "./proof-sheet.mjs";
import { W, H } from "./scan.mjs";

const reason = {
  same: [
    "Same extracted text",
    "Both text layers agree after normalizing whitespace and equivalent characters. Check the images for changed marks, diagrams and handwriting.",
  ],
  partial: [
    "Missing or unreadable text",
    "At least one text layer could not be checked against the other. Read both page images.",
  ],
  image: [
    "Use the image lens",
    "Text comparison is available for PDFs with readable text. No optical character recognition runs on your photos.",
  ],
  absent: [
    "No selectable text",
    "Both pages have empty text layers. Use the image lens to examine the marks.",
  ],
  wide: [
    "Large rewrite",
    "These text layers differ by more than the 240-step edit budget. Review the full pages instead of relying on a partial excerpt.",
  ],
  large: [
    "Long text layer",
    "These text layers differ, but at least one exceeds 24,000 UTF-16 units. Review the originals.",
  ],
  browser: [
    "Character support unavailable",
    "This browser cannot segment complex characters. Open the original PDF pages side by side.",
  ],
  complex: [
    "Uncertain alignment",
    "The text layers differ. I could not match their normalized text to complete character boundaries. Inspect the originals.",
  ],
};
const letter = (i) => (i ? "B" : "A");
function crop(p, box) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 196;
  const g = canvas.getContext("2d", { alpha: false });
  g.fillStyle = "#f5f4ed";
  g.fillRect(0, 0, 960, 196);
  if (!box) return canvas;
  const { width: w, height: h } = p.canvas;
  const px = box.x * w,
    py = box.y * h,
    pw = box.w * w,
    ph = box.h * h;
  const padX = Math.min(Math.max(pw * 0.07, 24), w / 7);
  const padY = Math.min(Math.max(ph * 0.45, 18), h / 8);
  const x = Math.max(0, px - padX),
    y = Math.max(0, py - padY);
  const width = Math.min(w, px + pw + padX) - x,
    height = Math.min(h, py + ph + padY) - y;
  const scale = Math.min(940 / width, 176 / height);
  const left = (960 - width * scale) / 2,
    top = (196 - height * scale) / 2;
  g.drawImage(
    p.canvas,
    x,
    y,
    width,
    height,
    left,
    top,
    width * scale,
    height * scale,
  );
  g.strokeStyle = "#9b7540";
  g.lineWidth = 1.6;
  g.setLineDash([7, 5]);
  g.strokeRect(
    left + (px - x) * scale - 3,
    top + (py - y) * scale - 3,
    pw * scale + 6,
    ph * scale + 6,
  );
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    "Actual page crop near the corresponding PDF text object on page " + p.slot,
  );
  return canvas;
}
const make = (tag, cls, value) => {
  const n = document.createElement(tag);
  n.className = cls;
  if (value !== undefined) n.textContent = value;
  return n;
};
function sheet(p, i, side) {
  const div = make("article", "rs-sheet");
  const head = make("h3", "rs-label");
  head.append(
    make("span", "rs-letter", letter(i)),
    make("span", "", "PDF page " + p.slot),
  );
  div.append(head);
  const zone = make("div", "rs-zone");
  if (side) {
    const s = make("div", "rs-quote");
    s.setAttribute("dir", "auto");
    const empty = side.start === side.stop;
    const tag = make(
      "mark",
      empty ? "rs-gap" : "",
      empty ? "" : side.mark.trim() ? side.mark : "␣",
    );
    if (empty) {
      tag.setAttribute("role", "img");
      tag.setAttribute("aria-label", "No character at this position");
    }
    s.append(make("span", "", side.left), tag, make("span", "", side.right));
    if (side.shortened)
      s.append(
        make("span", "rs-short", " Long change shortened in this view."),
      );
    div.append(s);
  }
  const hint =
    side?.anchor === "direct"
      ? "PDF image · approximate text region"
      : side?.anchor === "neighbor"
        ? "PDF image · neighboring region"
        : "PDF image · full page";
  const canvas = crop(p, side?.box || { x: 0, y: 0, w: 1, h: 1 });
  if (!side?.box) {
    canvas.className = "rs-entire";
    canvas.width = Math.round(p.canvas.width * (570 / p.canvas.height));
    canvas.height = 570;
    canvas.getContext("2d").drawImage(p.canvas, 0, 0, canvas.width, 570);
    canvas.setAttribute("aria-label", "Whole source page " + p.slot);
  }
  zone.append(canvas, make("span", "rs-imagecap", hint));
  div.append(zone);
  return div;
}
function openBoth(desk, showCase = false) {
  const row = desk.row;
  if (!row || row.ids.length !== 2) return;
  desk.stage.stop();
  const pages = row.ids.map((k) => desk.pages[k]);
  const sample = pages.every((x) => x.practice);
  const report = findEdits(...pages);
  const list = report.list;
  let current = 0;
  const active = pages[0].slot;
  const booth =
    sample &&
    desk.rows.length === 4 &&
    desk.rows.every(
      (r, i) =>
        r.ids.length === 2 && r.ids[0] === i * 2 && r.ids[1] === i * 2 + 1,
    );
  const root = modal(
    "Compare the text layers",
    `<section class="rs" aria-label="Text evidence">
  ${booth ? '<div class="rs-guide"><b>Practice PDF</b><div class="rs-cases" role="group" aria-label="Choose a sample pair"></div></div>' : ""}
  <div class="rs-top"><div><span class="rs-intro"></span><h3 id="rs-title"></h3></div>
  <div class="rs-actions" ${list.length < 2 ? "hidden" : ""}><button id="rs-prev" aria-label="Previous text difference">←</button><button id="rs-next" aria-label="Next text difference">→</button></div></div>
  <div id="rs-proof" aria-live="polite" aria-atomic="true"></div>
  <p id="rs-comment"></p>
  <div class="rs-bottom"><button class="quiet" id="rs-close">Back to pages</button><button id="rs-aim" class="primary"></button></div>
  <details class="rs-why"><summary>How to read this comparison</summary><p>This view compares PDF text in extraction order. Runs of whitespace collapse to a single space. Equivalent Unicode spellings are normalized. A small triangle below the line marks an insertion point. ␣ stands for a space. A dotted outline frames a text object. It can span several characters. The lens can jump to the approximate region on A.</p><p>Repeated strings can have several equally short alignments. Hidden text, columns, fonts and extraction errors can make the text disagree with the printed image. Up to 240 inserted or removed text units can be shown. Compare against the source before leaving a page out. Nothing here approves a page.</p></details>
 </section>`,
    "paper-reader",
  );
  const aim = $("#rs-aim");
  const finish = () => {
    close();
    document.querySelector("#spread").scrollIntoView({ block: "center" });
  };
  $("#rs-close").onclick = finish;
  if (booth) {
    paperCases.forEach(([name], i) => {
      const b = make("button", "", fmt(i + 1) + "  " + name);
      b.setAttribute("aria-pressed", String(active === 2 * i + 1));
      b.onclick = () => {
        desk.select(i);
        openBoth(desk, true);
      };
      $(".rs-cases").append(b);
    });
  }
  function paint() {
    const turn = list[current];
    const [title, copy] = reason[report.kind] || [
      turn?.type,
      "Compare both images before deciding. Handwritten marks can be missing from the text.",
    ];
    $(".rs-intro").textContent = turn
      ? `Change ${current + 1} of ${list.length} · extraction order`
      : "Read-only result";
    $("#rs-title").textContent = title;
    const evidence = $("#rs-proof");
    evidence.replaceChildren(
      ...pages.map((p, i) => sheet(p, i, turn?.[i ? "b" : "a"])),
    );
    const comment = $("#rs-comment");
    comment.textContent = copy;
    if (booth) {
      const guide = paperCases[(active - 1) / 2];
      comment.prepend(make("strong", "", guide[1] + " " + guide[2] + " "));
    }
    const box = turn?.a.box;
    aim.textContent = box ? "Find this row on A" : "Check the pictures";
    aim.onclick = () => {
      finish();
      if (desk.row !== row) return;
      if (box) {
        const source = document.querySelector("#spread .folio");
        const crop = document.querySelector("#crops .closeup");
        const target = Math.floor(
          crop.clientWidth / Math.max(1, source.clientWidth * (box.w + 0.048)),
        );
        if (target < desk.stage.mag) desk.stage.zoom(target - desk.stage.mag);
        desk.stage.point((box.x + box.w / 2) * W, (box.y + box.h / 2) * H);
      } else desk.stage.detect(false);
      tell(
        box
          ? "Lens moved to the approximate region on A. Your choice is unchanged."
          : "Check both full images. Your choice is unchanged.",
      );
    };
  }
  $("#rs-prev").onclick = () => {
    current = (current + list.length - 1) % list.length;
    paint();
  };
  $("#rs-next").onclick = () => {
    current = (current + 1) % list.length;
    paint();
  };
  paint();
  if (showCase)
    $('button[aria-pressed="true"]', root)?.focus({ preventScroll: true });
  else if (!$("#modal").contains(document.activeElement))
    $("#x").focus({ preventScroll: true });
}
export function comparePDF(desk) {
  const row = desk.row;
  if (!row || row.ids.length !== 2 || row.ids.some((i) => !desk.pages[i]?.pdf))
    return;
  if (row.ids.every((i) => desk.pages[i].practice)) return openBoth(desk);
  modal(
    "Reveal PDF text on this device?",
    '<p class="lead">This view can reveal text hidden under a picture or covered by a rectangle in your PDF.</p><p>Only open excerpts when it is appropriate to show the original. No excerpt goes into the page list or test reports. Close this view to remove the excerpts from the screen.</p><div class="row flex-end wrapit"><button id="rs-no">Cancel</button><button class="primary" id="rs-yes">Show excerpts</button></div>',
  );
  $("#rs-no").onclick = close;
  $("#rs-yes").onclick = () => {
    if (desk.row === row) openBoth(desk);
  };
}
