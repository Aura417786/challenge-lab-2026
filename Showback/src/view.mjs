import { $, text, el, icon, icons, showLog } from "./common.mjs";
import { display, speak } from "./desk.mjs";
import { paint } from "./reading.mjs";
import { decision, aggregate } from "./meeting.mjs";
import { poster } from "./art.mjs";
import probes from "../lab/probes.json";

let item, step, selected, loop, current;
const media = $("#clip");
const glyph = {
  time: "clock-3",
  day: "calendar-days",
  room: "map-pin",
  price: "ticket",
  booking: "clipboard-pen-line",
};
const warnings = {
  echo: "Same English value",
  conflict: "Different value",
  ambiguous: "Check context",
  missing: "Not located",
};
const stateIcon = {
  echo: "circle-check",
  conflict: "triangle-alert",
  ambiguous: "message-circle-question",
  missing: "file-question",
};
const sec = (t) =>
  t == null
    ? "Full passage"
    : Math.floor(t / 60)
        .toString()
        .padStart(2, "0") +
      ":" +
      (t % 60).toFixed(1).padStart(4, "0");
const labels = (row) =>
  row.choices.length
    ? row.choices.map((v) => display(row.key, v)).join(" / ")
    : "Not found";
const advice = (row) => {
  const target = display(row.key, row.intended);
  switch (row.state) {
    case "echo":
      return (
        "Both English readings suggest " +
        target +
        ". Only a fluent person can check the signs and the full meaning."
      );
    case "missing":
      return (
        "No clear " +
        row.label.toLowerCase() +
        " detail was found. Mark it for the independent reader to check."
      );
    case "ambiguous":
      return "A qualifier, question or competing value changes the reading. Check the whole passage.";
    default:
      return (
        row.label +
        " differs. The notice says " +
        target +
        " and the reading says " +
        labels(row) +
        ". " +
        (item.file
          ? "Replay this passage with a reviewer."
          : "Check this before sharing a signed draft.")
      );
  }
};
function listen(index, move = true) {
  if (!item) return;
  step = Math.min(item.segments.length - 1, Math.max(0, index));
  const seg = item.segments[step];
  text(
    "#elapsed",
    seg
      ? "Passage " +
          (step + 1) +
          " / " +
          item.segments.length +
          "  ·  " +
          sec(seg.start) +
          (seg.end == null ? "" : " – " + sec(seg.end))
      : "No English reading supplied",
  );
  text("#text", seg?.text || "Ask a reviewer to watch independently.");
  Array.from($("#rail").children).forEach((b, i) =>
    b.setAttribute("aria-pressed", String(i === step)),
  );
  if (move && item.file && seg) {
    media.currentTime = seg.start ?? 0;
  }
  $("#next").disabled = $("#previous").disabled = item.segments.length < 2;
}
function choose(row, move = true, other = 0) {
  selected = row;
  for (const b of $("#rows").children)
    b.setAttribute("aria-pressed", String(b.dataset.key === row.key));
  const position = row.refs[other]?.index;
  if (position !== undefined) listen(position, move);
  text("#reason span", advice(row));
}
function showPassage(index, move = true) {
  const row = item.rows.find((r) => r.refs.some((t) => t.index === index));
  if (row) choose(row, false);
  else {
    selected = null;
    for (const b of $("#rows").children)
      b.setAttribute("aria-pressed", "false");
    text(
      "#reason span",
      "No tracked details in this passage. Check the full message.",
    );
  }
  listen(index, move);
}
function advance(offset) {
  const total = item.segments.length;
  if (total) showPassage((step + offset + total) % total);
}
$("#previous").onclick = () => advance(-1);
$("#next").onclick = () => advance(1);
$("#speed").onchange = () => {
  media.playbackRate = Number($("#speed").value);
};
$("#again").onclick = () => {
  loop = !loop;
  $("#again").setAttribute("aria-pressed", String(loop));
  if (loop) {
    listen(step);
    media.play().catch(() => {});
  }
};
media.addEventListener("timeupdate", () => {
  if (!item?.file || media.paused) return;
  if (loop) {
    const seg = item.segments[step];
    if (
      media.currentTime >= (seg?.end ?? media.duration) - 0.03 ||
      media.currentTime < (seg?.start || 0) - 0.02
    )
      media.currentTime = seg?.start || 0;
  } else {
    const n = item.segments.findIndex(
      (s) =>
        s.start != null &&
        s.start <= media.currentTime &&
        s.end > media.currentTime,
    );
    if (n >= 0 && n !== step) showPassage(n, false);
  }
});
media.addEventListener("ended", () => {
  if (loop) {
    listen(step);
    media.play().catch(() => {});
  }
});
function table(parent, rows, disputed) {
  const table = el("table");
  const tr = el("tr");
  for (const title of ["Detail", "Intended", "Read back", "Reply"])
    tr.append(el("th", title));
  table.createTHead().append(tr);
  const body = table.createTBody();
  for (const [a, b, c, d, key] of rows) {
    const r = el("tr");
    if (b !== d) r.className = "flag";
    if (disputed.includes(key)) r.classList.add("split");
    const th = el("th", a);
    th.scope = "row";
    r.append(th, el("td", b), el("td", c), el("td", d + (b === d ? "" : " *")));
    body.append(r);
  }
  parent.replaceChildren(table);
}
export function renderReply() {
  const { reply, rows, mode } = item;
  const result = decision(rows, reply);
  const summary = aggregate(rows, item.replies);
  paint(item, summary, (r) => {
    item.reply = r;
    renderReply();
  });
  const messages = {
    followup: [
      "Review visual feedback",
      "Check the marks or signed response with a fluent reader, including feedback without any written answers.",
    ],
    revision: [
      "Revision requested",
      "A reader requested changes or left a different or unclear detail. Check every open response before sharing.",
    ],
    investigate: [
      "Resolve the difference",
      "The returned details match the notice. Ask the reviewer why the English check differs.",
    ],
    compare: [
      "Decide with your reviewer",
      "All five written values match. Review tone, names, ASL clarity and the rest of the message together.",
    ],
    waiting: [
      "Ask for a second reading",
      mode === "practice"
        ? "Try an offline practice card. The reader sees the sample wording and a blank form, without the answer key."
        : "The card carries the whole clip. Readers can mark a moment, reply in ASL separately or fill the form. Keep the card private.",
    ],
  };
  text("#secondTitle", messages[summary.status][0]);
  text("#prompt", messages[summary.status][1]);
  $("#answer").hidden = !reply;
  $("#table").replaceChildren();
  text("#note", "");
  if (reply) {
    if (result.wording !== "visual")
      table(
        $("#table"),
        rows.map((r) => [
          r.label,
          display(r.key, r.intended),
          labels(r),
          display(r.key, reply.answers[r.key]),
          r.key,
        ]),
        summary.disputed,
      );
    text(
      "#note",
      (result.differences.length ? "* Different or unclear. " : "") +
        (mode === "practice" ? "Practice only. " : "") +
        (reply.note || "No note provided."),
    );
  }
}
export function render(data) {
  if (current) URL.revokeObjectURL(current);
  media.pause();
  current = null;
  item = data;
  step = 0;
  selected = null;
  loop = false;
  $("#again").setAttribute("aria-pressed", "false");
  $("#speed").value = "1";
  const { facts, rows, mode, kind, segments, number, file, ref, log } = item;
  const demo = mode === "practice",
    api = mode === "api";
  const count = rows.filter((r) => r.state !== "echo").length;
  $("#examples").value = demo ? String(number) : "mine";
  text("#headline", facts.title);
  text(
    "#identity",
    demo
      ? "Practice 0" + (number + 1) + " / 04"
      : api
        ? "Sign-Speak draft"
        : "Local clip",
  );
  text("#revision", "Copy " + ref.slice(0, 7));
  $("#graphic").hidden = !demo;
  $("#clipTools").hidden = media.hidden = demo;
  if (demo) {
    $("#graphic").innerHTML = poster(kind);
    media.removeAttribute("src");
    media.load();
  } else {
    $("#graphic").replaceChildren();
    current = URL.createObjectURL(file);
    media.src = current;
    media.playbackRate = 1;
  }
  text("#mediaTitle", demo ? "Sample reading" : "Signed draft");
  text("#backLabel", api ? "IRIS 5" : "Read back");
  $("#kind").replaceChildren(
    icon(demo ? "eye" : "film"),
    demo
      ? "Text only · No ASL"
      : api
        ? "Generated ASL"
        : mode === "restored"
          ? "Restored MP4"
          : "Local MP4",
  );
  $("#attention").replaceChildren(
    icon(count ? "triangle-alert" : "circle-check"),
    count ? count + " to check" : "Values match",
  );
  $("#attention").classList.toggle("clear", !count);
  $("#rows").replaceChildren(
    ...rows.map((row) => {
      const b = el("button", undefined, "valueRow");
      b.dataset.state = row.state;
      b.dataset.key = row.key;
      const label = el("span");
      label.append(icon(glyph[row.key]), row.label);
      const value = display(row.key, row.intended),
        answer = labels(row);
      const hint = warnings[row.state];
      b.setAttribute(
        "aria-description",
        "Intended " + value + ". Read back " + answer + ". " + hint + ".",
      );
      b.title = hint;
      b.append(
        label,
        el("span", value),
        el("span", answer),
        icon(stateIcon[row.state]),
      );
      b.onclick = () => {
        const ix =
          selected === row && row.refs.length > 1
            ? (row.refs.findIndex((v) => v.index === step) + 1) %
              row.refs.length
            : 0;
        choose(row, true, ix);
      };
      return b;
    }),
  );
  $("#rail").replaceChildren(
    ...segments.map((s, i) => {
      const b = el("button");
      b.setAttribute("aria-label", "Passage " + (i + 1) + " · " + sec(s.start));
      if (s.end) b.style.flexGrow = Math.max(1, s.end - s.start);
      b.onclick = () => showPassage(i);
      return b;
    }),
  );
  listen(0, false);
  choose(rows.find((r) => r.state !== "echo") || rows[0], true);
  text("#original", speak(facts));
  text(
    "#readingTitle",
    api
      ? "IRIS 5 back-translation"
      : demo
        ? "Hand-written example"
        : "Supplied reading",
  );
  $("#transcript").replaceChildren(
    ...segments.map((cue, i) => {
      const b = el("button");
      b.append(el("span", sec(cue.start), "tiny"), el("span", cue.text));
      b.onclick = () => {
        $("#sheet").close();
        showPassage(i);
        $("#rail").children[i].focus();
      };
      return b;
    }),
  );
  if (!segments.length)
    text("#transcript", "None supplied. Wait for the reader’s own words.");
  text(
    "#privacy",
    demo
      ? "Hand-written example · No API call or signed video. Nothing is published."
      : api
        ? "Generated and read by Sign-Speak. This desk has no publishing control."
        : "Your local file stays here. A saved card contains a copy of the clip.",
  );
  text(
    "#runType",
    demo
      ? "Practice copy. This is an authored English example with a poster. No provider output, signed footage or human review was used."
      : api
        ? "Completed Sign-Speak API job. Source titles were excluded from the recognition request."
        : "Locally opened clip. No provider request was made on opening it. Restored copies do not attest to the original source.",
  );
  showLog($("#trail"), log);
  const s = probes.summary;
  text(
    "#bench",
    "The frozen rules flagged " +
      s.flagged +
      " of " +
      s.changed +
      " later changes. " +
      s.extra +
      " of " +
      s.same +
      " paraphrases triggered extra checks. After adding a context check, replay on all 160 development examples flagged 80 of 80 changes and also flagged 3 of 80 paraphrases. No new independent sample was used for that replay.",
  );
  renderReply();
  icons();
}
