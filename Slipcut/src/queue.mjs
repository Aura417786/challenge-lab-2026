// A batch is only an in-memory list of handles and small diagnostic records.
// Never trust a name as a file identity. Reopen verifies the byte fingerprint.
const MiB = 1024 * 1024;
const media = /^(wav|mp3|m4a|mp4|ogg|opus|webm|flac)$/i;
const labels = /^(srt|vtt)$/i;
const ok = (v, m = "Incomplete review result.") => {
  if (!v) throw Error(m);
};
export function pair(input) {
  const files = Array.from(input);
  ok(
    files.length > 0 && files.length <= 24,
    "Select 1 to 24 files for a batch.",
  );
  const groups = new Map();
  let total = 0;
  for (const f of files) {
    const name = f?.name;
    ok(
      typeof name === "string" &&
        name.length <= 255 &&
        !/[\p{Cc}\p{Cf}\\/]/u.test(name),
      "Use simple file names without paths or invisible characters.",
    );
    const cut = name.lastIndexOf(".");
    ok(
      cut > 0 && name.slice(0, cut).trim() && cut < name.length - 1,
      "Each file needs a name and extension.",
    );
    const stem = name.slice(0, cut).normalize("NFC");
    const key = stem.toLowerCase(),
      ext = name.slice(cut + 1);
    const kind = labels.test(ext)
      ? "captions"
      : media.test(ext)
        ? "media"
        : "unknown";
    ok(
      Number.isSafeInteger(f.size) &&
        f.size >= 0 &&
        f.size <= (kind === "captions" ? 1 : 45) * MiB,
      "Keep audio under 45 MiB and captions under 1 MiB.",
    );
    total += f.size;
    ok(total <= 200 * MiB, "Choose up to 200 MiB at a time.");
    if (!groups.has(key))
      groups.set(key, { stem, media: [], captions: [], unknown: [] });
    groups.get(key)[kind].push(f);
  }
  const rows = Array.from(groups.values()).map(
    ({ stem, media, captions, unknown }, i) => {
      const error = unknown.length
        ? "Unsupported file type."
        : media.length > 1 || captions.length > 1
          ? "Multiple matches. Rename files."
          : !captions.length
            ? "Missing captions."
            : !media.length
              ? "Missing audio."
              : media[0].size * captions[0].size === 0
                ? "Empty file."
                : "";
      const base = { slot: i + 1, title: stem };
      if (error) return { ...base, error, state: "invalid" };
      return {
        ...base,
        media: media[0],
        captions: captions[0],
        state: "waiting",
      };
    },
  );
  ok(
    rows.filter((r) => r.state === "waiting").length <= 12,
    "Select up to twelve matching pairs.",
  );
  return rows;
}

export function priority(r) {
  if (r.kind === "hold") return "timing hold";
  if (r.flag) return "check words";
  if (r.pins) return "listen to word";
  if (r.kind !== "aligned") return "timing edit";
  if (r.weak || r.skip) return "incomplete";
  return "listen";
}
const timing = ["hold", "offset", "cut", "aligned", "drift"];
const valid = (n) => Number.isSafeInteger(n) && n >= 0;
export function safe(raw) {
  const {
    kind,
    lines,
    seconds,
    flag,
    pairs,
    skip,
    checked,
    ms,
    retries,
    weak,
    indices,
    pins = 0,
    pinned = [],
  } = raw;
  ok(
    timing.includes(kind) &&
      [lines, flag, pairs, skip, checked, ms, retries, weak, pins].every(
        valid,
      ),
  );
  ok(
    lines > 0 &&
      lines <= 600 &&
      flag + pins <= checked &&
      pairs * 2 <= flag &&
      checked + skip === lines &&
      weak <= lines,
  );
  ok(Number.isFinite(seconds) && seconds > 0 && seconds <= 600);
  ok(
    Array.isArray(indices) &&
      indices.length === flag &&
      indices.every((v) => valid(v) && v > 0 && v <= lines) &&
      new Set(indices).size === indices.length,
  );
  ok(
    Array.isArray(pinned) &&
      pinned.length === pins &&
      pinned.every(
        (i) => valid(i) && i > 0 && i <= lines && !indices.includes(i),
      ) &&
      new Set(pinned).size === pins,
  );
  return {
    kind,
    lines,
    seconds,
    flag,
    pairs,
    skip,
    checked,
    ms,
    retries,
    weak,
    indices: [...indices],
    pins,
    pinned: [...pinned],
  };
}
export function handoff(rows) {
  const queue = rows.map(({ state, result, slot }) => {
    ok(
      valid(slot) &&
        ["invalid", "waiting", "running", "done", "failed"].includes(state),
    );
    return state === "done"
      ? { slot, state, ...safe(result), review: priority(result) }
      : { slot, state };
  });
  return {
    schema: "slipcut-listening-list/1",
    queue,
    note: "Local file order. Match by slot. No file names or content. Every pair still needs a listen.",
  };
}
export function tally(rows) {
  const sum = {
    total: rows.length,
    pending: 0,
    done: 0,
    invalid: 0,
    failed: 0,
    urgent: 0,
  };
  for (const r of rows) {
    if (r.state === "waiting" || r.state === "running") sum.pending++;
    else if (r.state === "done") {
      sum.done++;
      if (r.result.kind === "hold" || r.result.flag || r.result.pins)
        sum.urgent++;
    } else if (r.state === "invalid") sum.invalid++;
    else if (r.state === "failed") sum.failed++;
  }
  return sum;
}
export class IntakeError extends Error {}
const locks = new WeakSet();
export async function execute(rows, inspect, signal, update = () => {}) {
  ok(!locks.has(rows), "A batch is already running.");
  locks.add(rows);
  try {
    for (const row of rows) {
      if (signal.aborted) break;
      if (row.state !== "waiting") continue;
      row.state = "running";
      const stage = (text) => {
        if (row.state !== "running" || signal.aborted) return;
        row.progress = text;
        update(row);
      };
      try {
        stage("Reading the files");
        const raw = await inspect(row, signal, stage);
        if (!signal.aborted) {
          ok(
            typeof raw.digest === "string" &&
              /^[0-9a-f]{64}$/.test(raw.digest),
          );
          row.result = Object.freeze({ ...safe(raw), digest: raw.digest });
          Object.freeze(row.result.indices);
          Object.freeze(row.result.pinned);
          row.state = "done";
        }
      } catch (e) {
        if (!signal.aborted) {
          row.error =
            e instanceof IntakeError
              ? e.message
              : "Analysis failed. Check this pair separately.";
          row.state = "failed";
        }
      } finally {
        delete row.progress;
        if (row.state === "running") row.state = "waiting";
        update(row);
      }
    }
  } finally {
    locks.delete(rows);
  }
}
