import test from "node:test";
import assert from "node:assert/strict";
import { Desk, MemoryBook } from "../src/desk.mjs";
import { catalog } from "../site-actions.js";
import { Turn, loadSite } from "../src/protocol.mjs";
import { publication } from "../src/publication.mjs";
import { run } from "../src/runner.mjs";
import { local, route } from "../src/local.mjs";
import { reply } from "../server/mcp.mjs";
test("intent errors cannot directly authorize a write, network request or real transaction", () => {
  for (const input of [
    "never send this",
    "who built the theatre?",
    "reserve a hotel",
    "do not reserve these",
    "Don’t hold that kit",
    "What if I reserve this?",
    "Please charge my card",
    "Hold the cheapest kit for $30",
    "Hold it tomorrow",
    "how to reserve?",
    "discard my catalog",
  ])
    assert.ok(!["hold", "partner"].includes(route(input).kind), input);
  for (const input of ["Hold the current kit", "Place a hold", "Reserve it"])
    assert.equal(route(input).kind, "hold", input);
  assert.equal(route("A plan under $50").args.cap, 49);
  assert.equal(route("What fits for $50?").args.cap, 50);
});
test("offline route reaches the actual quote, specialist, partner, held state and post-hold replacement", async () => {
  const origin = "https://main.example",
    partner = "https://loft.example";
  const main = publication({ origin, partner }),
    peer = publication({ origin: partner, loft: true });
  const turn = new Turn({
    origin,
    partner,
    consent: () => true,
    fetcher: async (url, opts) => {
      const u = new URL(url);
      if (u.pathname === "/stock-service") return reply(new Request(url, opts));
      return Response.json(
        (u.origin === origin ? main : peer).files[u.pathname.slice(1)],
      );
    },
  });
  const graph = await loadSite(turn, origin + "/prop_relay");
  const desk = new Desk(new MemoryBook());
  let decisions = 0;
  const ask = async (question) => {
    const t = new Turn({
      origin,
      partner,
      consent: () => true,
      fetcher: turn.fetcher,
    });
    return run({
      turn: t,
      graph,
      desk,
      actions: catalog(desk, () => {
        decisions++;
        return true;
      }),
      question,
      invoke: local,
    });
  };
  assert.match((await ask("What fits for $50?")).text, /\$53/);
  desk.adjust({ cap: 50 });
  assert.match((await ask("Check Lantern Loft")).text, /\$49/);
  assert.equal(decisions, 0);
  assert.match((await ask("Hold the current kit")).text, /Local hold PR-/);
  assert.equal(decisions, 1);
  assert.equal(desk.view.holds.length, 1);
  const after = await ask("What fits this run?");
  assert.match(after.text, /\$46/);
  assert.ok(
    desk.view.plan.best.items.every(
      (i) => !desk.view.holds[0].ids.includes(i.id),
    ),
  );
});
