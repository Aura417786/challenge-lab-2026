// Counterbalance the block order. Keep difficulty and change prevalence fixed.
function rng(seed) {
  let x = seed >>> 0;
  return (n) => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    let v = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
    v = Math.imul(v ^ (v >>> 15), 0x735a2d97);
    return Math.floor((n * ((v ^ (v >>> 15)) >>> 0)) / 4294967296);
  };
}
function shuffle(a, draw) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function schedule(session) {
  const r = rng(session);
  const first = !!r(2);
  const visits = shuffle([4, 5, 6, 7, 8, 9, 10, 11], r);
  return [first, !first].flatMap((assisted, block) => {
    const set = ["sign", "dot", "square", "sign", "dot", "square"].map(
      (kind, i) => {
        const seed = r(1e9);
        return {
          assisted,
          block,
          kind,
          seed,
          changed: i < 3,
          target: 1 + r(14),
          reverse: !!r(2),
          camera: visits[i % 3] / 2,
        };
      },
    );
    return shuffle(set, r);
  });
}
export function summarize(rows) {
  return [false, true].map((assisted) => {
    const set = rows.filter((t) => t.assisted === assisted);
    const seconds = set.map((t) => t.ms / 1000).sort((a, b) => a - b);
    const n = set.length;
    const median = n ? (seconds[(n - 1) >> 1] + seconds[n >> 1]) / 2 : 0;
    return {
      assisted,
      n,
      correct: set.filter((t) => t.correct).length,
      missed: set.filter((t) => t.changed && !t.correct).length,
      falseAlarm: set.filter((t) => !t.changed && !t.correct).length,
      totalSeconds: +seconds.reduce((a, b) => a + b, 0).toFixed(2),
      medianSeconds: +median.toFixed(2),
      interrupted: set.filter((t) => t.away).length,
    };
  });
}
export function values(seed) {
  const draw = rng(seed);
  return Array.from({ length: 16 }, () => [
    draw(80) + 10,
    draw(8) + 1,
    draw(8) + 1,
  ]);
}
