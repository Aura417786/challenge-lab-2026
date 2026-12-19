import { checkpoint } from "./review-copy.mjs";
class Interrupted extends Error {}
const cancelled = () => new Error("Word check cancelled.");
function create() {
  const url = URL.createObjectURL(
    new Blob([WORD_WORKER], { type: "text/javascript" }),
  );
  const dispose = () => URL.revokeObjectURL(url);
  try {
    return { worker: new Worker(url), dispose };
  } catch {
    dispose();
    throw Error(
      "A local worker could not start. Check browser settings and try again.",
    );
  }
}

export function request(
  cues,
  pcm,
  signal,
  progress,
  factory,
  timeout = 30000,
) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(cancelled());
      return;
    }
    const { worker, dispose } = factory();
    let done = false;
    let timer;
    function stop(err, data) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      dispose();
      if (err) reject(err);
      else resolve(data);
    }
    function clock() {
      clearTimeout(timer);
      timer = setTimeout(
        () => stop(new Interrupted("Word check timed out.")),
        timeout,
      );
    }
    function abort() {
      stop(cancelled());
    }
    signal.addEventListener("abort", abort, { once: true });
    let cursor = 0;
    worker.onerror = (e) => {
      e.preventDefault();
      stop(new Interrupted("Word check interrupted."));
    };
    worker.onmessageerror = () =>
      stop(new Interrupted("Word check interrupted."));
    worker.onmessage = ({ data }) => {
      if (done) return;
      if (
        data?.stage === "line" &&
        Number.isSafeInteger(data.processed) &&
        data.processed > cursor &&
        data.processed <= cues.length
      ) {
        cursor = data.processed;
        clock();
        progress(cursor);
      } else if (data?.stage === "done") {
        try {
          stop(null, checkpoint(cues, data.result));
        } catch {
          stop(Error("The reply was incomplete. Run the word check again."));
        }
      } else
        stop(
          Error("The word check stopped. Timing review is still available."),
        );
    };
    clock();
    try {
      worker.postMessage({ cues, pcm });
    } catch {
      stop(Error("Could not send a copy to the local worker."));
    }
  });
}

export async function analyze(cues, pcm, signal, progress, factory = create) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw cancelled();
    const notice = (processed) =>
      progress({ attempt, processed, total: cues.length });
    notice(0);
    try {
      const record = await request(cues, pcm, signal, notice, factory);
      if (signal.aborted) throw cancelled();
      return { record, attempt };
    } catch (e) {
      if (!(e instanceof Interrupted) || attempt === 1 || signal.aborted)
        throw e;
    }
  }
}
