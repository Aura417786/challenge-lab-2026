/** Optional local browser exercise. No provider, no human footage. See README for the nine-second test pattern. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { makeServer } from "../serve.mjs";

export async function rehearsal({ page: p, browser, base, out, pattern, axe }) {
  await mkdir(out, { recursive: true });
  const errors = [],
    results = [],
    widths = [320, 375, 420, 660, 820, 980, 1120, 1440];
  const picture = (page, name, fullPage = true) =>
    page.screenshot({
      path: resolve(out, name + ".png"),
      animations: "disabled",
      fullPage,
    });
  const audit = async (page, name) => {
    if (!axe) return;
    if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axe);
    const result = await page.evaluate(async () => {
      const check = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        passed: check.passes.length,
        issues: check.violations.map((v) => [
          v.id,
          v.nodes.map((x) => x.target).slice(0, 2),
          v.nodes[0].failureSummary?.slice(0, 165),
        ]),
      };
    });
    results.push({ name, ...result });
    if (result.issues.length)
      console.log(name, JSON.stringify(result.issues).slice(0, 700));
  };
  const responsive = async (page, name) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 830 });
      const horizontal = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(
        horizontal <= 1,
        name + " overflow by " + horizontal + " at " + width,
      );
      if (width === 375) await picture(page, name + "-phone");
    }
  };
  const save = async (page, button, name) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(button).click(),
    ]);
    const file = resolve(out, name);
    await download.saveAs(file);
    return file;
  };
  const open = async (file) => {
    const reader = await browser.newPage({
      viewport: { width: 1260, height: 840 },
      acceptDownloads: true,
    });
    reader.setDefaultTimeout(9500);
    reader.on("pageerror", (e) => errors.push(e.message));
    const requests = [];
    reader.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await reader.context().setOffline(true);
    await reader.goto(pathToFileURL(file).href);
    await reader.locator("#version").getByText(/Copy/).waitFor();
    return { reader, requests };
  };
  p.setDefaultTimeout(13000);
  const $ = (s) => p.locator(s);
  const get = (s) => $(s).innerText();
  const click = (s) => $(s).click();
  const input = (s, f) => $(s).setInputFiles(f);
  const state = (s, re) => $(s).getByText(re).first().waitFor();
  const reload = async (suffix) => {
    await p.goto(base + suffix);
    await p.reload();
    await $(".valueRow").first().waitFor();
    await p.evaluate(() => document.fonts.ready);
  };
  await reload("#compare");
  await $("#flags button").first().waitFor();
  assert.match(await get("#overview"), /Different answers for Room/);
  await picture(p, "opinion", false);
  await audit(p, "split");
  await click("#openReplies button:nth-child(1)");
  assert.match(await get("#secondTitle"), /Revision/);
  assert.match(await get("#replyBrief"), /Viewing A/);
  await click("#openReplies button:nth-child(3)");
  assert.equal(await $("#table table").count(), 0);
  await click("#flags button");
  assert.match(await get("#pinnedLine"), /B21/);
  await picture(p, "spot", false);
  await audit(p, "marked line");
  await p.keyboard.press("Escape");
  await responsive(p, "split");
  await click("#remove");
  assert.equal(await $("#answer").isVisible(), false);
  const card = await save(p, "#pack", "text-card.html");
  const raw = await readFile(card, "utf8");
  assert.ok(!raw.includes("B12"));
  assert.ok(raw.includes("B21"));
  const { reader: r, requests: req } = await open(card);
  const at = (s) => r.locator(s);
  await at("#sample button:nth-child(2)").focus();
  await r.keyboard.press("Space");
  await at("#reason").selectOption("meaning");
  await at("#mark").press("Enter");
  await at("#mark").click();
  assert.equal(await at("#markers li").count(), 1);
  await at("input[value=read]").check();
  await audit(r, "offline text");
  await picture(r, "card");
  await responsive(r, "reading");
  const plain = await save(r, "button[type=submit]", "marks.json");
  await at("#erase").click();
  assert.equal(await at("#markers li").count(), 0);
  await at("#room").fill("B12");
  const a = await save(r, "button[type=submit]", "written.json");
  await at("#room").fill("B21");
  const c = await save(r, "button[type=submit]", "other.json");
  await r.close();
  await input("#reply", plain);
  await $("#visualOnly").waitFor();
  assert.match(await get("#secondTitle"), /visual feedback/);
  await input("#reply", plain);
  await state("#status", /already/);
  await input("#reply", a);
  await $("#openReplies button:nth-child(2)").waitFor();
  await input("#reply", c);
  await $("#openReplies button:nth-child(3)").waitFor();
  assert.match(await get("#overview"), /Different answers for Room/);
  const minimal = JSON.parse(
    await readFile(await save(p, "#summary", "summary.json")),
  );
  assert.equal(minimal.count, 3);
  assert.equal(minimal.visual, 1);
  assert.deepEqual(minimal.disputed, ["room"]);
  assert.ok(!JSON.stringify(minimal).includes("B21"));
  await click("#remove");
  assert.equal(await $("#openReplies button").count(), 2);
  assert.doesNotMatch(await get("#overview"), /Different answers/);
  await click("#clear");
  await $("#tryPair").waitFor();
  await click("#revise");
  await $("#event").fill("Unlisted agenda");
  await input("#file", pattern);
  await $("#consent").check();
  await click("#start");
  await $("#clip").waitFor();
  const file = await save(p, "#pack", "clip-card.html");
  const source = await readFile(file, "utf8");
  const bytes = await readFile(pattern);
  assert.ok(!source.includes("Unlisted agenda"));
  const env = JSON.parse(source.match(/id="envelope">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(env), ["ref", "mp4"]);
  assert.deepEqual(Buffer.from(env.mp4, "base64"), bytes);
  const { reader: v, requests: req2 } = await open(file);
  const vi = (s) => v.locator(s);
  await vi("#clock")
    .getByText(/Window/)
    .waitFor();
  await vi("#v").evaluate((video) => {
    video.pause();
    video.currentTime = 4.375;
  });
  await v.waitForFunction(() => !document.querySelector("#v").seeking);
  await vi("#reason").selectOption("pacing");
  await vi("#mark").click();
  await vi("#signed summary").click();
  await vi("#chooseFilm").setInputFiles(pattern);
  await vi("#okFilm").waitFor();
  await vi("button[type=submit]").click();
  await vi("#warn")
    .getByText(/permission/)
    .waitFor();
  await vi("#okFilm").check();
  await vi("input[value=read]").check();
  await audit(v, "offline film");
  await responsive(v, "reader-film");
  const msg = await save(v, "button[type=submit]", "visual.json");
  const body = JSON.parse(await readFile(msg));
  assert.deepEqual(body.marks, [{ from: 2375, to: 5575, reason: "pacing" }]);
  assert.deepEqual(body.signed, {
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  assert.ok(JSON.stringify(body).length < 650);
  await vi("#erase").click();
  assert.equal(await vi("#preview").getAttribute("src"), null);
  assert.equal(await vi("#markers li").count(), 0);
  await v.close();
  await input("#reply", msg);
  await $("#chooseResponse").waitFor();
  const other = Buffer.from(bytes);
  other[other.length - 1] ^= 1;
  await input("#feedback", {
    name: "other.mp4",
    mimeType: "video/mp4",
    buffer: other,
  });
  await state("#checked", /Different file/);
  assert.equal(await $("#returned").getAttribute("src"), null);
  await input("#feedback", pattern);
  await state("#checked", /File matches/);
  await $("#returned").evaluate((video) => video.play());
  await p.waitForFunction(
    () => document.querySelector("#returned").currentTime > 0.05,
  );
  await click("#flags button");
  await $("#spot[open]").waitFor();
  await click("#slowOne");
  await p.waitForFunction(() => {
    const t = document.querySelector("#pinnedClip");
    return t.playbackRate === 0.5 && t.currentTime > 2.41;
  });
  await audit(p, "marked film");
  await click("#replayOne");
  await p.waitForFunction(() => {
    const t = document.querySelector("#pinnedClip");
    return t.paused && t.currentTime >= 5.54;
  });
  const stop = await $("#pinnedClip").evaluate((t) => t.currentTime);
  assert.ok(stop < 6.1);
  await p.keyboard.press("Escape");
  await p.waitForFunction(
    () => !document.querySelector("#pinnedClip").getAttribute("src"),
  );
  await audit(p, "paired film");
  await click("#remove");
  assert.equal(await $("#returned").getAttribute("src"), null);
  assert.equal(await $("#answer").isVisible(), false);
  const requests = [...req, ...req2];
  assert.deepEqual(errors, []);
  const run = {
    description:
      "Written examples plus a synthetic nine-second moving pattern only. No API request or human feedback.",
    checked: new Date().toISOString(),
    widths,
    distinctFiles: 3,
    duplicateRefused: true,
    writtenConflictPreserved: true,
    emptyFieldsOnVisualScored: false,
    wrongFilmRefused: true,
    returnedMark: body.marks[0],
    stopSeconds: stop,
    offlineRequests: requests.length,
    scans: results,
  };
  await writeFile(
    resolve(out, "roundtrip.json"),
    JSON.stringify(run, null, 2) + "\n",
  );
  assert.equal(requests.length, 0, "reader network traffic");
  assert.equal(
    results.reduce((n, r) => n + r.issues.length, 0),
    0,
    "accessibility flags",
  );
  console.log(
    "Verified marked text, video, 3 returns, conflict, separate file binding and removal. " +
      widths.length +
      " widths / " +
      results.length +
      " scans.",
  );
}
if (import.meta.main) {
  const { chromium } = await import("playwright");
  const axe = (await import("axe-core")).default.source;
  const local = makeServer();
  await new Promise((yes, no) =>
    local.on("error", no).listen(0, "127.0.0.1", yes),
  );
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.BROWSER_PATH || undefined,
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const base = "http://127.0.0.1:" + local.address().port + "/";
    await rehearsal({
      page,
      browser,
      base,
      axe,
      out: resolve("dist/rehearsal"),
      pattern: resolve("dist/pattern.mp4"),
    });
  } finally {
    await browser?.close();
    local.close();
  }
}
