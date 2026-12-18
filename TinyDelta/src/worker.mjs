import { scan } from "./scan.mjs";
import { measurePair } from "./compare.mjs";
import { magnify } from "./spot.mjs";
const pool = new Map();
self.onmessage = (e) => {
  const { kind, id, a, b, rgba, meta } = e.data;
  try {
    if (kind === "index") {
      const p = scan(rgba);
      pool.set(a, p);
      self.postMessage({ id, result: p.thumb });
    } else if (kind === "compare") {
      const result = magnify(
        pool.get(a),
        pool.get(b),
        measurePair(pool.get(a), pool.get(b), meta),
      );
      self.postMessage({ id, result });
    } else throw Error("Unknown request");
  } catch (err) {
    self.postMessage({ id, error: "This pair could not be read." });
  }
};
