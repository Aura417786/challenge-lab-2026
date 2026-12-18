import test from "node:test";
import assert from "node:assert/strict";
import { publication } from "../src/publication.mjs";
import {
  loadSite,
  assertGraph,
  Turn,
  toolset,
  validateArgs,
} from "../src/protocol.mjs";
import { listInventory } from "../src/mcp.mjs";
import { reply } from "../server/mcp.mjs";
import { provider, decodeModel } from "../src/inference.mjs";
import { loft } from "../src/loft.mjs";

const origin = "https://stage.example",
  partner = "https://loft.example";
const home = publication({ origin, partner });
const peer = publication({ origin: partner, loft: true });
const make = (options = {}) =>
  new Turn({
    origin,
    partner,
    consent: async () => true,
    log: () => {},
    ...options,
  });
const serve = async (url, init) => {
  const u = new URL(url);
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.ok(!new Headers(init.headers).has("authorization"));
  if (u.pathname === "/stock-service") return reply(new Request(u.href, init));
  const page = (u.origin === partner ? peer : home).files[u.pathname.slice(1)];
  return page ? Response.json(page) : new Response("Missing", { status: 404 });
};
test("load the exact network without executing external code", async () => {
  const contacts = [];
  const t = make({
    fetcher: serve,
    consent: async (details) => {
      contacts.push(details);
      return true;
    },
  });
  const n = await loadSite(t, partner + "/loft_inventory");
  assert.equal(n.front, "loft_keeper");
  assert.equal(contacts.length, 2);
  assert.ok(contacts.every((x) => x.origin === partner));
  assert.ok(!Object.hasOwn(n, "router"));
  assert.equal(toolset(n, n.front).map((x) => x.name)[0], "list_stock");
  await assert.rejects(loadSite(t, partner + "/other"), /exact network/i);
});
test("declining the first contact or requesting a redirect never sends another request", async () => {
  let calls = 0;
  await assert.rejects(
    loadSite(
      make({
        fetcher: async () => {
          calls++;
        },
        consent: () => false,
      }),
      partner + "/loft_inventory",
    ),
    /denied/i,
  );
  await assert.rejects(
    loadSite(
      make({
        fetcher: async () => {
          calls++;
          return Response.redirect("https://away.example/");
        },
      }),
      partner + "/loft_inventory",
    ),
    /response|redirect/i,
  );
  await assert.rejects(
    loadSite(
      make({ fetcher: serve }),
      "https://stage.example.evil.org/loft_inventory",
    ),
    /origin/i,
  );
  assert.equal(calls, 1);
});
test("same-origin actions work and a malformed graph fails before inference", async () => {
  const local = await loadSite(
    make({ fetcher: serve }),
    origin + "/prop_relay",
  );
  assert.equal(local.agents.size, 2);
  assert.ok(
    toolset(local, local.front).some((t) => t.name === "website_hold_current"),
  );
  for (const alter of [
    (x) => x.tools.push(x.tools[0]),
    (x) => x.tools[0].tools.push("outside"),
    (x) => x.tools[1].tools.push("stage_manager"),
    (x) => (x.tools[0].instructions = ""),
    (x) => (x.tools[0].class = "extension"),
    (x) => (x.tools[0].allow = { sly_data: true }),
    (x) =>
      (x.tools[1].function.parameters = {
        type: "object",
        properties: {},
        required: ["never"],
      }),
    (x) => (x.tools[1].tools = ["https://unlisted.example/n"]),
    (x) => (x.bundle = "https://unlisted.example/tool.js"),
  ]) {
    const graph = structuredClone(home.network);
    alter(graph);
    assert.throws(() =>
      assertGraph(home.manifest, graph, origin + "/prop_relay", make()),
    );
  }
});
test("bounded turns reject excess contacts before opening the next connection", async () => {
  let count = 0;
  const t = make({
    maxContacts: 1,
    fetcher: async (...a) => {
      count++;
      return serve(...a);
    },
  });
  await assert.rejects(loadSite(t, partner + "/loft_inventory"), /budget/i);
  assert.equal(count, 1);
});
test("MCP discovery and call are independently permissioned and scope carries no private data", async () => {
  const seen = [];
  const t = make({
    fetcher: async (url, init) => {
      seen.push(JSON.parse(init.body));
      return serve(url, init);
    },
  });
  const stock = await listInventory(t, partner + "/stock-service");
  assert.deepEqual(stock, loft);
  assert.deepEqual(
    seen.map((x) => x.method),
    ["initialize", "notifications/initialized", "tools/list", "tools/call"],
  );
  assert.deepEqual(seen.at(-1).params.arguments, {});
  assert.equal(JSON.stringify(seen).includes("sly_data"), false);
  let count = 0;
  const r = make({ fetcher: serve, consent: () => ++count < 4 });
  await assert.rejects(listInventory(r, partner + "/stock-service"), /denied/i);
  assert.equal(count, 4);
});
test("aliases cannot bypass argument checks", () => {
  const schema = {
    type: "object",
    properties: {
      x: { type: "integer" },
      y: { type: "string", enum: ["a", "b"] },
    },
    required: ["x"],
  };
  for (const args of [
    { x: "1" },
    { x: 1, y: "z" },
    { x: 1, secret: true },
    {},
    null,
    [],
    { x: Infinity },
  ])
    assert.throws(() => validateArgs(schema, args));
  assert.deepEqual(validateArgs(schema, { x: 1, y: "a" }), { x: 1, y: "a" });
});
test("stream chunks preserve unicode, partial tool names, argument fragments and closure", async () => {
  const frames = [
    { content: "Hello ✨" },
    {
      tool_calls: [
        {
          index: 0,
          id: "x1",
          function: { name: "website_get", arguments: "{" },
        },
      ],
    },
    { tool_calls: [{ index: 0, function: { name: "_plan", arguments: "}" } }] },
  ];
  const bytes = new TextEncoder().encode(
    frames
      .map(
        (d) =>
          "data: " +
          JSON.stringify({ choices: [{ index: 0, delta: d }] }) +
          "\r\n\r\n",
      )
      .join("") + "data: [DONE]\n\n",
  );
  const stream = new ReadableStream({
    start(c) {
      for (const n of bytes) c.enqueue(Uint8Array.of(n));
      c.close();
    },
  });
  const seen = [];
  const data = await decodeModel(
    new Response(stream, { headers: { "Content-Type": "text/event-stream" } }),
    (s) => seen.push(s),
  );
  assert.equal(data.tool_calls[0].function.name, "website_get_plan");
  assert.equal(data.tool_calls[0].function.arguments, "{}");
  assert.equal(seen.join(""), "Hello ✨");
  await assert.rejects(
    decodeModel(
      new Response("data: {oops}\n\n", {
        headers: { "Content-Type": "text/event-stream" },
      }),
    ),
  );
});
test("provider key is restricted to explicit router authorization and never enters messages", async () => {
  const args = {
    base: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4.1-mini",
    key: "LOCAL_TEST_TOKEN",
    origin,
  };
  for (const base of [
    "https://router.example",
    "https://api.openai.com/v1?debug",
    "https://example.org@api.openai.com/v1",
    "http://127.0.0.1:9901/v1",
  ])
    assert.throws(() => provider({ ...args, base }));
  assert.throws(() => provider({ ...args, key: "" }));
  let count = 0;
  const invoke = provider({
    ...args,
    fetcher: async (url, opts) => {
      count++;
      assert.equal(url, args.base + "/chat/completions");
      assert.equal(
        new Headers(opts.headers).get("Authorization"),
        "Bearer " + args.key,
      );
      assert.ok(!opts.body.includes(args.key));
      assert.equal(opts.redirect, "error");
      return Response.json({
        choices: [{ message: { role: "assistant", content: "Hello" } }],
      });
    },
  });
  assert.equal(
    (await invoke({ messages: [{ role: "user", content: "Hi" }], tools: [] }))
      .content,
    "Hello",
  );
  await assert.rejects(
    invoke({ messages: [{ role: "user", content: args.key }], tools: [] }),
  );
  assert.equal(count, 1);
});
