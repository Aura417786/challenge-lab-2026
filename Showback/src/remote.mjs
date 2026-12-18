import { $, text, save, showLog } from "./common.mjs";
const local = location.origin === "http://127.0.0.1:4318";
let busy = false,
  paused = false,
  timer,
  ref,
  state,
  accept,
  num,
  stop = false,
  notice;
async function bridge(msg) {
  if (!local) throw Error("Run the bridge on your computer.");
  const res = await fetch("/local/bridge", {
    method: "POST",
    headers: { "X-Showback": "1", "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(msg),
    signal: AbortSignal.timeout(42000),
  });
  if (res.ok && msg.op === "media") return await res.blob();
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Bridge unavailable.");
  return data;
}
export async function hasBridge() {
  if (!local) return false;
  try {
    return (await bridge({ op: "status" })).available === true;
  } catch {
    return false;
  }
}
const stageLabel = {
  models: "Checking model access",
  avatars: "Checking avatar access",
  "slg-submit": "Start sign generation",
  "slg-read": "Wait for the signed draft",
  video: "Check video from provider storage",
  "slr-submit": "Send the generated clip with no answer hint",
  "slr-read": "Wait for the IRIS 5 reading",
  done: "Review the signed draft",
};
function draw() {
  text("#step", stageLabel[state?.stage] || "Connecting to the local bridge");
  showLog($("#history"), state);
  $("#history").scrollTop = $("#history").scrollHeight;
  const running = !state || state.state === "working";
  text(
    "#workTitle",
    running
      ? paused
        ? "Polling paused"
        : "Draft in progress"
      : state.state === "complete"
        ? "Reading received"
        : "Work " + state.state,
  );
  $("#pause").hidden = !running;
  $("#cancel").hidden = !running || stop;
  $("#pause").disabled = busy;
  $("#cancel").disabled = busy;
  $("#closeTask").disabled = busy || (running && !paused);
  text("#pause", paused ? "Resume" : "Pause polling");
  text(
    "#connection",
    [
      (state?.code || "").replaceAll("_", " "),
      state?.waitMs
        ? "Next check in at least " + Math.ceil(state.waitMs / 1000) + " s."
        : "",
      paused ? "Paused here. Remote processing may continue." : "",
    ]
      .filter(Boolean)
      .join(" · "),
  );
}
async function advance(op) {
  if (busy) return;
  clearTimeout(timer);
  busy = true;
  draw();
  try {
    state = await bridge(
      op === "start" ? { ref, op, facts: notice, consent: true } : { ref, op },
    );
    if (state.state === "complete") {
      const file = await bridge({ ref, op: "media" });
      await accept({
        facts: notice,
        segments: state.segments,
        file,
        mode: "api",
        log: state,
      });
      $("#remote").close();
      await bridge({ op: "forget", ref }).catch(() => {});
      return;
    }
    if (state.state === "working") {
      num++;
      if (num >= 55 || state.waitMs > 120000) paused = true;
      if (!paused)
        timer = setTimeout(() => advance("step"), Math.max(state.waitMs, 360));
    }
  } catch (error) {
    paused = true;
    draw();
    text(
      "#connection",
      "Stopped here. " +
        error.message +
        " Check the remote dashboard before starting a new job.",
    );
    return;
  } finally {
    busy = false;
    $("#pause").disabled = false;
    $("#cancel").disabled = false;
    $("#closeTask").disabled = false;
    $("#receipt").disabled = !state;
  }
  draw();
}
$("#pause").onclick = () => {
  paused = !paused;
  clearTimeout(timer);
  if (!paused) {
    num = 0;
    advance(state ? "step" : "start");
  } else draw();
};
$("#cancel").onclick = () => {
  if (!state) return;
  stop = true;
  paused = false;
  num = 0;
  advance("cancel");
};
$("#receipt").onclick = () => save("showback-request-log", state);
$("#remote").oncancel = (e) => e.preventDefault();
$("#closeTask").onclick = async () => {
  if ((!paused && (!state || state.state === "working")) || busy) return;
  clearTimeout(timer);
  $("#remote").close();
  await bridge({ op: "forget", ref }).catch(() => {});
};
export function runRemote(facts, receive) {
  notice = facts;
  ref = crypto.randomUUID();
  state = null;
  accept = receive;
  num = 0;
  paused = false;
  stop = false;
  busy = false;
  $("#receipt").disabled = true;
  $("#remote").showModal();
  advance("start");
}
