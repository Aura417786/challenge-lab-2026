import "./desk.css";
import { inspectTracks, trackSummary } from "./tracks.mjs";
import { review } from "./context.mjs";
import { createCase, restoreCase, pack64 } from "./casefile.mjs";
import { $, text, save, download } from "./common.mjs";
import { validateClip } from "./video.mjs";
import { examples, contextFor } from "./reading.mjs";
import { appendReply, aggregate, decision } from "./meeting.mjs";
import { parseCard } from "./annotations.mjs";
import { practice, days, check, speak, digest, fingerprint } from "./desk.mjs";
import { render, renderReply } from "./view.mjs";
import { hasBridge, runRemote } from "./remote.mjs";

let desk,
  serial = 0,
  connected = false;
for (const button of document.querySelectorAll("[data-open]"))
  button.onclick = () => {
    $("#clip").pause();
    $("#" + button.dataset.open).showModal();
  };
for (const btn of document.querySelectorAll("[data-close]"))
  btn.onclick = () => btn.closest("dialog").close();
for (const day of days) $("#day").add(new Option(day, day));
for (const [id, draft] of practice.entries())
  $("#examples").add(new Option("0" + (id + 1) + "  " + draft.facts.title, id));

function status(message) {
  text("#status", message);
}
async function open(draft) {
  const id = ++serial;
  const nonce = draft.nonce || crypto.randomUUID();
  const { file, facts, segments } = draft;
  const length = file ? await validateClip(file) : 0;
  const data = file ? await file.arrayBuffer() : JSON.stringify(segments);
  if (file && String.fromCharCode(...new Uint8Array(data, 4, 4)) !== "ftyp")
    throw Error("MP4 header required.");
  const mediaHash = await digest(data);
  const ref = await fingerprint(facts, mediaHash, nonce);
  if (id !== serial) return;
  desk = {
    ...draft,
    mediaHash,
    ref,
    nonce,
    rows: review(facts, segments),
    reply: null,
    replies: [],
    example: false,
    length,
  };
  desk.tracks = file ? inspectTracks(data) : null;
  $("#trackNote").hidden = !file;
  text("#trackReport", file ? trackSummary(desk.tracks) : "");
  $("#trackConsent").hidden = !desk.tracks?.review;
  $("#shareCheck").checked = false;
  status("");
  render(desk);
  document.title = facts.title + " · Showback";
}
function demo(n) {
  return open({ ...practice[n], number: n, mode: "practice" });
}
function evidence() {
  const { facts, segments, rows, reply, mode, log, ref, mediaHash, nonce } =
    desk;
  return {
    version: 2,
    mode,
    ref,
    mediaHash,
    nonce,
    notice: speak(facts),
    facts,
    segments,
    rows,
    reply,
    result: decision(rows, reply),
    example: desk.example,
    summaries: aggregate(rows, desk.replies),
    responses: desk.replies,
    selected: desk.replies.indexOf(reply),
    log,
    trackInventory: desk.tracks,
    note:
      mode === "practice"
        ? "Practice only. Text illustration. No ASL or provider call."
        : "No approval or certification. Reviewer identity and comprehension are not verified.",
  };
}
$("#clear").onclick = async () => {
  $("#compose").reset();
  $("#reply").value = "";
  $("#previewCopy").replaceChildren();
  $("#history").replaceChildren();
  await demo(0);
  status(
    "Desk reset to practice. Downloaded files and any remote jobs are unaffected.",
  );
  scrollTo(0, 0);
};
$("#examples").onchange = async (e) => {
  if (e.target.value !== "mine") await demo(Number(e.target.value));
};
$("#save").onclick = () =>
  save("showback-evidence-" + desk.ref.slice(0, 9), evidence());
