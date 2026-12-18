import { days, validateReply } from "./schema.mjs";
/** Built on its own. The offline reader never includes source facts or the organizer app. */
const $ = (id) => document.getElementById(id);
const { ref, reading, mp4 } = JSON.parse($("envelope").textContent);
if (!/^[a-f0-9]{64}$/.test(ref)) throw Error("Bad invitation");
$("version").textContent = "Copy " + ref.slice(0, 9);
for (const day of days) $("day").add(new Option(day, day));
if (mp4) {
  $("v").src = "data:video/mp4;base64," + mp4;
  $("media").hidden = false;
  $("speed").onchange = () => {
    $("v").playbackRate = Number($("speed").value);
  };
  $("again").onclick = () => {
    $("v").currentTime = 0;
    $("v")
      .play()
      .catch(() => {});
  };
  $("v").onerror = () => {
    $("warn").textContent =
      "Cannot play this MP4. Try a compatible browser, or ask the organizer to send another format.";
  };
} else {
  $("demo").hidden = false;
  $("info").textContent =
    "Use the practice text to try the form. The original answers are withheld.";
  $("sample").textContent = reading;
}
$("room").oninput = () => {
  $("room").value = $("room").value.toUpperCase();
};
$("reply").onsubmit = (e) => {
  e.preventDefault();
  try {
    const { note, decision, ...answers } = Object.fromEntries(
      new FormData(e.target),
    );
    const msg = validateReply(
      { schema: "showback/1", ref, answers, decision, note: note.trim() },
      ref,
    );
    const file = URL.createObjectURL(
      new Blob([JSON.stringify(msg, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.download = "reading-" + ref.slice(0, 9) + ".json";
    a.href = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(file), 8000);
    $("warn").textContent =
      "Download requested. Return the JSON file privately. No message was sent.";
  } catch (error) {
    $("warn").textContent = error.message;
  }
};
