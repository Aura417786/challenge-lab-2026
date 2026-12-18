import "./style.css";
import {
  $,
  el,
  text,
  button,
  openPanel,
  closePanel,
  field,
  makeSelect,
  decidePartner,
  decideKit,
  save,
  icon,
  symbols,
} from "./dom.mjs";
import { setupDesk } from "./catalog.mjs";
import { Desk } from "./desk.mjs";
import { Turn, loadSite } from "./protocol.mjs";
import { local } from "./local.mjs";
import { provider, routes } from "./inference.mjs";
import { defaults } from "./publication.mjs";
import { run, connectPeer } from "./runner.mjs";
import { catalog, connectDesk } from "../site-actions.js";

const origin = location.origin,
  network = origin + "/prop_relay";
let busy = false,
  attempt,
  partner,
  graph,
  ui,
  router,
  history = [],
  base = defaults.router,
  model = defaults.model;
const logbook = [];
function log(kind, description) {
  logbook.push({ at: new Date().toISOString(), kind, description });
  if (logbook.length > 140) logbook.shift();
  if ($("#logs")) $("#logs").classList.toggle("active", true);
}
const desk = new Desk(undefined, () => ui?.render());
connectDesk(desk, decideKit);
const actions = catalog(desk, decideKit);
const isPrivate = () => desk.view.stock[0].origin === "local";
const linked = () => desk.view.stock.some((x) => x.origin === "loft");
const offline = () =>
  location.hostname === "127.0.0.1" && base.startsWith("http://127.0.0.1:");
