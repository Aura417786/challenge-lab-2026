import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/build/pdf.mjs";
import { PDFDocument } from "pdf-lib";
import { surface } from "./samples.mjs";
import { rangeNumbers, cap } from "./range.mjs";
import { packet } from "./packet.mjs";
let workerUrl;
const limit = 1728;
export function download(name, data, type = "text/plain") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function release(pages) {
  for (const p of pages) {
    p.canvas.width = 1;
    p.canvas.height = 1;
    p.text = "";
  }
}
function bounds(w, h) {
  if (
    ![w, h].every((x) => Number.isFinite(x) && x > 0) ||
    Math.min(w, h) / Math.max(w, h) < 0.27
  )
    throw Error("Use a whole page with a conventional aspect ratio.");
}
function white(c) {
  const g = c.getContext("2d", { alpha: false });
  g.fillStyle = "white";
  g.fillRect(0, 0, c.width, c.height);
  return g;
}
async function localDecoder() {
  // File URLs have an opaque origin, which can prevent a module worker from
  // loading another blob. Start a classic worker and wait for its handshake.
  if (location.protocol !== "file:" || GlobalWorkerOptions.workerPort) return;
  const classic = URL.createObjectURL(
    new Blob([__PDF_WORKER__], { type: "text/javascript" }),
  );
  try {
    const w = new Worker(classic);
    const ready = await new Promise((resolve) => {
      const end = (status) => {
        clearTimeout(timer);
        w.onmessage = null;
        w.onerror = null;
        resolve(status);
      };
      const timer = setTimeout(() => end(false), 4000);
      w.onmessage = (event) => {
        if (event.data?.action === "ready") end(true);
      };
      w.onerror = (event) => {
        event.preventDefault();
        end(false);
      };
    });
    if (ready) GlobalWorkerOptions.workerPort = w;
    else w.terminate();
  } catch {
    // PDF.js can also decode a bundled module in the current tab.
  } finally {
    URL.revokeObjectURL(classic);
  }
}
async function pdfPages(file, range, on, pageList) {
  if (!workerUrl)
    workerUrl = URL.createObjectURL(
      new Blob(
        [
          __PDF_WORKER__,
          "\nexport const WorkerMessageHandler=globalThis.pdfjsWorker.WorkerMessageHandler;",
        ],
        { type: "text/javascript" },
      ),
    );
  GlobalWorkerOptions.workerSrc = workerUrl;
  await localDecoder();
  const docTask = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    enableXfa: false,
    useWorkerFetch: false,
    useWasm: false,
    disableWorkerRendering: true,
    stopAtErrors: true,
    maxImageSize: 32_000_000,
    disableAutoFetch: true,
  });
  let pdf;
  try {
    try {
      pdf = await docTask.promise;
    } catch {
      throw Error(
        "Cannot read that PDF. Try an unencrypted file or export the pages as PNG.",
      );
    }
    const numbers = rangeNumbers(range, pdf.numPages);
    for (const n of numbers) {
      on("Reading page " + n + " of " + pdf.numPages + "…");
      const page = await pdf.getPage(n);
      const original = page.getViewport({ scale: 1 });
      bounds(original.width, original.height);
      const viewport = page.getViewport({
        scale: limit / Math.max(original.width, original.height),
      });
      const canvas = surface(
        Math.round(viewport.width),
        Math.round(viewport.height),
      );
      try {
        await page.render({
          canvasContext: white(canvas),
          viewport,
          background: "#fff",
        }).promise;
      } catch {
        throw Error(
          "PDF page " +
            n +
            " cannot be rendered here. Try a PNG export instead.",
        );
      }
      let text = "",
        textFailure = false;
      try {
        const result = await page.getTextContent({
          disableNormalization: true,
        });
        for (const item of result.items) {
          if (typeof item.str === "string")
            text += item.str + (item.hasEOL ? "\n" : "");
          if (text.length > 190000) {
            textFailure = true;
            text = "";
            break;
          }
        }
      } catch {
        textFailure = true;
      }
      page.cleanup();
      pageList.push({
        canvas,
        width: canvas.width,
        height: canvas.height,
        pdf: true,
        slot: n,
        text,
        textFailure,
        physical: [original.width, original.height],
        title: "Page " + n,
      });
    }
  } finally {
    await docTask.destroy().catch(() => {});
  }
}
async function photo(file, slot) {
  let img;
  try {
    img = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw Error("Image " + slot + " could not be decoded. Check the format.");
  }
  try {
    const { width, height } = img;
    bounds(width, height);
    if (width * height > 36_000_000)
      throw Error("Resize image " + slot + " to under 36 megapixels first.");
    const s = Math.min(1, limit / Math.max(width, height));
    const canvas = surface(
      Math.max(1, Math.round(s * width)),
      Math.max(1, Math.round(s * height)),
    );
    const g = white(canvas);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      slot,
      canvas,
      width: canvas.width,
      height: canvas.height,
      title: "Image " + slot,
    };
  } finally {
    img.close();
  }
}
export async function loadFiles(files, range, on) {
  if (!files.length) throw Error("Choose a PDF or a set of photos first.");
  if (files.reduce((a, b) => a + b.size, 0) > 40 * 1024 * 1024)
    throw Error("Choose a batch under 40 MB.");
  const pdf = files.some(
    (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name),
  );
  const pages = [];
  try {
    if (pdf) {
      if (files.length !== 1)
        throw Error("Compare one PDF at a time, or choose only photos.");
      await pdfPages(files[0], range, on, pages);
    } else {
      if (files.length < 2 || files.length > cap)
        throw Error("Choose 2–" + cap + " photos in a single batch.");
      for (const [i, f] of files.entries()) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(f.type))
          throw Error("Choose PNG, WebP or JPEG photos.");
        on("Reading image " + (i + 1) + " of " + files.length + "…");
        pages.push(await photo(f, i + 1));
      }
    }
    return pages;
  } catch (e) {
    release(pages);
    throw e;
  }
}
export function exportPlan(pages, rows) {
  const keep = packet(rows, pages.length);
  return (
    "TinyDelta · Review packet\nNumbers in source order. Originals are untouched.\n\nInclude " +
    keep.map((i) => pages[i].slot).join(", ") +
    "\n\n" +
    pages
      .map(
        (p, i) =>
          (keep.includes(i) ? "Keep    " : "Leave out of packet    ") + p.slot,
      )
      .join("\n") +
    "\n"
  );
}
const jpeg = (canvas) =>
  new Promise((ok, fail) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : fail(Error("Image encoding failed."))),
      "image/jpeg",
      0.957,
    ),
  );
export async function exportPDF(pages, rows, on) {
  const doc = await PDFDocument.create();
  doc.setTitle("TinyDelta review packet");
  doc.setProducer("TinyDelta");
  doc.setCreator("TinyDelta");
  const keep = packet(rows, pages.length);
  for (const [i, id] of keep.entries()) {
    on("Preparing " + (i + 1) + " of " + keep.length + "…");
    const { canvas, physical } = pages[id];
    const data = await jpeg(canvas);
    const img = await doc.embedJpg(await data.arrayBuffer());
    const s = 800 / Math.max(img.width, img.height);
    const [width, height] = physical?.every((n) => n > 18 && n <= 4000)
      ? physical
      : [img.width * s, img.height * s];
    doc.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height });
  }
  return doc.save();
}
