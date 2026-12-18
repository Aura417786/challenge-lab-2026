import { schedule } from "../src/protocol.mjs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const version =
  "TinyDelta v1. Matched changes, randomized block order, 12 generated sheets.";
function parse(input, index, seen) {
  function insist(ok) {
    if (!ok)
      throw Error(
        "Unusable or repeated record " +
          (index + 1) +
          ". No record was silently removed.",
      );
  }
  const { seed, protocol, entries } = input;
  insist(
    protocol === version &&
      Number.isInteger(seed) &&
      seed >= 0 &&
      seed <= 4294967295 &&
      !seen.has(seed),
  );
  seen.add(seed);
  insist(Array.isArray(entries) && entries.length === 12);
  const plan = schedule(seed);
  entries.forEach((e, i) => {
    const q = plan[i];
    insist(
      e.sample === i + 1 &&
        e.block === q.block + 1 &&
        e.kind === q.kind &&
        e.changed === q.changed &&
        e.assisted === q.assisted,
    );
    insist(
      typeof e.choiceChanged === "boolean" &&
        e.correct === (e.changed === e.choiceChanged),
    );
    insist(
      Number.isSafeInteger(e.ms) && e.ms >= 120 && typeof e.away === "boolean",
    );
    insist(
      e.assisted
        ? ["change", "repeat", "review"].includes(e.advice)
        : e.advice === null,
    );
  });
  function stats(assist) {
    const data = entries.filter((r) => r.assisted === assist);
    const times = data.map((e) => e.ms).sort((a, b) => a - b);
    return {
      missed: data.filter((e) => e.changed && !e.choiceChanged).length,
      falseAlarms: data.filter((e) => !e.changed && e.choiceChanged).length,
      medianMs: (times[2] + times[3]) / 2,
    };
  }
  return {
    first: entries[0].assisted,
    away: entries.some((e) => e.away),
    manual: stats(false),
    assisted: stats(true),
  };
}
function mean(vec) {
  return vec.reduce((a, b) => a + b, 0) / vec.length;
}
function round(x) {
  return +x.toFixed(3);
}
function interval(v) {
  if (v.length < 8) return null;
  let state = 420127;
  const data = v.slice().sort((x, y) => x - y);
  const samples = Array.from({ length: 5000 }, () => {
    let sum = 0;
    for (let i = 0; i < v.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      sum += data[Math.floor((v.length * state) / 4294967296)];
    }
    return sum / v.length;
  }).sort((x, y) => x - y);
  return [round(samples[124]), round(samples[4874])];
}
function summary(subjects) {
  if (!subjects.length) return null;
  const differences = {};
  for (const key of ["missed", "falseAlarms", "medianMs"]) {
    const v = subjects.map((s) => s.assisted[key] - s.manual[key]);
    const arm = (name) => round(mean(subjects.map((s) => s[name][key])));
    differences[key] = {
      manual: arm("manual"),
      assisted: arm("assisted"),
      mean: round(mean(v)),
      interval: interval(v),
      events: {
        fewer: v.filter((x) => x < 0).length,
        tied: v.filter((x) => x === 0).length,
        more: v.filter((x) => x > 0).length,
      },
    };
  }
  return { n: subjects.length, differences };
}
export function cohort(raw) {
  if (!raw.length)
    throw Error("Pass one trial JSON per consenting participant.");
  const seen = new Set();
  const sessions = raw.map((r, i) => parse(r, i, seen));
  const clean = sessions.filter((s) => !s.away);
  const first = sessions.filter((s) => s.first);
  return {
    assumption:
      "One genuine, independent, first run per participant. The program cannot check that assumption or consent.",
    sign: "With assistance minus manual. Fewer missed edits out of three is the primary endpoint. False alarms out of three and median time in ms are secondary.",
    method:
      "Exploratory 95% percentile intervals resample participants 5,000 times. Intervals are suppressed below eight participants and may be degenerate for tied data. Descriptive only.",
    completed: sessions.length,
    uninterrupted: clean.length,
    all: summary(sessions),
    clean: summary(clean),
    order: {
      assistedFirst: summary(first),
      manualFirst: summary(sessions.filter((s) => !s.first)),
    },
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const data = process.argv
    .slice(2)
    .map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(cohort(data), null, 2));
}