const output = $("#transcript");
function bubble(content, kind = "assistant") {
  const line = el("div", undefined, "bubble " + kind);
  const p = el("p", content);
  line.append(p);
  output.append(line);
  while (output.children.length > 18) output.firstElementChild.remove();
  output.scrollTop = output.scrollHeight;
  return { line, p };
}
function clean() {
  history = [];
  output.replaceChildren();
  const greeting = el("div", undefined, "welcome");
  greeting.append(
    el("strong", "One more room to check."),
    el(
      "p",
      isPrivate()
        ? "Private catalog active. Ask for a fee or weight comparison. The built-in intent model runs in this tab."
        : "The house has 12 props. Try a $50 cap, then check Lantern Loft. I’ll ask before connecting or saving a hold.",
    ),
  );
  if (!isPrivate() && linked())
    greeting.replaceChildren(
      el("strong", "Both catalogs are in view."),
      el(
        "p",
        "Ask me to compare the fees or find a lighter set. Holds stay in this browser.",
      ),
    );
  output.append(greeting);
}
function begin() {
  if (busy) return false;
  busy = true;
  attempt = new AbortController();
  $("#stop").hidden = false;
  $("#send").hidden = true;
  for (const key of [
    "#question",
    "#clearChat",
    "#config",
    "#connect",
    "#forget",
  ])
    $(key).disabled = true;
  for (const b of document.querySelectorAll("#starter button"))
    b.disabled = true;
  ui.render();
  return true;
}
function finish() {
  busy = false;
  $("#stop").hidden = true;
  $("#send").hidden = false;
  for (const key of [
    "#question",
    "#clearChat",
    "#config",
    "#connect",
    "#forget",
  ])
    $(key).disabled = false;
  for (const b of document.querySelectorAll("#starter button"))
    b.disabled = false;
  ui.render();
}
$("#stop").onclick = () => attempt?.abort();
function turn() {
  return new Turn({
    origin,
    partner,
    signal: attempt?.signal,
    log,
    consent: async (req) => {
      if (isPrivate()) return false;
      return decidePartner(req);
    },
  });
}
function errorMessage(error) {
  if (error?.name === "AbortError" || error?.name === "TimeoutError")
    return "The turn stopped. Check the ledger before repeating a hold.";
  if (error instanceof TypeError)
    return "The connection failed. Verify the selected origin, CORS and network access. No fallback was used.";
  if (error instanceof SyntaxError)
    return "A response was not valid JSON. The turn has stopped.";
  return error?.message?.slice(0, 240) || "Unable to continue this turn.";
}
async function resolve() {
  const res = await fetch("./agent-manifest.json", {
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw Error("The local agent manifest is unavailable.");
  const config = await res.json();
  if (
    config.networks?.[0]?.name !== "prop_relay" ||
    !Array.isArray(config.allowed_peers) ||
    config.allowed_peers.length !== 1
  )
    throw Error("Unexpected local profile.");
  partner = new URL(config.allowed_peers[0]).origin;
  if (config.llm_router.byok_router !== defaults.router)
    throw Error("Unrecognized publisher route.");
  graph = await loadSite(new Turn({ origin, partner }), network);
  log(
    "ready",
    "Two local agents · 4 registered site actions · no partner contact yet",
  );
}
async function link() {
  if (isPrivate()) {
    bubble("The private catalog stays separate from partner sites.");
    return;
  }
  if (busy) return;
  if (linked()) {
    desk.detach();
    clean();
    log("removed", "Removed partner inventory from the planner.");
    return;
  }
  if (!begin()) return;
  try {
    if (!graph) await resolve();
    const t = turn();
    const spec = graph.tools.get(graph.front).find((x) => x.kind === "peer");
    const rows = await connectPeer(t, spec.url);
    t.check();
    desk.attach(rows);
    const view = desk.preview();
    bubble(
      rows.length +
        " public records checked and joined." +
        (view.ok
          ? " The new kit costs $" +
            view.cost +
            " with " +
            view.match +
            " period matches."
          : " There is still no complete kit."),
    );
    log(
      "succeeded",
      "Joined " +
        rows.length +
        " public records · " +
        t.counts.contacts +
        " permitted contacts",
    );
  } catch (e) {
    log("stopped", "No new partner stock");
    bubble(errorMessage(e), "failure");
  } finally {
    finish();
  }
}
function forget() {
  router = null;
  $("#key").value = "";
  $("#keyError").textContent = "";
  $("#forget").hidden = true;
  $("#keys").hidden = false;
  $("#model").hidden = isPrivate();
  text("#mode", "On-device planner");
  text(
    "#providerLabel",
    base.includes("openrouter")
      ? "OpenRouter key · optional"
      : offline()
        ? "Local model · no key"
        : "OpenAI key · optional",
  );
  $("#key").disabled = offline();
  text(
    "#terms",
    offline()
      ? "Use a local, CORS-enabled chat endpoint. No key is sent."
      : "Connect to send prompts, tool results and your key to the chosen provider. Fees may apply. Key held in memory.",
  );
  clean();
}
function activate() {
  try {
    if (busy || isPrivate())
      throw Error("External models are unavailable here.");
    router = provider({ base, model, key: $("#key").value.trim(), origin });
    $("#key").value = "";
    $("#keys").hidden = true;
    $("#forget").hidden = false;
    text("#mode", model);
    text(
      "#terms",
      "Messages, published agent instructions and tool results go to " +
        new URL(base).host +
        ". The key is held in memory only.",
    );
    text("#keyError", "");
    history = [];
    output.replaceChildren();
    bubble(
      "Model route selected. Send a question to test " +
        model +
        ". Partner and hold approvals stay on this page.",
    );
    log("router", "Selected " + new URL(base).origin);
  } catch (e) {
    text("#keyError", errorMessage(e));
  }
}
function configure() {
  const box = openPanel("Choose inference", "Optional browser route");
  const choices = Object.fromEntries(routes.map((r) => [r, r]));
  if (location.hostname === "127.0.0.1")
    choices["http://127.0.0.1:9931/v1"] = "Local model · 127.0.0.1:9931";
  const choice = makeSelect(choices, base),
    name = el("input");
  choice.id = "router";
  name.id = "modelID";
  name.value = model;
  name.maxLength = 120;
  name.autocomplete = "off";
  name.spellcheck = false;
  choice.onchange = () => {
    name.value =
      choice.value === routes[0]
        ? defaults.model
        : choice.value === routes[1]
          ? "gpt-4.1-mini"
          : "qwen35";
  };
  const error = el("p", "", "alert");
  const apply = button(
    "Use these settings",
    () => {
      if (!/^[\w.\/:-]{1,120}$/.test(name.value)) {
        error.textContent = "Provide a valid chat model ID.";
        return;
      }
      base = choice.value;
      model = name.value;
      forget();
      closePanel();
      if (offline()) activate();
      else $("#key").focus();
    },
    "mainBtn",
  );
  box.append(
    el(
      "p",
      "The on-device option uses a small intent classifier and a tool policy. It runs without an account. For open-ended questions you can use your own language model provider. Choose a model with tool calling and streaming.",
    ),
    field("Router base URL", choice),
    field("Model ID", name),
    el(
      "p",
      "Changing settings discards this conversation and any active key. Only connect with a restricted, revocable key intended for use in your own browser. Do not enter private material. Each turn is limited to 20 inference calls, 24 tool calls and 120 seconds. A selected provider can charge for usage.",
    ),
    error,
    apply,
  );
}
async function ask(value) {
  const question = value.trim();
  if (!question || question.length > 1600 || busy) return;
  if (
    $("#key").value ||
    /(?:sk-(?:or-)?[a-z0-9_-]{16,}|ghp_[a-z0-9]{20,}|bearer\s+\S{10,})/i.test(
      question,
    )
  ) {
    text(
      "#keyError",
      "Keep credentials out of chat. Connect or clear the key field first.",
    );
    return;
  }
  text("#keyError", "");
  text("#toast", "");
  $("#question").value = "";
  if (!begin()) return;
  const client = router || local;
  if ($(".welcome")) $(".welcome").remove();
  bubble(question, "user");
  const { p, line } = bubble("Checking the published network…");
  let delta = "";
  const reported = [];
  try {
    if (!graph) await resolve();
    const t = turn();
    const runResult = await run({
      turn: t,
      desk,
      actions,
      question,
      history,
      graph,
      invoke: client,
      onDelta: (v) => {
        delta += v;
        p.textContent = delta.slice(0, 6000);
        output.scrollTop = output.scrollHeight;
      },
      onEvidence: (e) => {
        reported.push(e);
        if (e.action === "website_hold_current") ui.wrote(e.result);
      },
    });
    p.textContent = runResult.text;
    history.push(
      { role: "user", content: question },
      { role: "assistant", content: runResult.text },
    );
    history = history.slice(-6);
    const preview = reported.find(
      (r) => r.action === "website_compare_run" && r.result.run,
    )?.result;
    if (preview) {
      const { cap, goal, van } = preview.run;
      if (
        ["cap", "goal", "van"].some((k) => desk.view.q[k] !== preview.run[k])
      ) {
        const apply = button(
          "Use this preview",
          () => {
            if (desk.view.rev !== preview.revision) {
              apply.disabled = true;
              bubble("The brief changed. Request a fresh quote.");
              return;
            }
            ui.adjust({ cap, goal, van });
            apply.disabled = true;
            bubble(
              "Preview applied. " +
                (desk.view.plan.ok
                  ? "The kit on the desk now reflects it."
                  : "No kit meets these limits."),
            );
          },
          "inText",
        );
        line.append(apply);
      }
    }
    const counts = runResult.counts;
    const info = button(
      counts.agents +
        " agent" +
        (counts.agents === 1 ? "" : "s") +
        " · " +
        counts.actions +
        " calls · " +
        (router ? "external route" : "local intent model"),
      report,
      "traceLink",
    );
    line.append(info);
  } catch (e) {
    p.textContent = errorMessage(e);
    line.classList.add("failure");
    log(
      "stopped",
      "Turn stopped. Inspect the ledger before repeating any write.",
    );
  } finally {
    for (const item of reported.filter(
      (r) => r.action === "website_hold_current",
    )) {
      const s = item.result;
      line.append(
        el(
          "strong",
          s.ok ? "Ledger · " + s.receipt : "Ledger · " + s.status,
          "ledgerNote",
        ),
      );
    }
    finish();
    output.scrollTop = output.scrollHeight;
    $("#question").focus({ preventScroll: true });
  }
}
function report() {
  $("#logs").classList.remove("active");
  const box = openPanel("Agent log", "Evidence from this tab");
  box.append(
    el(
      "p",
      "This view records agent names, outcomes and network destinations. No credentials, prompts or private inventory are included. Partner agents execute in this page. Only the local ledger can verify a hold.",
    ),
  );
  const bar = el("div", undefined, "controls");
  bar.append(
    button("Save log", () =>
      save("prop-relay-log.json", {
        at: new Date().toISOString(),
        events: logbook,
      }),
    ),
    button("Run guard checks", guardChecks),
  );
  box.append(bar);
  const list = el("ol", undefined, "timeline");
  for (const entry of logbook.slice().reverse()) {
    const li = el("li");
    li.append(
      el("span", entry.at.slice(11, 19) + " UTC · " + entry.kind, "mono"),
      el("p", entry.description),
    );
    list.append(li);
  }
  box.append(list);
}
async function guardChecks() {
  const box = openPanel(
    "Guard checks",
    "Isolated tests / zero external requests",
  );
  box.append(
    el(
      "p",
      "These are live tests of the same policy code against local fixtures. The fake transport stops before the network. They do not contact a provider or the partner.",
    ),
  );
  const sample = "https://exercise.invalid";
  const dummy = () => {
    throw Error("Unexpected external request");
  };
  const t = new Turn({
    origin,
    partner: sample,
    consent: () => false,
    fetcher: dummy,
    maxContacts: 1,
    maxRequests: 1,
  });
  const cases = [
    [
      "Origin declined",
      () => t.json(sample + "/agent-manifest.json", "Read inventory"),
      /denied/i,
    ],
    [
      "Missing network name",
      () => loadSite(t, origin + "/not_published"),
      /exact network/i,
    ],
    [
      "Cycle",
      () => t.enter(["stage_manager", "packing_desk"], "stage_manager"),
      /cycle/i,
    ],
    [
      "Model budget",
      () => {
        t.model();
        t.model();
      },
      /budget/i,
    ],
    [
      "Unlisted origin",
      () => t.accepts("https://unlisted.invalid/catalog"),
      /origin/i,
    ],
  ];
  for (const [name, fn, re] of cases) {
    let ok = false,
      reason = "No guard fired.";
    try {
      if (name === "Missing network name") {
        const { publication } = await import("./publication.mjs");
        const fixture = publication({ origin, partner: sample }).manifest;
        await loadSite(
          new Turn({
            origin,
            partner: sample,
            fetcher: async () => Response.json(fixture),
          }),
          origin + "/not_published",
        );
      } else await fn();
    } catch (e) {
      reason = e.message;
      ok = re.test(reason);
    }
    const item = el("article", undefined, "record");
    item.append(
      el("strong", name + " · " + (ok ? "blocked" : "review needed")),
      el("p", reason),
    );
    box.append(item);
  }
}
function guide() {
  const box = openPanel("Find a four-piece kit", "How to use Prop Relay");
  const sections = [
    [
      "1. Set the brief",
      "Choose a period, a vehicle and a budget. Dates include pickup and return. Each sample set needs a seat, a light, a phone and a case. Click a prop to lock an alternative.",
    ],
    [
      "2. Test a difficult cap",
      "Change the cap to $50. No house-only kit can do it for the default run. Link Lantern Loft to test its separate public stock service. Each third-party contact needs consent unless you choose this turn’s batch of public reads.",
    ],
    [
      "3. Check every position",
      "With both rooms active, compare pickup costs to see exactly when a detour changes the winning kit. The van diagram is a mathematical layout for a clear rectangle. Inspect floor positions and rejection counts. Ask a qualified crew member to check physical safety and actual vehicle clearances.",
    ],
    [
      "4. Keep a local hold",
      "An approved kit occupies these dates in the current browser profile only. The next kit will use other stock. Releasing also requires your approval. The service never contacts an owner or accepts money.",
    ],
    [
      "5. Bring real dimensions",
      "Open Prop room and download the example JSON. Use your own public item labels. Imported stock is isolated from the partner and external inference.",
    ],
    [
      "6. Check the agent path",
      "Ask a short English question. The built-in classifier chooses a bounded tool workflow. External models are optional. View the Agent log for tool calls and reproducible guard checks. Do not rely on model statements as proof of a write.",
    ],
  ];
  for (const [title, p] of sections) box.append(el("h3", title), el("p", p));
}
ui = setupDesk({ desk, link, log, isBusy: () => busy, onReset: forget });
$("#question").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("#talk").requestSubmit();
  }
};
$("#talk").onsubmit = (e) => {
  e.preventDefault();
  ask($("#question").value);
};
$("#keys").onsubmit = (e) => {
  e.preventDefault();
  activate();
};
for (const b of document.querySelectorAll("[data-say]"))
  b.onclick = () => ask(b.dataset.say);
$("#config").onclick = configure;
$("#forget").onclick = forget;
$("#clearChat").onclick = clean;
$("#logs").onclick = report;
$("#guide").onclick = guide;
symbols();
ui.render();
clean();
await ui.sync();
try {
  await resolve();
} catch (e) {
  bubble(errorMessage(e), "failure");
}
import "./narrow.css";
