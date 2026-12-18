import { validateCatalog } from "./stock.mjs";
const version = "2025-06-18";
export async function listInventory(turn, endpoint) {
  let count = 0;
  const request = async (method, params, note = false) => {
    const id = ++count;
    const body = { jsonrpc: "2.0", ...(note ? {} : { id }), method, params };
    const res = await turn.json(
      endpoint,
      "MCP " + method + " · public catalog only",
      {
        method: "POST",
        headers: {
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json",
          ...(id === 1 ? {} : { "MCP-Protocol-Version": version }),
        },
        body: JSON.stringify(body),
      },
      note,
    );
    if (note) return;
    if (res?.id !== id || res?.jsonrpc !== "2.0" || res.error || !res.result)
      throw Error("Invalid MCP response. No catalog joined.");
    return res.result;
  };
  const init = await request("initialize", {
    protocolVersion: version,
    capabilities: {},
    clientInfo: { name: "prop-relay", version: "1.0.0" },
  });
  if (init.protocolVersion !== version || !init.capabilities?.tools)
    throw Error("The catalog does not expose compatible MCP tools.");
  await request("notifications/initialized", {}, true);
  const data = await request("tools/list", {});
  if (!Array.isArray(data.tools) || data.nextCursor)
    throw Error("Unsupported MCP directory.");
  const found = data.tools.filter((t) => t?.name === "list_stock");
  if (
    found.length !== 1 ||
    !found[0].annotations?.readOnlyHint ||
    found[0].inputSchema?.type !== "object" ||
    Object.keys(found[0].inputSchema?.properties || {}).length
  )
    throw Error("A single read-only, argument-free stock tool is required.");
  const result = await request("tools/call", {
    name: "list_stock",
    arguments: {},
  });
  if (result.isError) throw Error("The stock tool declined the request.");
  const s = result.structuredContent ?? JSON.parse(result.content[0].text);
  if (
    s?.units?.money !== "USD" ||
    s.units?.dimensions !== "cm" ||
    s.units?.mass !== "kg"
  )
    throw Error("The catalog units are incompatible.");
  return validateCatalog(s.stock, "loft");
}
