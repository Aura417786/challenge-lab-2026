import { execute, handoff, pair, priority, tally } from "./queue.mjs";
import { reopen, scan } from "./queue-scan.mjs";

const $ = (id) => document.getElementById(id);
const labels = {
  "timing hold": "On hold",
  "check words": "Check lines",
  "listen to word": "Check word",
  "timing edit": "Time edit",
  incomplete: "Review",
  listen: "Listen",
};
const plan = {
  hold: "Timing uncertain",
  offset: "Clock shift",
  cut: "One cut",
  drift: "Clock drift",
  aligned: "Timing fits",
};
const count = (n, name) => n + " " + name + (n === 1 ? "" : "s");
const fmt = (n) => String(n).padStart(2, "0");
const set = (el, s) => {
  if (el.textContent !== s) el.textContent = s;
};
function diagnosis(row) {
  if (row.error) return ["Check files", row.error, "alert"];
  const r = row.result;
  if (!r)
    return row.state === "running"
      ? ["Working", row.progress || "Opening…", "busy"]
      : ["Waiting", "Ready to check", "next"];
  const items = [plan[r.kind]];
  if (r.kind === "hold") items.push("Word check withheld");
  else {
    if (r.pairs) items.push(count(r.pairs, "swap"));
    if (r.flag || r.pins) {
      const nums = [...r.indices, ...r.pinned].sort((a, b) => a - b);
      items.push(
        (nums.length > 1 ? "Cues " : "Cue ") +
          nums.slice(0, 4).map(fmt).join(", ") +
          (nums.length > 4 ? " +" + (nums.length - 4) : ""),
      );
    }
    if (r.weak) items.push(r.weak + " weak");
    if (r.skip) items.push(r.skip + " skipped");
    if (items.length === 1) items.push(r.checked + " checked");
  }
  return [
    labels[priority(r)],
    items.join(" · "),
    r.kind === "hold"
      ? "alert"
      : r.flag || r.pins
        ? "word"
        : r.kind !== "aligned"
          ? "edit"
          : r.skip || r.weak
            ? "next"
            : "ok",
  ];
}

export function batchStudio({ player, demo, tracks, output, edit }) {
  const modal = $("batch");
  let rows = [],
    nodes = [],
    job = null,
    opening = false;
  const message = (s) => set($("batchMessage"), s);
  function draw() {
    const t = tally(rows);
    const running = !!job;
    const done = t.total - t.pending;
    $("batchView").hidden = t.total === 0;

    $("clearBatch").hidden = running || !t.total;
    $("pauseBatch").hidden = !running || opening;
    $("resumeBatch").hidden = running || !t.pending;
    $("batchSave").disabled = running || !done;
    $("pickBatch").disabled = $("tryBatch").disabled = running;
    $("batchProgress").max = Math.max(1, t.total);
    $("batchProgress").value = done;
    const heading = opening
      ? "Checking file identity"
      : running
        ? "Checking"
        : t.pending
          ? "Paused"
          : "Finished";
    set($("batchState"), heading + " · " + done + " of " + t.total);
    const faults = t.invalid + t.failed;
    set(
      $("batchDetail"),
      t.urgent +
        " priority " +
        (t.urgent === 1 ? "pair" : "pairs") +
        (faults ? " · " + faults + " file issues" : ""),
    );
    rows.forEach((row, i) => {
      const item = nodes[i];
      const [label, sentence, tone] = diagnosis(row);
      item.dataset.tone = tone;
      set(item.querySelector(".batchTag"), label);
      set(item.querySelector(".batchNotes"), sentence);
      const button = item.querySelector("button");
      button.hidden = !row.result;
      button.disabled = running;
    });
  }
  function list(next) {
    rows = next;
    $("batchInfo").open = rows.length === 0;
    message("");
    const container = $("batchList");
    nodes = rows.map((row) => {
      const item = document.createElement("li");
      item.innerHTML =
        '<span class="batchNum"></span><div><bdi></bdi><span class="batchNotes"></span></div><span class="batchTag"></span><button type="button" class="soft">Open</button>';
      set(item.querySelector(".batchNum"), fmt(row.slot));
      set(item.querySelector("bdi"), row.title);
      const button = item.querySelector("button");
      button.setAttribute(
        "aria-label",
        "Open pair " + row.slot + " in editor",
      );
      button.onclick = () => enter(row);
      return item;
    });
    container.replaceChildren(...nodes);
    draw();
  }
  async function enter(row) {
    if (job || !row.result || !modal.open) return;
    const task = new AbortController();
    job = task;
    opening = true;
    message("");
    draw();
    try {
      const { input } = await reopen(row, task.signal);
      if (task.signal.aborted || !modal.open) return;
      modal.close();
      // Re-run the actual editor. Never apply cached changes unprompted.
      await edit(input, !!(row.result.flag || row.result.pins));
    } catch {
      if (modal.open && !task.signal.aborted)
        message("Cannot verify this pair. Select the files again.");
    } finally {
      job = null;
      opening = false;
      draw();
    }
  }
  async function run() {
    if (job || !modal.open || !rows.length) return;
    message("");
    const task = new AbortController();
    job = task;
    draw();
    try {
      await execute(
        rows,
        (row, signal, step) => scan(row, signal, step, player),
        task.signal,
        draw,
      );
    } catch {
      message("The batch stopped. Choose the files again.");
    } finally {
      job = null;
      draw();
    }
  }
  function select(files) {
    if (job || !modal.open || !files.length) return;
    try {
      list(pair(files));
      run();
    } catch (e) {
      message(e.message);
    }
  }
  function samples() {
    if (job || !modal.open) return;
    const tests = [
      ["Studio", "aligned"],
      ["Overdub", "swapped"],
      ["Assembly", "cut"],
      ["Dialogue", "hint"],
      ["Outtakes", "wrong"],
    ];
    select(
      tests.flatMap(([title, key]) => [
        new File([demo], title + ".wav", { type: "audio/wav" }),
        new File([tracks[key]], title + ".srt", {
          type: "application/x-subrip",
        }),
      ]),
    );
  }
  function open(sample = false) {
    player.pause();
    $("files").close();
    if (!modal.open) modal.showModal();
    message("");
    draw();
    if (sample) samples();
  }
  $("openBatch").onclick = $("fromFiles").onclick = () => open();
  $("pickBatch").onclick = () => $("many").click();
  $("many").onchange = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    select(files);
  };
  $("tryBatch").onclick = samples;
  $("pauseBatch").onclick = () => job?.abort();
  $("resumeBatch").onclick = run;
  $("clearBatch").onclick = () => {
    if (!job) list([]);
  };
  $("batchSave").onclick = () => {
    if (job || !rows.length) return;
    output(JSON.stringify(handoff(rows), null, 2), "slipcut-list.json");
  };
  modal.addEventListener("close", () => {
    if (!modal.open) job?.abort();
  });
  return { open };
}
