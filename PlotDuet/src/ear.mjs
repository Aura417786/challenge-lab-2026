// Six short listening tasks from a replayable set. Keep the scored items
// independent of the chart on the main page, including imported data.
import { parseSeries, events } from "./curves.mjs";
import { render } from "./sound.mjs";
const names = ["Pure tone", "Reed"];
function series(a, b) {
  return parseSeries(
    ["Beat,Pure tone,Reed", ...a.map((x, i) => [i, x, b[i]].join(","))].join(
      "\n",
    ),
  );
}
function item(skill, answer, flip, variant, random) {
  let left, right, prompt, options, explanation, hint;
  if (skill === "finish") {
    prompt = "Which voice ends higher?";
    hint = "Compare the two pitches just before the clip ends.";
    options = names;
    const lead = variant ? [7, 6, 4, 3, 5, 8, 9] : [2, 3, 5, 7, 6, 8, 8];
    const low = variant ? [4, 5, 6, 7, 4, 3, 2] : [8, 7, 6, 4, 5, 4, 3];
    [left, right] = answer ? [low, lead] : [lead, low];
    explanation =
      names[answer] +
      " finishes at " +
      lead.at(-1) +
      ". " +
      names[1 - answer] +
      " ends at " +
      low.at(-1) +
      ". The higher value has the higher pitch in both channels.";
  } else if (skill === "turns") {
    prompt = "How many times does the lead change?";
    hint = "A high bell marks a reversal. A lower tap marks a touch.";
    options = ["None", "Once", "Twice"];
    const patterns = [
      [
        [9, 8, 6, 5, 6, 7, 8],
        [1, 2, 4, 5, 3, 4, 3],
      ],
      [
        [9, 8, 6, 4, 3, 4, 2],
        [2, 3, 4, 6, 7, 6, 8],
      ],
      [
        [9, 7, 4, 2, 4, 7, 9],
        [2, 4, 6, 8, 6, 4, 2],
      ],
    ];
    [left, right] = patterns[answer];
    if (flip) [left, right] = [right, left];
    const leader = names[flip ? 1 : 0];
    explanation =
      answer === 0
        ? leader +
          " leads, touches the other line at beat 3, then pulls away again. A tie does not transfer the lead."
        : answer === 1
          ? leader +
            " starts above the other voice. The order reverses halfway between beats 2 and 3, then holds."
          : leader +
            " loses the lead between beats 1 and 2 and recovers it between beats 4 and 5.";
  } else if (skill === "gap") {
    prompt = "Which voice goes quiet in the middle?";
    hint = "Listen for the instrument that drops out and returns.";
    options = names;
    const gap = variant ? [9, 8, 7, null, 8, 7, 9] : [1, 2, 3, null, 2, 3, 1];
    const stable = variant ? [2, 3, 1, 2, 4, 3, 2] : [8, 6, 8, 7, 8, 6, 8];
    [left, right] = answer ? [stable, gap] : [gap, stable];
    explanation =
      names[answer] +
      " has no value at beat 3. The sound stops after beat 2 and returns at beat 4. The silence represents missing information.";
  } else throw Error("Unknown task.");
  // A shared change to both voices varies each contour without ever
  // changing their difference. Keep the closing observations intact.
  for (let i = 0; i < 6; i++) {
    const step = Math.floor(3 * random()) - 1;
    if (left[i] !== null) left[i] += step;
    if (right[i] !== null) right[i] += step;
  }
  const chart = series(left, right);
  const audio = { duration: 3.6, markers: skill === "turns", rate: 24000 };
  return { skill, chart, prompt, hint, options, answer, explanation, audio };
}

export function setFromHash(hash) {
  const m = /^#ear=(0|[1-9][0-9]{0,9})$/.exec(hash);
  return m && Number(m[1]) <= 0xffffffff ? Number(m[1]) : null;
}
export function deck(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Invalid lesson number.");
  let s = seed;
  const random = () =>
    (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const bit = () => Number(random() >= 0.5);
  const flip = bit(),
    a = bit(),
    b = bit(),
    c = Math.floor(3 * random()),
    d = (c + 1 + bit()) % 3;
  const seq = [
    item("finish", a, false, flip, random),
    item("turns", c, bit(), 0, random),
    item("gap", b, false, bit(), random),
    item("turns", d, bit(), 0, random),
    item("finish", 1 - a, false, 1 - flip, random),
    item("gap", 1 - b, false, bit(), random),
  ];
  return seq;
}

export function choose(q, index, plays, mono) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= q.options.length ||
    !Number.isSafeInteger(plays) ||
    plays < 1 ||
    typeof mono !== "boolean"
  )
    throw Error("Play the whole signal before answering.");
  return {
    skill: q.skill,
    answer: q.options[q.answer],
    choice: q.options[index],
    correct: index === q.answer,
    plays,
    mono,
    values: q.chart.rows.map((r) => r.slice()),
    turns: events(q.chart)
      .filter((e) => e.kind === "cross")
      .map((e) => e.x),
  };
}

export function summarize(seed, results) {
  const tasks = deck(seed);
  if (results.length !== tasks.length) throw Error("Complete all six items.");
  const trials = tasks.map((q, i) => {
    const r = results[i];
    const rec = choose(q, q.options.indexOf(r.choice), r.plays, r.mono);
    if (
      rec.skill !== r.skill ||
      rec.answer !== r.answer ||
      JSON.stringify(rec.values) !== JSON.stringify(r.values) ||
      rec.correct !== r.correct
    )
      throw Error("Answers belong to a different set.");
    return rec;
  });
  return {
    version: "plotduet-listen-1",
    seed,
    correct: trials.filter((t) => t.correct).length,
    trials,
  };
}

export function cues(i, mono = false) {
  if (i !== 0 && i !== 1) throw Error("Select one of the two voices.");
  const both = [4, 4, 4, 4, 4, 4, 4];
  return render(series(both, both), {
    duration: 0.78,
    markers: false,
    channels: [i === 0, i === 1],
    mono,
  });
}
