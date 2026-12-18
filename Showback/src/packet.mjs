/** Built separately from the organizer so the answer key cannot enter the card. */
import { inspectTracks, trackSummary } from "./tracks.mjs";
import { days } from "./schema.mjs";
import {
  parseCard,
  reasons,
  findWindow,
  fmt,
  bindMedia,
} from "./annotations.mjs";
import { validateClip } from "./video.mjs";
const $ = (id) => document.getElementById(id);
const tell = (id, message) => {
  $(id).textContent = message;
};
const { ref, reading, mp4 } = JSON.parse($("envelope").textContent);
if (!/^[a-f0-9]{64}$/.test(ref)) throw Error("Bad invitation");
const context = { ref, kind: mp4 ? "video" : "text", length: 0 },
  video = $("v");
let point = null,
  marks = [],
  signed = null,
  mediaUrl,
  version = 0,
  stopAt = null;
const warn = (message) => tell("warn", message);
function button(text, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = fn;
  return b;
}
tell("version", "Copy " + ref.slice(0, 9));
for (const day of days) $("day").add(new Option(day, day));
for (const [key, title] of Object.entries(reasons))
  $("reason").add(new Option(title, key));
const span = ({ from, to }) => fmt(from) + " – " + fmt(to);
function moment() {
  if (!context.length) throw Error("Wait for the video to load.");
  return findWindow(
    Math.min(context.length, Math.max(0, Math.round(video.currentTime * 1000))),
    context.length,
  );
}
function select(i) {
  point = i;
  Array.from($("sample").children).forEach((b, n) =>
    b.setAttribute("aria-pressed", String(i === n)),
  );
  tell(
    "clock",
    i === null ? "Select one line to mark." : "Line " + (i + 1) + " selected",
  );
}
function playAgain() {
  video.play().catch(() => warn("Press Play in the video to continue."));
}
if (mp4) {
  $("media").hidden = false;
  $("speed").onchange = () => {
    video.playbackRate = Number($("speed").value);
  };
  $("again").onclick = () => {
    stopAt = null;
    video.currentTime = 0;
    playAgain();
  };
  video.onloadedmetadata = () => {
    context.length = Math.round(video.duration * 1000);
    tell("clock", "Window " + span(moment()));
  };
  video.ontimeupdate = () => {
    if (!context.length) return;
    if (stopAt !== null && video.currentTime * 1000 >= stopAt - 35) {
      stopAt = null;
      video.pause();
    }
    tell("clock", "Window " + span(moment()));
  };
  video.onerror = () =>
    warn(
      "Cannot play this MP4. Ask the organizer to send a compatible format.",
    );
  video.loop = false;
  video.src = "data:video/mp4;base64," + mp4;
} else {
  $("demo").hidden = false;
  const lines = reading.split("\n");
  context.length = lines.length;
  tell(
    "info",
    "Try this practice reading. The organizer’s intended values are hidden.",
  );
  tell(
    "hint",
    "Choose a line above, pick a reason and mark it. No typing needed.",
  );
  lines.forEach((line, i) => {
    const b = button(line, () => select(i));
    const n = document.createElement("span");
    n.textContent = String(i + 1).padStart(2, "0");
    b.prepend(n);
    $("sample").append(b);
  });
  select(null);
}
function replay(mark) {
  if (!mp4) {
    select(mark.cue);
    $("sample").children[mark.cue].focus();
  } else {
    stopAt = mark.to;
    video.currentTime = mark.from / 1000;
    video.scrollIntoView({ block: "nearest" });
    playAgain();
  }
}
function paintMarks(info) {
  $("markers").replaceChildren(
    ...marks.map((mark, i) => {
      const row = document.createElement("li");
      const loc = mp4 ? span(mark) : "Line " + (mark.cue + 1);
      const a = button(loc + " · " + reasons[mark.reason], () => replay(mark));
      const b = button("Remove", () => {
        marks.splice(i, 1);
        paintMarks("Mark removed.");
        $("mark").focus();
      });
      b.setAttribute("aria-label", "Remove mark " + (i + 1));
      row.append(a, b);
      return row;
    }),
  );
  tell("markStatus", info);
}
$("mark").onclick = () => {
  try {
    if (!mp4 && point === null) throw Error("Choose a line first.");
    if (marks.length >= 6)
      throw Error("Six marks saved. Remove one to add another.");
    video.pause();
    stopAt = null;
    const mark = {
      ...(mp4 ? moment() : { cue: point }),
      reason: $("reason").value,
    };
    if (marks.some((m) => JSON.stringify(m) === JSON.stringify(mark)))
      throw Error("This spot is already marked.");
    marks.push(mark);
    paintMarks(
      "Marked. " + marks.length + " of 6. Select a mark to revisit it.",
    );
  } catch (e) {
    tell("markStatus", e.message);
  }
};
function unlink(clear = true) {
  ++version;
  signed = null;
  const prev = $("preview");
  prev.pause();
  prev.removeAttribute("src");
  prev.load();
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = null;
  prev.hidden = $("pairControls").hidden = $("unlink").hidden = true;
  $("okFilm").checked = false;
  if (clear) $("chooseFilm").value = "";
  tell("pairStatus", "");
}
$("unlink").onclick = () => {
  unlink();
  $("chooseFilm").focus();
  tell("pairStatus", "File reference removed.");
};
$("chooseFilm").onchange = async () => {
  const file = $("chooseFilm").files[0];
  unlink(false);
  const n = version;
  if (!file) return;
  try {
    tell("pairStatus", "Checking locally…");
    const linked = await bindMedia(file);
    const length = await validateClip(file);
    const tracks = inspectTracks(await file.arrayBuffer());
    if (n !== version) return;
    mediaUrl = URL.createObjectURL(file);
    $("preview").src = mediaUrl;
    $("preview").hidden = $("pairControls").hidden = $("unlink").hidden = false;
    signed = linked;
    tell(
      "pairStatus",
      fmt(length) +
        " · " +
        signed.sha256.slice(0, 12) +
        " · Reference only. " +
        trackSummary(tracks),
    );
  } catch (e) {
    if (n !== version) return;
    unlink();
    tell("pairStatus", e.message);
  }
};
$("room").oninput = () => {
  $("room").value = $("room").value.toUpperCase();
};
$("erase").onclick = () => {
  $("reply").reset();
  unlink();
  $("signed").open = false;
  video.pause();
  if (mp4) {
    stopAt = null;
    video.currentTime = 0;
    video.playbackRate = 1;
    $("speed").value = "1";
  } else select(null);
  $("reason").selectedIndex = 0;
  marks = [];
  paintMarks("");
  warn("Cleared from the card. Delete any earlier downloads separately.");
};
$("reply").onsubmit = (e) => {
  e.preventDefault();
  try {
    if ($("chooseFilm").files.length && !signed)
      throw Error("Wait for the video check, or remove the file.");
    if (signed && !$("okFilm").checked) {
      $("signed").open = true;
      $("okFilm").focus();
      tell("pairStatus", "Give permission or leave out the video.");
      throw Error("Give permission to link the video or remove it.");
    }
    const { note, decision, ...answers } = Object.fromEntries(
      new FormData(e.target),
    );
    const msg = parseCard(
      {
        schema: "showback/2",
        ref,
        answers,
        decision,
        note: note.trim(),
        marks,
        signed,
      },
      context,
    );
    const file = URL.createObjectURL(
      new Blob([JSON.stringify(msg, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.download = "reading-" + ref.slice(0, 9) + ".json";
    a.href = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(file), 8000);
    warn(
      "Download requested. Nothing was sent. " +
        (signed
          ? "Return the JSON and original MP4 separately through your agreed private channel."
          : "Return the JSON privately."),
    );
  } catch (e) {
    warn(e.message);
  }
};
