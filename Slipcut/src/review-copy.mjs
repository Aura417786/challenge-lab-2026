// Timing proposals remain immutable. Only an explicit, human-selected set
// of reciprocal exchanges can produce an additional subtitle file.
import { validate, parse, serialize } from "./captions.mjs";
const ensure = (t) => {
  if (!t) throw Error("Review the current captions before making a copy.");
};
const reasons = [
  "format",
  "duration",
  "language",
  "length",
  "window",
  "weak",
  "quiet",
  "crowded",
];
const validIndex = (i, n) => Number.isSafeInteger(i) && i >= 0 && i < n;
const keys = (v, s) => Object.keys(v).sort().join(",") === s;

// Only English words seen by the letter model take part in indexing.
// Preserve punctuation, apostrophes, case and line breaks for display.
export function tokenSpan(text, index) {
  const all = Array.from(text.matchAll(/[A-Za-z'’]+/g));
  ensure(
    validIndex(index, all.length) && all.every((m) => /[A-Za-z]/.test(m[0])),
  );
  const match = all[index];
  return [match.index, match.index + match[0].length];
}
export function listeningSpan(cues, i, pin) {
  ensure(validIndex(i, cues.length));
  const cue = cues[i];
  ensure(
    pin &&
      keys(pin, "end,index,start") &&
      validIndex(pin.start, 1000) &&
      validIndex(pin.end, 1000) &&
      pin.start <= pin.end,
  );
  const [a, b] = tokenSpan(cue.text, pin.index);
  // Same 140 ms pad and half-gap boundary as lineWindow. Each frame is
  // 25 ms with a 20 ms step. Play context without crossing the cue.
  const offset = Math.max(
    0,
    i ? (cues[i - 1].end + cue.start) / 2 : 0,
    cue.start - 140,
  );
  const right = Math.min(
    cue.end + 140,
    i + 1 < cues.length ? (cues[i + 1].start + cue.end) / 2 : Infinity,
  );
  const t = offset + 20 * pin.start,
    u = offset + 20 * pin.end + 25;
  ensure(u <= right + 1);
  const start = Math.max(cue.start, Math.floor(t - 300));
  const end = Math.min(cue.end, Math.ceil(u + 320));
  ensure(start < end);
  return { a, b, start, end };
}
const copy = (lines) =>
  lines.map(({ start, end, text }) => ({ start, end, text }));
const harden = (lines) =>
  Object.freeze(
    lines.map((x) =>
      Object.freeze(
        x.pin ? { ...x, pin: Object.freeze({ ...x.pin }) } : { ...x },
      ),
    ),
  );
export function checkpoint(cues, raw) {
  const { rows, mode, ms } = raw;
  ensure(
    keys(raw, "mode,ms,rows") &&
      Array.isArray(rows) &&
      rows.length === cues.length &&
      rows.length > 0 &&
      rows.length <= 600,
  );
  ensure(
    ["js", "simd"].includes(mode) &&
      Number.isSafeInteger(ms) &&
      ms >= 0 &&
      ms <= 3600000,
  );
  rows.forEach((d, i) => {
    const j = d.partner;
    if (d.state === "skip") {
      ensure(
        keys(d, "partner,reason,state") &&
          reasons.includes(d.reason) &&
          j === null,
      );
      return;
    }
    ensure(
      keys(
        d,
        d.pin
          ? "hits,letters,partner,pin,state"
          : "hits,letters,partner,state",
      ) && ["flag", "clear"].includes(d.state),
    );
    ensure(
      validIndex(d.letters, 271) &&
        d.letters > 0 &&
        validIndex(d.hits, d.letters + 1),
    );
    if (d.pin) {
      ensure(d.state === "clear" && j === null);
      listeningSpan(cues, i, d.pin);
    }
    if (j !== null)
      ensure(
        d.state === "flag" &&
          validIndex(j, rows.length) &&
          j !== i &&
          rows[j].partner === i,
      );
  });
  return Object.freeze({
    source: harden(copy(cues)),
    rows: harden(rows),
    mode,
    ms,
  });
}
export function same(record, current) {
  return (
    record.source.length === current.length &&
    record.source.every(
      ({ start, end, text }, i) =>
        start === current[i].start &&
        end === current[i].end &&
        text === current[i].text,
    )
  );
}
export function groups(record) {
  const pages = [[], [], [], [], []];
  record.rows.forEach(({ state, partner, pin }, i) => {
    if (partner !== null) {
      if (i < partner) pages[0].push([i, partner]);
    } else
      pages[state === "flag" ? 1 : pin ? 2 : state === "skip" ? 3 : 4].push([
        i,
      ]);
  });
  return pages.flat();
}
export function report(record) {
  const { rows, mode, ms } = record;
  const count = (s) => rows.filter((d) => d.state === s).length;
  return {
    mode,
    ms,
    checked: rows.length - count("skip"),
    flag: count("flag"),
    pins: rows.filter((d) => d.pin).length,
    skip: count("skip"),
    pairs: rows.filter((r) => r.partner !== null).length / 2,
  };
}
export function audition(record, ids, edits = new Map()) {
  const out = copy(record.source);
  ensure(Array.isArray(ids) && new Set(ids).size === ids.length);
  for (const i of ids) {
    ensure(validIndex(i, out.length));
    const j = record.rows[i].partner;
    ensure(j !== null && i < j);
    [out[i].text, out[j].text] = [out[j].text, out[i].text];
  }

  ensure(edits instanceof Map);
  for (const [i, word] of edits) {
    ensure(validIndex(i, out.length));
    const pin = record.rows[i].pin;
    ensure(
      pin &&
        typeof word === "string" &&
        word.length <= 60 &&
        /^[A-Za-z]+(?:['’][A-Za-z]+)*$/.test(word),
    );
    const old = out[i].text;
    const [start, end] = tokenSpan(old, pin.index);
    ensure(old.slice(start, end) !== word);
    out[i].text = old.slice(0, start) + word + old.slice(end);
  }
  return out;
}
export function exportCopy(
  record,
  cues,
  ids,
  accepted,
  duration,
  edits = new Map(),
) {
  ensure(
    accepted === true &&
      same(record, cues) &&
      (ids.length > 0 || edits.size > 0),
  );
  const alternate = audition(record, ids, edits);
  ensure(validate(alternate, duration).ok);
  const raw = serialize(alternate, "srt");
  ensure(same({ source: alternate }, parse(raw)));
  return raw;
}
