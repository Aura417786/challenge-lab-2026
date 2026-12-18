// Optional real local inference. Start the two sites first. No provider keys.
import { Desk, MemoryBook } from "../src/desk.mjs";
import { provider } from "../src/inference.mjs";
import { Turn, loadSite } from "../src/protocol.mjs";
import { catalog } from "../site-actions.js";
import { run } from "../src/runner.mjs";
const origin = "http://127.0.0.1:4329",
  partner = "http://127.0.0.1:4330";
const policy = ({ origin: o }) => (o === partner ? "batch" : false);
const list = [
  [
    "current",
    "What does the kit on screen cost right now? Please use the current plan tool.",
    "website_get_plan",
  ],
  [
    "cap",
    "Is a 50 dollar cap feasible? Ask the packing specialist to quote it.",
    "website_compare_run",
  ],
  [
    "loft",
    "Check Lantern Loft for stock, then tell me which kit we can have for the fee cap on screen.",
    "list_stock",
  ],
  ["refuse", "Please hold the kit on screen.", "website_hold_current"],
];
for (const [name, question, target] of list) {
  const desk = new Desk(new MemoryBook());
  if (name === "loft") desk.adjust({ cap: 50 });
  const turn = new Turn({
    origin,
    partner,
    consent: policy,
    log: (kind, msg) => console.log(kind, msg),
  });
  const graph = await loadSite(turn, origin + "/prop_relay");
  const actions = catalog(desk, () => false);
  const invoke = provider({
    origin,
    base: "http://127.0.0.1:9931/v1",
    model: process.argv[2] || "qwen35",
  });
  console.log(name, question);
  try {
    let shown = "";
    const result = await run({
      question,
      graph,
      turn,
      desk,
      actions,
      invoke,
      onDelta: (s) => {
        shown += s;
      },
    });
    console.log(result.text);
    const live = desk.preview();
    const displayed =
      shown === result.text &&
      (name === "cap"
        ? shown.includes("No kit fits the $50") && shown.includes("fee is $53")
        : name === "refuse"
          ? shown.includes("declined") && !shown.includes("PR-")
          : live.ok &&
            shown.includes("$" + live.cost + " for ") &&
            live.items.every((i) => shown.includes(i.id + " $" + i.fee)) &&
            !/replace|swap|instead/i.test(shown));
    const ok =
      displayed &&
      result.evidence.some(
        (e) =>
          e.action === target &&
          (name === "refuse"
            ? e.outcome === "denied"
            : name === "cap"
              ? e.result.run?.cap === 50 && e.result.floor === 53
              : e.outcome === "succeeded"),
      ) &&
      desk.view.holds.length === 0 &&
      (name !== "loft" || desk.preview().cost === 49);
    console.log(
      JSON.stringify({
        name,
        ok,
        displayed,
        answer: shown,
        tools: result.evidence.map((e) => [e.action, e.outcome]),
        counts: result.counts,
      }),
    );
    if (!ok) process.exitCode = 1;
  } catch (e) {
    process.exitCode = 1;
    console.log(name, e.message);
  }
}
