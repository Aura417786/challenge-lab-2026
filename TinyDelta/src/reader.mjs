import { surface } from "./samples.mjs";
import { W, H } from "./scan.mjs";
import { metadata } from "./packet.mjs";
export class Reader {
  constructor() {
    const url = URL.createObjectURL(
      new Blob([__VISION__], { type: "text/javascript" }),
    );
    this.w = new Worker(url);
    this.serial = 0;
    this.jobs = new Map();
    this.url = url;
    this.w.onmessage = ({ data }) => {
      const task = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      if (!task) return;
      if (data.error) task.reject(Error(data.error));
      else task.resolve(data.result);
    };
    this.w.onerror = () => this.stop();
  }
  request(data, transfer = []) {
    const id = ++this.serial;
    if (this.closed)
      return Promise.reject(
        Error("The scanner has stopped. Reopen the pages."),
      );
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      this.w.postMessage({ ...data, id }, transfer);
    });
  }
  async index(pages, on = () => {}) {
    const c = surface(W, H),
      g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    for (const [i, p] of pages.entries()) {
      g.drawImage(p.canvas, 0, 0, W, H);
      const rgba = g.getImageData(0, 0, W, H).data;
      p.thumb = await this.request({ kind: "index", a: i, rgba }, [
        rgba.buffer,
      ]);
      on(i + 1, pages.length);
    }
    c.width = 1;
  }
  async compare(pages, [a, b]) {
    return this.request({
      kind: "compare",
      a,
      b,
      meta: metadata(pages[a], pages[b]),
    });
  }
  stop() {
    if (this.closed) return;
    this.closed = true;
    this.w.terminate();
    URL.revokeObjectURL(this.url);
    for (const task of this.jobs.values()) task.reject(Error("Stopped"));
    this.jobs.clear();
  }
}
