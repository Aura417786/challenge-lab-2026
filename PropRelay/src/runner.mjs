import { loadSite, validateArgs, toolset } from "./protocol.mjs";
import { listInventory } from "./mcp.mjs";

const publish = ({ name, description, parameters }) => ({
  type: "function",
  function: { name, description, parameters },
});
const str = (s) => (typeof s === "string" ? s.trim() : "");
function toolContent(data) {
  const json = JSON.stringify(data);
  if (!json || json.length > 32768)
    throw Error("Tool output exceeded the size budget.");
  return json;
}
export async function connectPeer(turn, endpoint) {
  const other = await loadSite(turn, endpoint);
  if (!other.peer) throw Error("A distinct published partner is required.");
  const tool = toolset(other, other.front).find(
    (x) => x.kind === "mcp" && x.name === "list_stock",
  );
  if (!tool) throw Error("Partner did not publish the expected stock service.");
  const stock = await listInventory(turn, tool.url);
  turn.check();
  return stock;
}
export async function run({
  turn,
  graph,
  desk,
  actions,
  question,
  history = [],
  invoke,
  onDelta = () => {},
  onEvidence = () => {},
}) {
  if (!str(question) || question.length > 1600)
    throw Error("Keep requests between 1 and 1,600 characters.");
  let attempted = false;
  const current = desk.view.rev;
  let allowedRevision = current;
  const evidence = [];
  function record(x) {
    evidence.push(x);
    onEvidence(x);
  }
  async function agent(site, id, request, path = []) {
    const definition = site.agents.get(id);
    if (!definition) throw Error("Missing agent.");
    const route = turn.enter(path, site.endpoint + "#" + id);
    turn.log("agent", id + " · in this browser");
    const list = toolset(site, id);
    const tools = list.map(publish);
    const context = path.length
      ? []
      : history
          .slice(-6)
          .filter((m) => ["user", "assistant"].includes(m.role))
          .map((m) => ({
            role: m.role,
            content: str(m.content).slice(0, 1150),
          }));
    const messages = [
      { role: "system", content: definition.instructions },
      ...context,
      { role: "user", content: request },
    ];
    for (let step = 0; step < site.steps; step++) {
      turn.model();
      const out = await invoke({
        messages,
        tools,
        signal: turn.signal,
        onText: path.length ? () => {} : onDelta,
        agent: id,
      });
      turn.check();
      if (!out?.tool_calls?.length) {
        if (!str(out?.content))
          throw Error("Empty reply. No outcome verified.");
        return out.content.slice(0, 6000);
      }
      if (out.tool_calls.length > 8) throw Error("Tool batch too large.");
      messages.push(out);
      for (const call of out.tool_calls) {
        turn.action();
        const target = list.find((d) => d.name === call.function.name);
        if (!target) throw Error("Unpublished capability. Request stopped.");
        const args = validateArgs(
          target.parameters,
          JSON.parse(call.function.arguments || "{}"),
        );
        turn.log("tool", id + " → " + target.name);
        let result;
        if (target.kind === "agent") {
          const answer = await agent(site, target.name, args.request, route);
          result = { ok: true, agent: target.name, answer };
        } else if (target.kind === "action") {
          if (site.peer) throw Error("Partner actions are isolated.");
          const handler = actions.get(target.name);
          if (!handler || handler.effect !== target.effect)
            throw Error("Unregistered local action.");
          if (target.effect !== "read") {
            if (attempted)
              throw Error(
                "A hold was already proposed in this turn. Check the ledger.",
              );
            attempted = true;
          }
          result = await handler.execute(args, {
            expected: allowedRevision,
            signal: turn.signal,
          });
          const outcome = result.status ?? (result.ok ? "succeeded" : "failed");
          turn.log(outcome, target.name + " · " + outcome);
          record({ action: target.name, outcome, result });
          if (outcome === "unknown")
            throw Error(
              "Outcome unknown. Inspect the ledger. No retry was made.",
            );
        } else if (target.kind === "peer") {
          // No history, request arguments, private context, routes or actions are passed to the peer.
          const peer = await loadSite(turn, target.url);
          result = {
            ok: true,
            agent: peer.front,
            answer: await agent(
              peer,
              peer.front,
              "Read the public prop catalog.",
              route,
            ),
          };
        } else if (target.kind === "mcp") {
          if (!site.peer)
            throw Error(
              "Use the separate inventory network to load partner stock.",
            );
          const stock = await listInventory(turn, target.url);
          turn.check();
          if (desk.view.rev !== allowedRevision)
            throw Error("The desk changed while reading the inventory.");
          desk.attach(stock);
          allowedRevision = desk.view.rev;
          result = {
            ok: true,
            stock: stock.map(({ id, name, role, w, d, h, kg, fee, off }) => ({
              id,
              name,
              role,
              cm: [w, d, h],
              kg,
              fee,
              off,
            })),
          };
          record({
            action: "list_stock",
            outcome: "succeeded",
            result: { count: stock.length },
          });
          turn.log(
            "succeeded",
            stock.length + " checked stock entries joined for this tab",
          );
        } else throw Error("Unsupported tool.");
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: toolContent(result),
        });
      }
    }
    throw Error("Agent step budget reached. Check the action records.");
  }
  const text = await agent(graph, graph.front, question);
  return { text, evidence, counts: turn.counts };
}
