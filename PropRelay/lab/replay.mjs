// Optional black-box integration test. Run after a default local build.
// Only the two loopback demo origins are contacted. No provider or personal account.
import { chromium } from "playwright";
import { localSites } from "../serve.mjs";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const out = path.resolve("dist/replay");
await fs.mkdir(out, { recursive: true });
const url = "http://127.0.0.1:4329/";
const stop = await localSites();
let b;
try {
  b = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : {}),
  });
  const ctx = await b.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const p = await ctx.newPage();
  const pageErrors = [];
  p.on("pageerror", (e) => pageErrors.push(e.message));
  ctx.setDefaultTimeout(10000);
  await ctx.route("**/*", (r) => {
    const target = new URL(r.request().url());
    return ["http://127.0.0.1:4329", "http://127.0.0.1:4330"].includes(
      target.origin,
    )
      ? r.continue()
      : r.abort();
  });
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  const snap = async (name, fullPage = false) =>
    p.screenshot({
      path: path.join(out, name + ".png"),
      fullPage,
      animations: "disabled",
    });
  const $ = (s) => p.locator(s);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const enter = async (s) => {
    await $("#question").fill(s);
    await $("#question").press("Enter");
  };
  const text = async (s, v, on = p) =>
    await on.waitForFunction(
      ([s, v]) => document.querySelector(s)?.textContent.includes(v),
      [s, v],
      { timeout: 5800 },
    );
  const close = async () => {
    await p.keyboard.press("Escape");
    await $("#overlay").waitFor({ state: "hidden" });
  };
  const file = async (btn) => {
    const [d] = await Promise.all([p.waitForEvent("download"), btn.click()]);
    const dest = path.join(out, d.suggestedFilename());
    await d.saveAs(dest);
    return fs.readFile(dest, "utf8");
  };
  await $("#logs.active").waitFor();
  const contacts = [],
    other = [];
  p.on("request", (r) => {
    if (r.url().startsWith("http://127.0.0.1:4330/")) contacts.push(r);
    else if (!r.url().startsWith(url)) other.push(new URL(r.url()).origin);
  });
  assert.equal(await $("#bill").innerText(), "$77");
  await $("#edit").click();
  await $("input[name=to]").fill("2027-03-10");
  await button("Recalculate").click();
  await text("#content .alert", "calendar days");
  await close();
  await enter("What fits for $50?");
  await $(".inText").last().waitFor();
  assert.equal(await $("#limit").inputValue(), "85");
  await text("#transcript", "$53");
  await snap("preview");
  await $(".inText").last().click();
  await text("#problem", "$3");
  await snap("no-fit");
  await button("Check both rooms").click();
  await $("#decision").waitFor();
  assert.equal(contacts.length, 0);
  await snap("consent");
  await $("#decline").click();
  await text("#transcript", "denied");
  await $("#send").waitFor();
  assert.equal(contacts.length, 0);
  assert.equal(await $("#stockCount").innerText(), "12");
  await enter("Can you check Lantern Loft?");
  await $("#batch").check();
  await $("#approve").click();
  await $("#send").waitFor();
  console.log("Stage", (await $("#transcript").innerText()).slice(-290));
  await text("#stockCount", "20");
  await text("#bill", "$49");
  assert.equal(contacts.length, 6);
  assert.deepEqual(
    contacts.map((r) => r.method()),
    ["GET", "GET", ...Array(4).fill("POST")],
  );
  assert.deepEqual(
    contacts.map((r) => new URL(r.url()).pathname),
    [
      "/agent-manifest.json",
      "/loft_inventory.network.json",
      ...Array(4).fill("/stock-service"),
    ],
  );
  for (const r of contacts) {
    const h = await r.allHeaders();
    for (const key of ["authorization", "cookie", "referer"])
      assert.ok(!h[key], key);
    assert.doesNotMatch(
      r.postData() || "",
      /2027-02|Can you|What fits|Night train|hold_current|\$50/i,
    );
  }
  await snap("linked");
  await $("#trip").click();
  await $("#miles").press("ArrowRight");
  await text(".tripPanel", "$50 total");
  await $("#miles").press("ArrowRight");
  await text(".tripPanel", "$39 total");
  await snap("trip");
  await button("Apply $2 estimate").click();
  await text("#bill", "$39");
  await text("#period", "3/4");
  await $("#trip").click();
  await $("#miles").press("Home");
  await button("Apply $0 estimate").click();
  await text("#bill", "$49");
  const pick = await file($("#sheet"));
  assert.ok(
    pick.includes("$49 per run") &&
      pick.includes("LOFT") &&
      pick.includes("HOUSE"),
  );
  await $("#details").click();
  const placement = JSON.parse(await file(button("Download placement JSON")));
  assert.equal(placement.items.length, 4);
  await snap("layout");
  await close();
  await enter("Hold this kit");
  await $("#decision").waitFor();
  await text("#dDetails", "$49");
  await snap("approve");
  await $("#decline").click();
  await text("#transcript", "Ledger · denied");
  assert.equal(await $("#holdCount").innerText(), "0");
  await enter("Hold this kit");
  await $("#approve").click();
  await text("#transcript", "Ledger · PR-");
  await text("#holdCount", "1");
  await snap("saved");
  await $("#ledger").click();
  await snap("receipt");
  const saved = JSON.parse(await file(button("Receipt")));
  assert.equal(saved.cost, 49);
  assert.deepEqual(saved.ids, placement.ids);
  const input = (props) =>
    $("#content input[type=file]").setInputFiles({
      name: "stock.json",
      buffer: Buffer.from(JSON.stringify(props)),
      mimeType: "application/json",
    });
  await input(saved);
  await text("#content [role=status]", "internally consistent");
  await input({ ...saved, cost: 0 });
  await text("#content [role=status]", "invalid");
  await button("Release").click();
  await $("#decline").click();
  await text("#holdCount", "1");
  await button("Release").click();
  await $("#approve").click();
  await text("#content", "No saved kits");
  await close();
  await $("#logs").click();
  const log = JSON.parse(await file(button("Save log")));
  assert.equal(log.events.filter((e) => e.kind === "fetch").length, 6);
  await snap("events");
  await close();
  await $("#reset").click();
  await $("#room").click();
  const data = JSON.parse(await file(button("Download import example")));
  await input([{ ...data[0], name: "<b>unsafe</b>" }, ...data.slice(1)]);
  await text("#content .alert", "failed validation");
  await input(data);
  await text("#label", "LOCAL");
  assert.ok(await $("#join").isDisabled());
  assert.ok(await $("#model").isHidden());
  await enter("Check Lantern Loft");
  await $("#send").waitFor();
  assert.equal(contacts.length, 6);
  assert.deepEqual(other, []);
  await $("#reset").click();
  await $(".prop").first().click();
  await $("#content .gallery button").first().click();
  await $(".pin").waitFor();
  await $("#reset").click();
  await enter("What fits for $50?");
  await $(".inText").waitFor();
  await $("#goal").selectOption("light");
  await $(".inText").click();
  await text("#transcript", "brief changed");
  await $("#reset").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await enter("How much does this kit cost?");
  await text("#transcript", "$77");
  await snap("mobile-chat", true);
  const pages = [p],
    errors = [];
  for (let i = 0; i < 3; i++) {
    const next = await p.context().newPage();
    next.on("pageerror", (e) => errors.push(e.message));
    await next.goto(url);
    await next.locator("#logs.active").waitFor();
    pages.push(next);
  }
  for (let trial = 0; trial < 3; trial++) {
    await Promise.all(
      pages.map(async (tab) => {
        await tab.locator("#hold").click();
        await tab.locator("#decision").waitFor();
      }),
    );
    const identities = await Promise.all(
      pages.map((tab) => tab.locator("#dDetails").innerText()),
    );
    assert.equal(new Set(identities).size, 4);
    await Promise.all(pages.map((tab) => tab.locator("#approve").click()));
    await Promise.all(
      pages.map(async (tab) => {
        await text("#holdCount", "1", tab);
        await tab.locator("#toast:not(:empty)").waitFor({ timeout: 5200 });
      }),
    );
    const results = await Promise.all(
      pages.map((tab) => tab.locator("#toast").innerText()),
    );
    console.log("Race", trial + 1, results);
    assert.equal(results.filter((s) => s.includes("Held locally")).length, 1);
    assert.equal(results.filter((s) => s.includes("changed")).length, 3);
    await $("#ledger").click();
    await button("Release").click();
    await $("#approve").click();
    await text("#content", "No saved kits");
    await close();
    await Promise.all(pages.map((tab) => text("#holdCount", "0", tab)));
  }
  assert.deepEqual(errors, []);
  for (const tab of pages.slice(1)) await tab.close();
  assert.deepEqual(pageErrors, []);
  console.log(
    "Six approved reads, no credential headers, three exclusive commits.",
  );
} finally {
  await b?.close();
  stop();
}
