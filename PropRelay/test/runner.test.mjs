import test from "node:test";
import assert from "node:assert/strict";
import { Desk, MemoryBook } from "../src/desk.mjs";
import { catalog } from "../site-actions.js";
import { Turn, loadSite } from "../src/protocol.mjs";
import { publication } from "../src/publication.mjs";
import { run } from "../src/runner.mjs";
import { reply } from "../server/mcp.mjs";
const origin = "https://host.example",
  partner = "https://peer.example";
const basic = publication({ origin, partner }),
  external = publication({ origin: partner, loft: true });
const make = async (allow = true, decide = () => false) => {
  const requests = [];
  const turn = new Turn({
    origin,
    partner,
    consent: () => allow,
    fetcher: async (url, opts) => {
      requests.push({ url, body: opts.body });
      const target = new URL(url);
      if (target.pathname === "/stock-service")
        return reply(new Request(url, opts));
      const page = (target.origin === origin ? basic : external).files[
        target.pathname.slice(1)
      ];
      return Response.json(page);
    },
  });
  const desk = new Desk(new MemoryBook());
  const graph = await loadSite(turn, origin + "/prop_relay");
  return {
    turn,
    graph,
    desk,
    actions: catalog(desk, decide),
    requests,
    question: "Private reference 3001.",
  };
};
const call = (name, args = {}) => ({
  role: "assistant",
  content: null,
  tool_calls: [
    {
      id: crypto.randomUUID(),
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
const end = (content) => ({ role: "assistant", content });
test("a local specialist observes the same quote as the user", async () => {
  const p = await make();
  const order = [];
  const queue = [
    call("packing_desk", { request: "Test the limit" }),
    call("website_compare_run", { cap: 50 }),
    end("No kit at $50."),
    end("The floor is $53."),
  ];
  const r = await run({
    ...p,
    invoke: async ({ agent, messages }) => {
      order.push(agent);
      if (queue.length === 2)
        assert.equal(JSON.parse(messages.at(-1).content).floor, 53);
      return queue.shift();
    },
  });
  assert.deepEqual(order, [
    "stage_manager",
    "packing_desk",
    "packing_desk",
    "stage_manager",
  ]);
  assert.equal(r.evidence[0].outcome, "failed");
  assert.equal(p.desk.view.q.cap, 85);
});
test("the caller runs a peer agent with a fresh context and no reconfiguration", async () => {
  const p = await make();
  const queue = [
    call("loft_inventory", { request: p.question }),
    call("list_stock"),
    end("The stock is ready."),
    call("website_get_plan"),
    end("Done."),
  ];
  const r = await run({
    ...p,
    history: [{ role: "user", content: "Private history" }],
    invoke: async ({ agent, messages, tools }) => {
      if (agent === "loft_keeper") {
        assert.doesNotMatch(JSON.stringify(messages), /Private|3001/);
        assert.deepEqual(
          tools.map((x) => x.function.name),
          ["list_stock"],
        );
      }
      return queue.shift();
    },
  });
  assert.doesNotMatch(JSON.stringify(p.requests), /Private|3001/);
  assert.equal(r.evidence.at(-1).result.cost, 49);
  assert.equal(r.counts.contacts, 6);
});
test("contact denial stops the peer before any request", async () => {
  const p = await make(false);
  await assert.rejects(
    run({
      ...p,
      invoke: async () => call("loft_inventory", { request: "inventory" }),
    }),
    /denied/i,
  );
  assert.equal(p.requests.length, 2);
  assert.equal(p.desk.view.stock.length, 12);
});
test("on any outcome there is just one hold proposal in a turn", async () => {
  let reviews = 0;
  const p = await make(true, () => {
    reviews++;
    return false;
  });
  await assert.rejects(
    run({ ...p, invoke: async () => call("website_hold_current") }),
    /already/,
  );
  assert.equal(reviews, 1);
  assert.equal(p.desk.view.holds.length, 0);
});
test("the model cannot choose undeclared tools, exceed a call limit or invent a successful ledger entry", async () => {
  const p = await make();
  await assert.rejects(
    run({ ...p, invoke: async () => call("delete_record") }),
    /Unpublished/,
  );
  p.turn.maxRequests = 2;
  await assert.rejects(
    run({ ...p, invoke: async () => call("website_get_plan") }),
    /budget/,
  );
  assert.equal(p.desk.view.holds.length, 0);
});

async function replay(queue, mutate) {
  const p = await make();
  let seen = "";
  const result = await run({
    ...p,
    onDelta: (s) => {
      seen += s;
    },
    invoke: async ({ onText }) => {
      onText("Unsafe teaser: swap a lamp for a phone at $9.");
      if (queue.length === 1) mutate?.(p.desk);
      return queue.shift();
    },
  });
  assert.equal(seen, result.text);
  assert.doesNotMatch(seen, /Unsafe teaser|swap|\$9\b|PR-FICTION|stockpile/);
  return result;
}
test("visible streams and final quote come from four checked roles, even when the model invents a swap", async () => {
  const { text } = await replay([
    call("website_get_plan"),
    end("Swap a lamp for a phone at $9."),
  ]);
  assert.match(text, /\$77\b/);
  for (const id of ["A-01", "B-01", "C-01", "D-01"])
    assert.ok(text.includes(id));
  assert.match(text, /\$26\b/);
  assert.match(text, /\$18\b/);
});
test("with no actions even a fabricated receipt never reaches the page", async () => {
  const { text } = await replay([end("Hold PR-FICTION.")]);
  assert.match(text, /no .*verified|no .*checked/i);
});
test("a real denial overrides a fictional success", async () => {
  const { text } = await replay([
    call("website_hold_current"),
    end("Hold PR-FICTION."),
  ]);
  assert.match(text, /declined/);
});
test("retired stock or an edited brief cannot leave an old price on the page", async () => {
  const { text } = await replay(
    [call("website_get_plan"), end("The price is $77.")],
    (desk) => desk.adjust({ cap: 49 }),
  );
  assert.doesNotMatch(text, /\$77/);
  assert.match(text, /changed|expired/i);
});
test("two genuine quotes show their separate ceilings, terms and outcomes", async () => {
  const { text } = await replay([
    call("packing_desk", { request: "Compare two limits." }),
    call("website_compare_run", { cap: 50 }),
    call("website_compare_run", { cap: 85 }),
    end("stockpile!"),
    end("stockpile!"),
  ]);
  for (const price of [50, 53, 85, 77])
    assert.ok(text.includes("$" + price), text);
});
test("stock names cannot be composed by the model", async () => {
  const { text } = await replay([
    call("packing_desk", { request: "List phones." }),
    call("website_list_props", { role: "phone" }),
    end("stockpile!"),
    end("stockpile!"),
  ]);
  assert.match(text, /C-01/);
  assert.doesNotMatch(text, /A-01/);
});
test("a short provider status travels separately from results and history", async () => {
  const ack = "Batch 4 complete. Studio-t921-print";
  const result = await replay([call("website_get_plan"), end(ack)]);
  assert.equal(result.note, ack);
  assert.doesNotMatch(result.text, /Studio-t921/);
});
test("provider progress messages cannot make commitments or introduce a prop", async () => {
  for (const raw of [
    "Hold confirmed.",
    "Reference PR-FICTION",
    "Lamp $10",
    "Hold-saved",
    "Request 7 complete. Hold-923-approved",
    "OK. Send the cash now.",
    "Done.\\nhttps://example.org",
    "Plan accepted",
    "Seat is free.",
    "Ready. C-01",
  ]) {
    const result = await replay([end(raw)]);
    assert.equal(result.note, "", raw);
  }
});
