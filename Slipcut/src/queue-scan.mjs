// Process one pair at a time. The user keeps the active editor until they
// deliberately open a verified row. No queued result contains a clip.
import { parse } from "./captions.mjs";
import { coordinate, fingerprint } from "./session.mjs";
import { executor } from "./executor.mjs";
import { downmix } from "./features.mjs";
import { apply } from "./engine.mjs";
import { analyze } from "./word-client.mjs";
import { report } from "./review-copy.mjs";
import { IntakeError } from "./queue.mjs";

const check = (signal) => {
  if (signal.aborted) throw new IntakeError("Stopped.");
};

export async function reopen(row, signal) {
  check(signal);
  let cues, text, bytes;
  try {
    const data = await row.captions.arrayBuffer();
    if (!data.byteLength || data.byteLength > 1024 * 1024) throw Error();
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    cues = parse(text);
  } catch {
    throw new IntakeError("Check caption times and UTF-8 text.");
  }
  check(signal);
  try {
    bytes = await row.media.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 45 * 1024 * 1024)
      throw Error();
  } catch {
    throw new IntakeError("Unable to read the audio file. Select it again.");
  }
  check(signal);
  const digest = await fingerprint(bytes, cues);
  check(signal);
  if (row.result && digest !== row.result.digest)
    throw new IntakeError("This pair changed. Select the files again.");
  return {
    input: { mode: "custom", title: row.media.name, bytes, text },
    digest,
    cues,
  };
}

export async function scan(row, signal, step, player) {
  const at = performance.now();
  const { input, digest, cues } = await reopen(row, signal);
  step("Decoding audio");
  let buffer;
  try {
    buffer = await player.decode(input.bytes);
  } catch {
    throw new IntakeError("Check the audio codec or use WAV.");
  }
  check(signal);
  const duration = Math.round(buffer.duration * 1000);
  if (duration < 600 || duration > 600000)
    throw new IntakeError("Audio must run from 0.6 seconds to 10 minutes.");
  const audio = downmix(
    Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    ),
    buffer.sampleRate,
  );
  check(signal);
  const timing = await coordinate(
    { audio, cues, duration },
    executor(signal, false, (op, attempt) => {
      step(
        (attempt ? "Retry · " : "") +
          ({
            listen: "Finding speech",
            recover: "Checking noise",
            align: "Comparing edits",
          }[op] || "Checking timing"),
      );
    }),
  );
  check(signal);
  const lines = cues.length;
  let flag = 0,
    pairs = 0,
    skip = lines,
    checked = 0,
    pins = 0,
    indices = [],
    pinned = [],
    retries = timing.retries;
  // Abstention on time is an upstream veto. Comparing words in the wrong
  // windows would flood a batch with meaningless text warnings.
  if (timing.kind !== "hold") {
    const timed = apply(cues, timing, duration);
    const { record, attempt } = await analyze(
      timed,
      audio,
      signal,
      ({ processed, total, attempt }) => {
        step(
          (attempt ? "Retry · " : "") +
            "Checking words · " +
            processed +
            "/" +
            total,
        );
      },
    );
    check(signal);
    ({ flag, pairs, skip, checked, pins } = report(record));
    retries += attempt;
    record.rows.forEach((r, i) => {
      if (r.state === "flag") indices.push(i + 1);
      if (r.pin) pinned.push(i + 1);
    });
  }
  return {
    kind: timing.kind,
    digest,
    lines,
    seconds: duration / 1000,
    retries,
    weak: timing.weak?.length || 0,
    checked,
    flag,
    pairs,
    skip,
    pins,
    pinned,
    indices,
    ms: Math.round(performance.now() - at),
  };
}
