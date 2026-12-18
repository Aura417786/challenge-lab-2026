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
      if (target.pathname === "/stock-service") return reply(new Request(url, opts));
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
