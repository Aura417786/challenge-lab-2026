export const routes = [
  "https://openrouter.ai/api/v1",
  "https://api.openai.com/v1",
];
const requireOk = (v, e = "Unreadable inference response.") => {
  if (!v) throw Error(e);
};
export function decodeTurn(text, calls) {
  const list = Array.from(calls);
  for (const c of list) {
    requireOk(
      c &&
        typeof c.id === "string" &&
        c.id.length <= 255 &&
        typeof c.function?.name === "string" &&
        typeof c.function?.arguments === "string" &&
        c.function.arguments.length < 16384,
      "Incomplete tool call.",
    );
  }
  requireOk(
    text.trim() || list.length,
    "The model returned neither an answer nor a call.",
  );
  requireOk(
    new Set(list.map((a) => a.id)).size === list.length && list.length <= 8,
    "Invalid tool call count or ID.",
  );
  return {
    role: "assistant",
    content: text || null,
    ...(list.length ? { tool_calls: list } : {}),
  };
}
export async function decodeModel(response, onText = () => {}) {
  requireOk(
    response.ok && !response.redirected,
    "The router returned HTTP " +
      response.status +
      ". Check model, credits, origin and key.",
  );
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    requireOk(Number(response.headers.get("content-length") || 0) < 1_048_576);
    const data = await response.json();
    const msg = data?.choices?.[0]?.message;
    requireOk(msg);
    const text = msg.content || "";
    requireOk(typeof text === "string" && text.length <= 20000);
    if (text) onText(text);
    return decodeTurn(text, msg.tool_calls || []);
  }
  let buffer = "",
    content = "",
    length = 0,
    finished = false;
  const calls = [];
  function frame(event) {
    const str = event
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!str) return;
    if (str === "[DONE]") {
      finished = true;
      return;
    }
    let data;
    try {
      data = JSON.parse(str);
    } catch {
      throw Error("Broken stream frame.");
    }
    requireOk(!data.error, "The selected model reported a streaming error.");
    const first = data.choices?.[0];
    if (!first) return;
    if (first.finish_reason === "length" || first.finish_reason === "error")
      throw Error("Model reply cut short.");
    if (["stop", "tool_calls"].includes(first.finish_reason)) finished = true;
    const part = first.delta || {};
    if (typeof part.content === "string" && part.content) {
      content += part.content;
      onText(part.content);
    }
    for (const call of part.tool_calls || []) {
      const i = call.index ?? 0;
      requireOk(Number.isInteger(i) && i >= 0 && i < 8);
      calls[i] ??= {
        id: "",
        type: "function",
        function: { name: "", arguments: "" },
      };
      const v = calls[i];
      if (call.id) v.id += call.id;
      if (call.function?.name) v.function.name += call.function.name;
      if (call.function?.arguments)
        v.function.arguments += call.function.arguments;
    }
  }
  const reader = response.body.getReader(),
    decode = new TextDecoder("utf8", { fatal: true });
  try {
    for (;;) {
      const res = await reader.read();
      if (res.done) break;
      length += res.value.length;
      requireOk(length <= 1048576, "Model response budget exceeded.");
      buffer += decode.decode(res.value, { stream: true });
      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop();
      for (const block of chunks) frame(block);
    }
    buffer += decode.decode();
    if (buffer.trim()) frame(buffer);
    requireOk(
      finished,
      "The inference stream stopped early. No draft action will run.",
    );
    return decodeTurn(content, calls);
  } finally {
    await reader.cancel().catch(() => {});
  }
}
// Credentials live only in this closure. The input and its echo are never persisted.
export function provider({ base, model, key = "", origin, fetcher = fetch }) {
  const local =
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) &&
    /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(base);
  requireOk(local || routes.includes(base), "Choose a permitted model route.");
  requireOk(
    typeof model === "string" && /^[\w.\/:-]{1,125}$/.test(model),
    "Choose a valid model ID.",
  );
  requireOk(
    local || (typeof key === "string" && key.trim().length > 0),
    "Enter the provider key or stay on the built-in planner.",
  );
  requireOk(!local || key === "", "Local model endpoints do not accept keys.");
  requireOk(
    key.length < 1025 && !/[\r\n\s]/.test(key),
    "Check the key format.",
  );
  return async function invoke({ messages, tools, signal, onText }) {
    const payload = {
      model,
      messages,
      stream: true,
      temperature: 0,
      max_tokens: 800,
    };
    if (tools.length) {
      payload.tools = tools;
      payload.tool_choice = "auto";
    }
    const body = JSON.stringify(payload);
    requireOk(body.length <= 100000, "Message history budget exhausted.");
    if (key && body.includes(key))
      throw Error("Keep credentials out of conversation data.");
    const headers = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    if (key) headers.Authorization = "Bearer " + key;
    const response = await fetcher(base + "/chat/completions", {
      method: "POST",
      credentials: "omit",
      mode: "cors",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers,
      body,
      signal: AbortSignal.any([
        AbortSignal.timeout(45000),
        ...(signal ? [signal] : []),
      ]),
    });
    // Keep an incomplete key prefix off screen even if its echo spans several frames.
    let partial = "";
    const redact = (chunk) => {
      if (!onText) return;
      if (!key) {
        onText(chunk);
        return;
      }
      const combined = partial + chunk;
      if (combined.includes(key))
        throw Error("A provider credential was returned. Response discarded.");
      let tail = Math.min(key.length - 1, combined.length);
      while (tail && !combined.endsWith(key.slice(0, tail))) tail--;
      const until = combined.length - tail;
      partial = combined.slice(until);
      if (until) onText(combined.slice(0, until));
    };
    const result = await decodeModel(response, redact);
    if (key && JSON.stringify(result).includes(key))
      throw Error("A provider credential was returned. Response discarded.");
    if (partial) onText(partial);
    return result;
  };
}
