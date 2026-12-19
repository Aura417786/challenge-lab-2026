// Local browser regression. The test generates all the PDFs, including a hidden-text example.
// Run from the checkout after npm run build. The optional dependency stays outside the app.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import assert from "node:assert/strict";
import { examplePDF } from "../src/proof-sheet.mjs";

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
  ".css": "text/css",
};
const require = createRequire(
  resolve(process.argv[2] || "../tinydelta-check", "package.json"),
);
const { chromium } = require("playwright-core");
const digest = (b) => createHash("sha256").update(b).digest("hex");
async function sheets() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const target = [];
  for (const [w, h, s, left, y, cx, cy] of [
    [500, 650, 15, 61, 175, 0, 0],
    [750, 445, 26, 113, 201, 0, 0],
    [384, 523, 9, 121, 355, 27, 31],
  ]) {
    for (const angle of [0, 90, 180, 270]) {
      const row = "Use <b> line 9 </b> now";
      const u = (100 * (left + f.widthOfTextAtSize(row, s) * 0.5)) / w;
      const v = (100 * (y + 0.375 * s)) / h;
      const [x0, y0] = [
        [u, 100 - v],
        [v, u],
        [100 - u, v],
        [100 - v, 100 - u],
      ][angle / 90];
      target.push({ w, h, angle, x0, y0 });
      for (const digit of ["9", "8"]) {
        const page = doc.addPage([w + 50, h + 60]);
        page.setCropBox(cx, cy, w, h);
        page.setRotation(degrees(angle));
        const text = (str, x, y, size) =>
          page.drawText(str, { x: cx + x, y: cy + y, size, font: f });
        text("Revision desk", 40, h - 58, 22);
        text(row.replace("9", digit), left, y, s);
        text("Keep the source.", 41, 42, 14);
      }
    }
  }
  return { target, bytes: Buffer.from(await doc.save()) };
}
async function controls() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const f = await doc.embedFont(StandardFonts.Helvetica);
  for (const word of ["HIDDEN 7", "HIDDEN 4", "", "Covered words", "", ""]) {
    const g = doc.addPage([400, 520]);
    if (word) g.drawText(word, { font: f, size: 16, x: 65, y: 225 });
    g.drawRectangle({
      x: 35,
      y: 122,
      width: 315,
      height: 190,
      color: rgb(0.66, 0.68, 0.72),
    });
  }
  return Buffer.from(await doc.save());
}
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({
    viewport: { width: 1240, height: 830 },
    acceptDownloads: true,
  });
  const report = {
    browser: browser.version(),
    practice_sha256: digest(await examplePDF()),
    imports: [],
    registration: [],
    controls: [],
  };
  const failures = [];
  p.on("pageerror", (e) => failures.push(e.message));
  p.setDefaultTimeout(25000);
  const click = (s) => p.locator(s).click();
  const ready = () =>
    p.waitForFunction(
      () =>
        document.documentElement.dataset.ready === "yes" &&
        !document.querySelector(".pair.pending"),
    );
  const read = async () => p.locator(".rs-quote mark").allTextContents();
  const match = async (a, b) => assert.deepEqual(await read(), [a, b]);
  // An intercepted origin avoids any real server or internet access. Static resources
  // are fulfilled only during boot, and the network is offline for the whole run.
  const origin = "https://reader.invalid";
  let active = false;
  await p.context().route("**/*", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const name = u.pathname.substring(1) || "index.html";
    const ext = extname(name);
    if (
      !active &&
      u.origin === origin &&
      req.method() === "GET" &&
      /^[\w.-]+$/.test(name) &&
      Object.hasOwn(types, ext)
    ) {
      await route.fulfill({
        contentType: types[ext],
        body: await readFile("dist/" + name),
      });
    } else {
      failures.push("unexpected HTTP request");
      await route.abort();
    }
  });
  await p.context().setOffline(true);
  await p.goto(origin + "/#proofread");
  await ready();
  await p.evaluate(() => document.fonts.ready);
  active = true;
  p.on("request", (r) => {
    if (/^https?:/.test(r.url()))
      failures.push("network request during local comparison");
  });
  await match("", "0");
  await click(".rs-cases button:nth-child(2)");
  assert.equal((await read())[1].trim(), "not");
  await click(".rs-cases button:nth-child(3)");
  await match("3", "6");
  await click("#rs-next");
  await match("1", "2");
  await click("#rs-next");
  await match("B", "C");
  await click(".rs-cases button:nth-child(4)");
  assert.equal(await p.innerText("#rs-title"), "Same extracted text");
  await click("#rs-close");
  assert.equal(await p.innerText("#count"), "8");
  async function load(bytes) {
    await click("#load");
    await p
      .locator("#files")
      .setInputFiles({
        name: "test.pdf",
        mimeType: "application/pdf",
        buffer: bytes,
      });
    await p.selectOption("#mode", "order");
    await click("#go");
    await p.waitForSelector("#modal", { state: "hidden" });
    await ready();
    report.imports.push({
      sha256: digest(bytes),
      pages: Number(await p.innerText("#count")),
    });
  }
  async function reveal(i) {
    await click(".pair:nth-child(" + (i + 1) + ")");
    await click("#text-check");
    assert.equal(await p.locator("#rs-proof").count(), 0);
    await click("#rs-yes");
  }
  const { bytes, target } = await sheets();
  await load(bytes);
  for (const [i, t] of target.entries()) {
    await reveal(i);
    await match("9", "8");
    assert.match(await p.locator(".rs-quote").first().innerText(), /<b>/);
    assert.equal(await p.locator(".rs-quote b").count(), 0);
    await click("#rs-aim");
    const [x, y] = await p
      .locator("#spread .locator")
      .first()
      .evaluate((e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
    const error = Math.max(Math.abs(x - t.x0), Math.abs(y - t.y0));
    assert.ok(error < 0.35, JSON.stringify({ i, x, y, t, error }));
    report.registration.push({ ...t, x, y, error });
  }
  assert.equal(await p.innerText("#count"), "24");
  await load(await controls());
  for (const [i, expected] of [
    "Changed",
    "Missing or unreadable text",
    "No selectable text",
  ].entries()) {
    await reveal(i);
    assert.equal(await p.innerText("#rs-title"), expected);
    if (i === 0) await match("7", "4");
    else assert.deepEqual(await read(), []);
    report.controls.push(expected);
    await click("#rs-close");
  }
  assert.equal(await p.innerText("#count"), "6");
  await click("#review");
  const [plan] = await Promise.all([
    p.waitForEvent("download"),
    click("#plan"),
  ]);
  const contents = await readFile(await plan.path(), "utf8");
  assert.ok(contents.includes("Include 1, 2, 3, 4, 5, 6"));
  assert.doesNotMatch(contents, /HIDDEN|Covered|test\.pdf/);
  assert.deepEqual(failures, []);
  report.result = "PASS";
  report.notes =
    "Generated fixtures. Absolute differences use percentage points along each page axis. This checks run centers and UI behavior on generated inputs. The browser context is offline, with local static resources intercepted during boot.";
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (browser) await browser.close();
}
