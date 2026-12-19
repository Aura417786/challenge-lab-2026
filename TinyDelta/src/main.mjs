import "./base.css";
import "./desk.css";
import "./pages.css";
import "./small.css";
import "./proof.css";
import { comparePDF } from "./proof-view.mjs";
import { Desk } from "./desk.mjs";
import { samples } from "./samples.mjs";
import { $, all, bind, close, modal } from "./ui.mjs";
import { panels } from "./panels.mjs";
bind();
const desk = new Desk();
$("#x").onclick = close;
$("#modal").addEventListener("close", () => {
  if (!$("#modal").open) $("#dialog-body").replaceChildren();
});
const work = panels(desk);
function navigate() {
  $("#toast").hidden = true;
  const id =
    ["desk", "boss", "trial", "lab", "card"].find(
      (k) => location.hash === "#" + k,
    ) || "desk";
  desk.stage.stop();
  if ($("#modal").open) close();
  for (const panel of all(".pane")) panel.hidden = panel.id !== id;
  for (const a of all("[data-tab]")) {
    if (a.dataset.tab === id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  work.onTab(id);
  if (id === "desk") desk.stage.fit();
  document.title =
    "TinyDelta · " + $('[data-tab="' + id + '"]').textContent.trim();
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", navigate);
navigate();
async function init() {
  const practice = location.hash === "#proofread";
  $("#desk").inert = true;
  await Promise.all(
    [
      "500 20px DM",
      "700 22px DM",
      "600 49px News",
      "italic 43px News",
      "14px Plex",
    ].map((font) => document.fonts.load(font)),
  );
  await document.fonts.ready;
  if (practice) await desk.installProof();
  else await desk.install(samples(), true);
  $("#desk").inert = false;
  if (practice && location.hash === "#proofread" && !$("#modal").open)
    comparePDF(desk);
  document.documentElement.setAttribute("data-ready", "yes");
}
init().catch((e) => {
  console.error(e);
  modal(
    "Could not start the reader",
    "<p>Open this file in a recent Chrome or Edge browser with local workers and JavaScript enabled. No files have been changed.</p>",
  );
});
