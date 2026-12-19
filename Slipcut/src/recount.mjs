// Independent, audio-free recount of the frozen test packet. A cell is
// one original time window, including abstentions. A pair spans two cells.
const check = (v) => {
  if (!v) throw Error("Unexpected evaluation packet.");
};
const requireIndex = (v, n) => {
  check(Number.isInteger(v) && v >= 0 && v < n);
};
export const trials = {
  swap: {
    name: "Swapped lines",
    line: ["swap", "noiseSwap"],
    goal: "Exchange whole captions in length-matched pairs within a reader. A warning finds a mismatch. A link also needs the right partner.",
  },
  original: {
    name: "Unchanged",
    line: ["original", "noise"],
    spot: "text",
    goal: "Every caption belongs to its original recording. Count both kinds of false alarm. Keep every unassessed item.",
  },
  word: {
    name: "One changed word",
    spot: "uniform",
    goal: "Each clip has one new word of similar length, chosen before scoring. A hit must mark the exact word that changed.",
  },
  center: {
    name: "Middle word",
    spot: "word",
    goal: "Change the middle word at a fixed position. Count the pointer only if it found the exact index.",
  },
  fragment: {
    name: "Crossed endings",
    line: ["fragment", "noiseFragment"],
    goal: "Exchange only the endings. Choose each cut point independently. A full swap is an unsafe suggestion. Some short phrases may repeat.",
  },
  orphan: {
    name: "Partner missing",
    line: ["orphan", "noiseOrphan"],
    goal: "Swap captions but keep real partners in different comparison sets. A warning helps. Any proposed exchange is wrong.",
  },
};
export const tones = {
  swap: ["Right link", "Flag only", "Miss", "Wrong link", "Skipped"],
  original: ["No hint", "Line flag", "Word hint", "Mismatch", "Skipped"],
  word: ["Found word", "Line flag", "No hint", "Wrong word", "Skipped"],
  fragment: ["Flag only", "Other", "No flag", "False link", "Skipped"],
};
export function inspect(row, packet, key, noise) {
  const spec = trials[key];
  check(spec && (noise === true || noise === false));
  const part = Number(noise),
    base = row[2];
  check(base.length === 12);
  const frames = spec.line
    ? row[4][packet.order.indexOf(spec.line[part])]
    : null;
  const tokens = spec.spot
    ? row[3][packet.spots.indexOf((noise ? "noise-" : "clean-") + spec.spot)]
    : null;
  if (spec.line) check(frames?.length === 12);
  if (spec.spot) check(tokens?.length === 12);
  return base.map(([samples], i) => {
    check(samples > 0 && Number.isSafeInteger(samples));
    const item = { slot: i + 1, seconds: samples / 16000 };
    if (tokens) {
      const [goal, pin, n, state] = tokens[i];
      check(Number.isInteger(n) && n > 0);
      requireIndex(state, 3);
      if (pin !== -1) {
        requireIndex(pin, n);
        check(state === 0);
      }
      if (key === "original") {
        check(
          frames[i][0] === state &&
            goal === -1 &&
            frames[i][1] === null &&
            frames[i][2] === null,
        );
        return {
          ...item,
          state,
          tone: state === 2 ? 4 : state === 1 ? 1 : pin >= 0 ? 2 : 0,
          pin,
        };
      }
      requireIndex(goal, n);
      return {
        ...item,
        state,
        goal,
        pin,
        tone:
          state === 2
            ? 4
            : state === 1
              ? 1
              : pin === -1
                ? 2
                : pin === goal
                  ? 0
                  : 3,
      };
    }
    const [state, target, proposed] = frames[i];
    requireIndex(state, 3);
    for (const [v, j] of [
      [target, 1],
      [proposed, 2],
    ])
      if (v !== null) {
        requireIndex(v, base.length);
        check(v !== i && frames[v][j] === i);
      }
    check((target !== null) === (key === "swap"));
    if (proposed !== null) check(state === 1);
    const tone =
      state === 2
        ? 4
        : state === 0
          ? 2
          : proposed !== null
            ? proposed === target
              ? 0
              : 3
            : target !== null
              ? 1
              : 0;
    return { ...item, tone, state, target, proposed };
  });
}
export function audit(packet, key, noise) {
  check(
    packet.schema === "slipcut-decisions/2" &&
      packet.split === "test-clean" &&
      packet.rows.length === 40 &&
      Object.hasOwn(trials, key),
  );
  const groups = packet.rows.map((row) => inspect(row, packet, key, noise));
  const counts = [0, 0, 0, 0, 0];
  const clips = groups.flat();
  let flag = 0,
    pin = 0,
    link = 0;
  for (const c of clips) {
    counts[c.tone]++;
    if (c.state === 1) flag++;
    if (c.pin >= 0) pin++;
    if (c.proposed != null) link++;
  }
  const palette =
    key === "center" ? "word" : key === "orphan" ? "fragment" : key;
  return {
    groups,
    counts,
    labels: tones[palette],
    n: clips.length,
    flag,
    pin,
    link,
  };
}
