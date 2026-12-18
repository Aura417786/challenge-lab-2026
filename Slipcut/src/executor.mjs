import { Retryable } from "./session.mjs";
// Allocate a fresh isolated worker for each stage. Retain the last inputs for a single retry.
export function executor(signal, drop, stage) {
  return (type, payload, attempt) =>
    new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error("Analysis cancelled."));
        return;
      }
      stage(type, attempt);
      const url = URL.createObjectURL(
        new Blob([WORKER_TEXT], { type: "text/javascript" }),
      );
      let worker;
      try {
        worker = new Worker(url);
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(new Error("Allow local web workers, then rerun."));
        return;
      }
      let done = false;
      const finish = (err, out) => {
        if (done) return;
        done = true;
        worker.terminate();
        URL.revokeObjectURL(url);
        signal.removeEventListener("abort", cancel);
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(out);
      };
      const cancel = () => finish(new Error("Analysis cancelled."));
      const timer = setTimeout(
        () => finish(new Retryable("Compute timeout")),
        24000,
      );
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = ({ data }) =>
        finish(data.error ? new Error(data.error) : null, data.out);
      worker.onerror = (e) => {
        e.preventDefault();
        finish(new Retryable("Worker interrupted"));
      };
      worker.onmessageerror = () =>
        finish(new Retryable("Invalid worker response"));
      try {
        worker.postMessage({ type, payload });
        if (drop && type === "align" && attempt === 0) {
          // Deliberate fault injection. Terminate the real worker and discard its result.
          finish(new Retryable("Test interruption"));
        }
      } catch (err) {
        finish(err);
      }
    });
}
