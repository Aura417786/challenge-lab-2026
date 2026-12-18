import "./meeting.css";
import { $, text, el } from "./common.mjs";
import { fields } from "./schema.mjs";
import { fmt, reasons, checkMedia, parseCard } from "./annotations.mjs";
import { validateClip } from "./video.mjs";
import { decision } from "./meeting.mjs";

const clip = $("#pinnedClip"),
  film = $("#returned");
let bound,
  markerURL,
  stopAt = null,
  detach,
  serial = 0,
  selected;
const describe = (m) =>
  m.cue == null ? fmt(m.from) + " – " + fmt(m.to) : "Line " + (m.cue + 1);
const names = (keys) =>
  fields
    .filter((f) => keys.includes(f.key))
    .map((f) => f.label)
    .join(", ");
export const contextFor = (item) => ({
  ref: item.ref,
  kind: item.file ? "video" : "text",
  length: item.file ? item.length : item.segments.length,
});

/** Three deliberately conflicting response files. Authored examples for the first practice case only. */
export function examples(item) {
  if (item.mode !== "practice" || item.number !== 0)
    throw Error("Choose the first practice case.");
  const answers = Object.fromEntries(
    fields.map(({ key }) => [key, item.facts[key]]),
  );
  const sample = {
    ref: item.ref,
    schema: "showback/2",
    decision: "read",
    answers,
    marks: [],
    signed: null,
    note: "",
  };
  const files = [
    { ...sample, note: "Example A copied the intended values." },
    {
      ...sample,
      answers: { ...answers, room: "B21" },
      decision: "revise",
      marks: [{ cue: 1, reason: "meaning" }],
      note: "Example B followed the practice passage. Which room should be on the poster?",
    },
    {
      ...sample,
      answers: Object.fromEntries(fields.map(({ key }) => [key, ""])),
      marks: [{ cue: 1, reason: "discuss" }],
    },
  ];
  return files.map((f) => parseCard(f, contextFor(item)));
}
function unload(target, url) {
  target.pause();
  target.removeAttribute("src");
  target.load();
  if (url) URL.revokeObjectURL(url);
}
function clearFilm() {
  ++serial;
  unload(film, detach);
  detach = null;
  $("#feedback").value = "";
  $("#forget").hidden = film.hidden = true;
  text("#checked", "");
}
$("#forget").onclick = () => {
  clearFilm();
  text(
    "#checked",
    "Removed from this player. Local files remain on the device.",
  );
  $("#chooseResponse").focus();
};
$("#chooseResponse").onclick = () => $("#feedback").click();
$("#feedback").onchange = async (e) => {
  const file = e.target.files?.[0],
    ref = selected?.signed;
  if (!file || !ref) return;
  clearFilm();
  const check = serial;
  text("#checked", "Checking this file locally…");
  try {
    await checkMedia(file, ref);
    const ms = await validateClip(file);
    if (serial !== check) return;
    detach = URL.createObjectURL(file);
    film.src = detach;
    film.hidden = $("#forget").hidden = false;
    text(
      "#checked",
      "File matches · " +
        fmt(ms) +
        " · " +
        ref.sha256.slice(0, 12) +
        ". No identity check.",
    );
  } catch (e) {
    if (serial === check) text("#checked", e.message);
  }
};
film.addEventListener("play", () => $("#clip").pause());
$("#clip").addEventListener("play", () => film.pause());
function playSpot(rate) {
  if (!bound) return;
  clip.playbackRate = rate;
  stopAt = bound.to;
  clip.currentTime = bound.from / 1000;
  clip
    .play()
    .catch(() => text("#spotExplanation", "Press Play to review the clip."));
}
$("#replayOne").onclick = () => playSpot(1);
$("#slowOne").onclick = () => playSpot(0.5);
clip.addEventListener("timeupdate", () => {
  if (
    stopAt !== null &&
    !clip.seeking &&
    clip.currentTime * 1000 >= stopAt - 20
  ) {
    clip.pause();
    stopAt = null;
  }
});
function resetSpot() {
  bound = null;
  stopAt = null;
  clip.onloadedmetadata = null;
  unload(clip, markerURL);
  markerURL = null;
  text("#pinnedLine", "");
  text("#spotExplanation", "");
  text("#spotType", "");
}
$("#spot").addEventListener("close", resetSpot);
function showSpot(item, m) {
  film.pause();
  $("#clip").pause();
  resetSpot();
  text(
    "#spotType",
    item.mode === "practice"
      ? "Practice text · no signing"
      : "Original clip · reader’s mark",
  );
  text("#spotTitle", reasons[m.reason]);
  $("#pinnedTools").hidden = clip.hidden = !item.file;
  $("#pinnedLine").hidden = !!item.file;
  text("#spotExplanation", describe(m));
  if (item.file) {
    bound = m;
    markerURL = URL.createObjectURL(item.file);
    clip.onloadedmetadata = () => {
      if (bound === m) clip.currentTime = m.from / 1000;
    };
    clip.src = markerURL;
  } else text("#pinnedLine", item.segments[m.cue].text);
  $("#spot").showModal();
}
const headline = (r) =>
  r.decision === "revise"
    ? "Revision requested"
    : r.signed
      ? "Video reply"
      : r.marks.length
        ? "Marked for review"
        : "Reading returned";
