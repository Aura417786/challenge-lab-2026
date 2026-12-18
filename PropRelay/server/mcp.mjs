import { loft } from "../src/loft.mjs";
export const protocol = "2025-06-18";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const description =
  "Return Lantern Loft’s public demonstration prop cases as a read-only catalog with cm, kg and USD. Takes no personal inputs.";
export async function reply(req) {
  const empty = (status) => new Response(null, { status, headers });
  const origin = req.headers.get("Origin");
  if (
    origin &&
    !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(origin) &&
    !/^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(origin)
  )
    return empty(403);
  if (req.method === "OPTIONS") return empty(204);
  if (req.method !== "POST") return empty(405);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return empty(415);
  if (Number(req.headers.get("content-length") || 0) > 8192) return empty(413);
  const limit = req.headers.get("MCP-Protocol-Version");
  if (limit && limit !== protocol) return empty(400);
  let id = null;
  const respond = (fields, status = 200) =>
    Response.json({ jsonrpc: "2.0", id, ...fields }, { status, headers });
  const error = (code, message, status) =>
    respond({ error: { code, message } }, status);
  let body;
  try {
    const reader = req.body?.getReader();
    if (!reader) return empty(400);
    const decoder = new TextDecoder();
    let size = 0,
      wire = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return empty(413);
      }
      wire += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(wire + decoder.decode());
  } catch {
    return error(-32700, "Invalid JSON", 400);
  }
  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string")
    return error(-32600, "Invalid request", 400);
  if (body.method === "notifications/initialized" && body.id === undefined)
    return empty(202);
  if (
    !Number.isSafeInteger(body.id) &&
    !(typeof body.id === "string" && body.id.length <= 90)
  )
    return error(-32600, "Missing ID", 400);
  id = body.id;
  switch (body.method) {
    case "initialize":
      return respond({
        result: {
          protocolVersion: protocol,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "lantern-loft-catalog", version: "1.0.0" },
        },
      });
    case "ping":
      return respond({ result: {} });
    case "tools/list":
      return respond({
        result: {
          tools: [
            {
              name: "list_stock",
              description,
              inputSchema: {
                type: "object",
                properties: {},
                additionalProperties: false,
              },
              annotations: {
                title: "Read demonstration inventory",
                readOnlyHint: true,
                destructiveHint: false,
                idempotentHint: true,
                openWorldHint: false,
              },
            },
          ],
        },
      });
    case "tools/call": {
      const a = body.params?.arguments ?? {};
      if (
        body.params?.name !== "list_stock" ||
        typeof a !== "object" ||
        Array.isArray(a) ||
        Object.keys(a).length
      )
        return error(
          -32602,
          "Only list_stock with empty arguments is available",
        );
      const values = {
        units: { money: "USD", dimensions: "cm", mass: "kg" },
        stock: loft,
      };
      return respond({
        result: {
          content: [{ type: "text", text: JSON.stringify(values) }],
          structuredContent: values,
          isError: false,
        },
      });
    }
    default:
      return error(-32601, "Unknown method");
  }
}