$("#report").onclick = $("#save").onclick;
$("#pack").onclick = async () => {
  const current = desk;
  try {
    const { ref, file, segments } = current;
    if (current.tracks?.review && !$("#shareCheck").checked) {
      $("#shareCheck").focus();
      status(
        "Review every track before making a card. A separate muted player still shares the original file.",
      );
      return;
    }
    $("#pack").disabled = true;
    const before = file
      ? { mp4: pack64(await file.arrayBuffer()) }
      : { reading: segments.map((s) => s.text).join("\n") };
    const payload = JSON.stringify({ ref, ...before }).replaceAll(
      "<",
      "\\u003c",
    );
    const html = READER_TEMPLATE.replace("__ENVELOPE__", () => payload);
    if (current !== desk) return;
    download(
      "showback-" + ref.slice(0, 9) + ".html",
      new Blob([html], { type: "text/html;charset=utf-8" }),
    );
    status(
      "Open the saved card offline. To continue later, save your own private copy too. Keep that one to yourself.",
    );
  } catch {
    status(
      "Could not prepare the card. Check memory and use a current browser.",
    );
  } finally {
    $("#pack").disabled = false;
  }
};
$("#organizer").onclick = async () => {
  try {
    const item = desk;
    const bundle = await createCase(item);
    if (item !== desk) return;
    download(
      "private-" + item.ref.slice(0, 9) + ".showback",
      new Blob([JSON.stringify(bundle)], { type: "application/octet-stream" }),
    );
    status(
      "Private copy requested. It contains the full notice and any video, without a reply. Keep it private. Use Reopen to continue later.",
    );
  } catch {
    status("Unable to save this copy. Keep this tab open.");
  }
};
$("#restore").onclick = () => $("#case").click();
$("#case").onchange = async (e) => {
  try {
    const file = e.target.files[0];
    if (!file || file.size > 25 * 1024 * 1024) throw Error();
    await open(await restoreCase(JSON.parse(await file.text())));
    status("Copy reopened. Load the reply for this exact copy.");
  } catch {
    status(
      "Could not reopen. Choose the original private .showback file, up to 25 MiB.",
    );
  } finally {
    e.target.value = "";
  }
};
$("#bring").onclick = () => $("#reply").click();
$("#reply").onchange = async (e) => {
  const current = desk;
  try {
    const file = e.target.files?.[0];
    if (!file || file.size > 8192)
      throw Error("Choose the small JSON file saved by the reader.");
    const loaded = parseCard(
      JSON.parse(await file.text()),
      contextFor(current),
    );
    if (current !== desk) return;
    if (current.example)
      throw Error("Leave the written examples before opening a returned file.");
    desk.replies = appendReply(desk.replies, loaded);
    desk.reply = loaded;
    renderReply();
    status(
      "Reply loaded. Review differences below. The file cannot verify a person’s identity.",
    );
    $("#answer").scrollIntoView({ block: "start" });
  } catch (error) {
    status(
      error instanceof SyntaxError
        ? "Choose a valid JSON reply file."
        : error.message,
    );
  } finally {
    e.target.value = "";
  }
};
$("#remove").onclick = () => {
  if (desk.example) {
    desk.replies = [];
    desk.example = false;
  } else desk.replies = desk.replies.filter((r) => r !== desk.reply);
  desk.reply = desk.replies.at(-1) || null;
  renderReply();
  status("Removed from this tab. Downloaded files are unaffected.");
  if (!desk.reply) $("#bring").focus();
};
function exercise() {
  if (desk.mode !== "practice" || desk.number !== 0 || desk.replies.length)
    return;
  desk.replies = examples(desk);
  desk.example = true;
  desk.reply = desk.replies[1];
  renderReply();
  status("");
  $("#answer").scrollIntoView({ block: "start" });
  $("#openReplies").children[1].focus({ preventScroll: true });
}
$("#tryPair").onclick = exercise;
$("#summary").onclick = () =>
  save("showback-summary", {
    schema: "showback-summary/1",
    source: desk.example
      ? "authored demonstration"
      : desk.mode === "practice"
        ? "text practice"
        : "clip review",
    ...aggregate(desk.rows, desk.replies),
    scope:
      "File counts only. People, understanding and the independence of responses are unverified. No approval.",
  });
const form = $("#compose");
function details() {
  const d = Object.fromEntries(new FormData(form));
  return check({ ...d, room: d.room.toUpperCase(), title: d.title.trim() });
}
function preview() {
  try {
    text("#previewCopy", speak(details()));
  } catch {
    text(
      "#previewCopy",
      "Use a short title with letters, spaces, apostrophes or hyphens. Fill every field to preview the public copy.",
    );
  }
}
function source() {
  const api = $("#source").value === "api";
  $("#apiPanel").hidden = !api;
  $("#localPanel").hidden = api;
  $("#consent").checked = false;
  text("#start", api ? "Send to Sign-Speak" : "Open for review");
  text(
    "#consentText",
    api
      ? "I have permission to send this public text and generated video to Sign-Speak and to use account credits."
      : "I may review and share this clip privately. It contains no sensitive information.",
  );
  text(
    "#available",
    connected
      ? "Local bridge detected. The service will check model and avatar access before creating a job."
      : "Live mode requires the local server and a Sign-Speak API key. Download the source, follow README.md and open the loopback address. This page never asks you to paste a key.",
  );
  $("#start").disabled = api && !connected;
}
$("#source").onchange = source;
form.oninput = preview;
function showForm(revise) {
  form.reset();
  text("#compose .problem", "");
  $("#clip").pause();
  text("#cTitle", revise ? "Revise the notice" : "New notice");
  if (revise)
    for (const [k, v] of Object.entries(desk.facts))
      form.elements.namedItem(k).value = v;
  if (revise && desk.mode === "api") $("#source").value = "api";
  source();
  preview();
  $("#create").showModal();
  $("#event").focus();
}
$("#new").onclick = () => showForm(false);
$("#revise").onclick = () => showForm(true);
$("#create").onclose = () => {
  form.reset();
  text("#previewCopy", "");
};
form.onsubmit = async (e) => {
  e.preventDefault();
  try {
    const facts = details();
    if (!$("#consent").checked) throw Error("Permission required.");
    if ($("#source").value === "api") {
      if (!connected) throw Error("Start the local bridge.");
      $("#create").close();
      runRemote(facts, open);
      return;
    }
    const reading = form.elements.namedItem("reading").value.trim();
    const file = $("#file").files[0];
    if (!file)
      throw Error(
        "Attach a signed MP4 to start a new copy. Revising never reuses an old video.",
      );
    const segments = reading ? [{ text: reading, start: null, end: null }] : [];
    $("#start").disabled = true;
    await open({ facts, mode: "local", segments, file });
    $("#create").close();
    scrollTo(0, 0);
  } catch (error) {
    text("#compose .problem", error.message);
  } finally {
    $("#start").disabled = $("#source").value === "api" && !connected;
  }
};
await demo(0);
if (location.hash === "#compare") {
  await document.fonts.ready;
  exercise();
}
connected = await hasBridge();