export function paint(item, summary, change) {
  const { reply, replies, rows } = item;
  selected = reply;
  text("#remove", item.example ? "Leave examples" : "Remove reply");
  $("#bring").disabled = item.example;
  clearFilm();
  if ($("#spot").open) $("#spot").close();
  $("#examplePair").hidden = !(
    item.mode === "practice" &&
    item.number === 0 &&
    !reply
  );
  $("#openReplies").replaceChildren();
  $("#overview").replaceChildren();
  $("#flags").replaceChildren();
  $("#comments").hidden =
    $("#separate").hidden =
    $("#visualOnly").hidden =
      true;
  text("#replyBrief", "");
  text("#scope", "");
  if (!reply) return;
  const n = replies.length;
  text(
    "#scope",
    item.example
      ? "Written examples · no reviewers"
      : (n === 1 ? "1 response file" : n + " response files") +
          " · identity unverified",
  );
  const add = (v, alert = false) =>
    $("#overview").append(el("p", v, alert ? "attention" : ""));
  if (summary.disputed.length)
    add(
      "Different answers for " +
        names(summary.disputed) +
        ". Keep all readings open. Ask about the difference before sharing.",
      true,
    );
  if (summary.requests)
    add(
      (summary.requests === 1
        ? "One file asks for a revision."
        : summary.requests + " files ask for a revision.") +
        " No reply can cancel another.",
      !summary.disputed.length,
    );
  if (summary.unanswered.length)
    add(
      "Left open on at least one written form · " + names(summary.unanswered),
    );
  if (item.example)
    add(
      "Three authored files for one text exercise. Select B to inspect the room or C to see a mark without a typed answer.",
    );
  if (n > 1) {
    replies.forEach((r, i) => {
      const own = decision(rows, r);
      const name =
        (item.example ? "Example " : "File ") + String.fromCharCode(65 + i);
      const detail =
        own.wording === "visual"
          ? "Visual feedback only"
          : own.differences.length
            ? names(own.differences) + " to check"
            : "Fields match";
      const button = el("button");
      button.append(
        el("strong", name + " · " + detail),
        el(
          "span",
          headline(r) +
            (r.marks.length
              ? " · " +
                r.marks.length +
                (r.marks.length > 1 ? " marks" : " mark")
              : ""),
        ),
      );
      button.setAttribute("aria-pressed", String(reply === r));
      button.onclick = () => {
        if (reply !== r) {
          change(r);
          $("#openReplies").children[i].focus();
        }
      };
      $("#openReplies").append(button);
    });
  }
  const own = decision(rows, reply);
  text(
    "#replyBrief",
    (n > 1
      ? "Viewing " + String.fromCharCode(65 + replies.indexOf(reply)) + " · "
      : "") + headline(reply),
  );
  $("#visualOnly").hidden = own.wording !== "visual";
  if (reply.marks.length) {
    $("#comments").hidden = false;
    for (const m of reply.marks) {
      const b = el("button");
      b.append(el("strong", reasons[m.reason]), el("span", describe(m)));
      b.onclick = () => showSpot(item, m);
      $("#flags").append(b);
    }
  }
  if (reply.signed) {
    $("#separate").hidden = false;
    text(
      "#checked",
      "Expected file · " +
        reply.signed.sha256.slice(0, 12) +
        " · " +
        reply.signed.bytes.toLocaleString("en-US") +
        " bytes",
    );
  }
}
