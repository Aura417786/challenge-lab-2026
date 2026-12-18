import { actionDefs, requestSchema } from "./publication.mjs";
const under = (a, b) => (Number.isSafeInteger(a) && a > 0 && a <= b ? a : b);
const simple = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const valid = (s) =>
  typeof s === "string" &&
  /^[a-zA-Z][a-zA-Z0-9_]{0,55}$/.test(s) &&
  !["constructor", "prototype", "__proto__"].includes(s);
const needs = (ok, msg = "Invalid declarative network.") => {
  if (!ok) throw Error(msg);
};
export const emptySchema = { type: "object", properties: {}, required: [] };
function checkURL(value) {
  const u = new URL(value);
  needs(
    !u.password && !u.username && !u.hash && !u.search,
    "Unsafe URL parameters.",
  );
  needs(
    u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(u.hostname)),
    "HTTPS or local development origins only.",
  );
  return u;
}
export class Turn {
  #origin;
  #partner;
  #granted = false;
  #contacts = 0;
  #requests = 0;
  #actions = 0;
  #agents = 0;
  constructor({
    origin,
    partner,
    log = () => {},
    consent = () => false,
    fetcher = fetch,
    maxContacts = 12,
    maxRequests = 20,
    maxCalls = 24,
    maxDepth = 4,
    maxAgents = 9,
    milliseconds = 120000,
    signal,
  }) {
    this.#origin = checkURL(origin).origin;
    this.#partner = partner && checkURL(partner).origin;
    this.maxContacts = under(maxContacts, 12);
    this.maxRequests = under(maxRequests, 20);
    this.maxCalls = under(maxCalls, 24);
    this.maxDepth = under(maxDepth, 4);
    this.maxAgents = under(maxAgents, 9);
    this.signal = AbortSignal.any([
      AbortSignal.timeout(under(milliseconds, 120000)),
      ...(signal ? [signal] : []),
    ]);
    this.log = log;
    this.fetcher = (...args) => fetcher(...args);
    this.consent = consent;
    this.requestId = crypto.randomUUID();
  }
  get origin() {
    return this.#origin;
  }
  get partner() {
    return this.#partner;
  }
  get counts() {
    return {
      contacts: this.#contacts,
      models: this.#requests,
      actions: this.#actions,
      agents: this.#agents,
    };
  }
  check() {
    needs(
      !this.signal.aborted,
      "Stopped or out of time. Check the ledger before repeating any hold.",
    );
  }
  model() {
    this.check();
    needs(++this.#requests <= this.maxRequests, "Model budget exhausted.");
  }
  action() {
    this.check();
    needs(++this.#actions <= this.maxCalls, "Tool budget exhausted.");
  }
  enter(path, id) {
    this.check();
    needs(!path.includes(id), "Network cycle refused.");
    needs(path.length < this.maxDepth, "Maximum delegation depth reached.");
    needs(++this.#agents <= this.maxAgents, "Agent budget exhausted.");
    return [...path, id];
  }
  accepts(value) {
    const u = checkURL(value);
    needs(
      [this.#origin, this.#partner].includes(u.origin),
      "Origin outside the approved list.",
    );
    return u;
  }
  async json(url, purpose, init = {}, notification = false) {
    this.check();
    const u = this.accepts(url);
    const foreign = u.origin !== this.#origin;
    if (foreign) {
      needs(this.#contacts < this.maxContacts, "Contact budget exhausted.");
      if (!this.#granted) {
        const answer = await this.consent({
          purpose,
          origin: u.origin,
          path: u.pathname,
          signal: this.signal,
          method: init.method || "GET",
        });
        if (answer !== "batch" && answer !== true) {
          this.log("denied", "Contact denied · " + u.origin);
          throw Error("Contact denied. No request sent for this step.");
        }
        this.#granted = answer === "batch";
      }
      this.#contacts++;
    }
    this.check();
    const headers = new Headers(init.headers);
    needs(
      !headers.has("authorization") && !headers.has("cookie"),
      "No credentials permitted on discovery requests.",
    );
    headers.set("Accept", headers.get("Accept") || "application/json");
    this.log("fetch", purpose + " · " + u.origin + u.pathname);
    const res = await this.fetcher(u.href, {
      ...init,
      headers,
      credentials: "omit",
      redirect: "error",
      mode: "cors",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.any([this.signal, AbortSignal.timeout(12000)]),
    });
    this.check();
    needs(
      !res.redirected && res.ok,
      "Unexpected response or redirect from the published site.",
    );
    if (notification) {
      needs(res.status === 202, "MCP notification not acknowledged.");
      return;
    }
    needs(
      res.headers.get("content-type")?.includes("application/json"),
      "Expected a JSON response.",
    );
    const reader = res.body?.getReader();
    needs(reader, "No public data returned.");
    let length = 0,
      s = "";
    const decode = new TextDecoder("utf8", { fatal: true });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 262144) {
        await reader.cancel();
        throw Error("Public file exceeds the size budget.");
      }
      s += decode.decode(value, { stream: true });
    }
    const doc = JSON.parse(s + decode.decode());
    needs(simple(doc), "A JSON document was required.");
    return doc;
  }
}
function schemaOK(s) {
  needs(
    simple(s) &&
      s.type === "object" &&
      simple(s.properties) &&
      Object.keys(s.properties).length <= 16,
    "Invalid object schema.",
  );
  needs(
    !s.required ||
      (Array.isArray(s.required) &&
        s.required.every((k) => valid(k) && Object.hasOwn(s.properties, k))),
    "Invalid required fields.",
  );
  needs(
    Object.keys(s).every((k) =>
      [
        "type",
        "properties",
        "required",
        "additionalProperties",
        "description",
      ].includes(k),
    ),
  );
  for (const [key, d] of Object.entries(s.properties)) {
    needs(
      valid(key) &&
        simple(d) &&
        ["string", "integer", "number", "boolean"].includes(d.type),
      "Unsupported property schema.",
    );
    needs(
      Object.keys(d).every((k) => ["description", "type", "enum"].includes(k)),
      "Unsupported constraint.",
    );
    if (d.enum)
      needs(
        Array.isArray(d.enum) &&
          d.enum.length > 0 &&
          d.enum.length <= 64 &&
          d.enum.every(
            (x) =>
              typeof x === d.type ||
              (d.type === "integer" && Number.isSafeInteger(x)),
          ),
      );
    if (d.description !== undefined)
      needs(typeof d.description === "string" && d.description.length <= 1024);
  }
}
export function validateArgs(schema, args) {
  schemaOK(schema);
  needs(simple(args), "A JSON argument object is required.");
  for (const key of schema.required || [])
    needs(Object.hasOwn(args, key), "Missing field " + key + ".");
  for (const [key, v] of Object.entries(args)) {
    needs(
      valid(key) && Object.hasOwn(schema.properties, key),
      "Unexpected argument.",
    );
    const item = schema.properties[key],
      t = item.type;
    needs(
      t === "integer"
        ? Number.isSafeInteger(v)
        : t === "number"
          ? Number.isFinite(v)
          : typeof v === t,
      "Check the field type for " + key + ".",
    );
    if (typeof v === "string")
      needs(
        v.length <= 1600 && !/[\u0000\u202a-\u202e]/u.test(v),
        "Invalid text.",
      );
    if (item.enum) needs(item.enum.includes(v), "Unsupported " + key + ".");
  }
  return { ...args };
}
function exact(manifest, endpoint) {
  const label = checkURL(endpoint).pathname.split("/").at(-1);
  needs(
    valid(label) &&
      simple(manifest) &&
      Array.isArray(manifest.networks) &&
      manifest.networks.length <= 16,
    "Invalid manifest or network URL.",
  );
  const entries = manifest.networks.filter((n) => n?.name === label);
  needs(
    entries.length === 1 && valid(entries[0].front_man),
    "The exact network was not found.",
  );
  const entry = entries[0];
  needs(
    typeof entry.hocon === "string" &&
      /^\.\/[\w-]+\.network\.json$/.test(entry.hocon),
    "Invalid public graph path.",
  );
  return entry;
}
function noCode(value, depth = 0) {
  needs(depth < 15, "Network nesting limit.");
  if (value && typeof value === "object")
    for (const [key, sub] of Object.entries(value)) {
      needs(
        ![
          "__proto__",
          "constructor",
          "prototype",
          "class",
          "bundle",
          "coded_tools",
          "code",
          "include",
          "executable",
          "sly_data",
          "allow",
          "to_upstream",
          "to_downstream",
        ].includes(key),
        "Private or executable definitions are disabled.",
      );
      noCode(sub, depth + 1);
    }
  if (typeof value === "string")
    needs(!value.includes("$" + "{"), "Unresolved definitions are disabled.");
}
export function assertGraph(manifest, network, endpoint, turn) {
  const top = turn.accepts(endpoint);
  const entry = exact(manifest, endpoint);
  const peer = top.origin !== turn.origin;
  needs(
    manifest.peer_policy?.mode === "closed" &&
      Array.isArray(manifest.allowed_peers),
    "Closed peer policy required.",
  );
  needs(
    !manifest.coded_tools && !manifest.bundle && (!peer || !manifest.actions),
    "Only local registered actions are allowed.",
  );
  noCode(network);
  const { tools } = network;
  needs(
    Array.isArray(tools) && tools.length > 0 && tools.length <= 32,
    "Empty or oversized network.",
  );
  const agents = new Map(),
    boxes = new Set();
  for (const a of tools) {
    needs(
      simple(a) && valid(a.name) && !agents.has(a.name) && !boxes.has(a.name),
      "Invalid or duplicate agent.",
    );
    if (a.toolbox) {
      needs(
        !peer &&
          a.name === a.toolbox &&
          /^(website_)/.test(a.name) &&
          Object.keys(a).length === 2,
        "External toolbox rejected.",
      );
      needs(
        manifest.actions?.agentTools?.includes(a.name.slice(8)) &&
          actionDefs.some((v) => "website_" + v.name === a.name),
        "Unregistered action.",
      );
      boxes.add(a.name);
      continue;
    }
    needs(
      typeof a.function?.description === "string" &&
        a.function.description.trim() &&
        typeof a.instructions === "string" &&
        a.instructions.trim() &&
        a.instructions.length <= 12000,
      "Missing instructions or agent description.",
    );
    needs(Array.isArray(a.tools) && a.tools.length <= 16, "Invalid tool list.");
    schemaOK(a.function.parameters);
    needs(
      a.function.parameters.properties.request?.type === "string" &&
        a.function.parameters.required?.includes("request"),
      "Agents require a request.",
    );
    agents.set(a.name, a);
  }
  needs(agents.has(entry.front_man), "Missing front agent.");
  const graph = {
    front: entry.front_man,
    endpoint,
    agents,
    boxes,
    peer,
    tools: new Map(),
    steps: under(network.max_steps, 8),
  };
  for (const [id, a] of agents) {
    const descriptors = [];
    for (const ref of a.tools) {
      if (agents.has(ref)) {
        descriptors.push({
          kind: "agent",
          name: ref,
          ...agents.get(ref).function,
        });
      } else if (boxes.has(ref)) {
        const spec = actionDefs.find((x) => "website_" + x.name === ref);
        descriptors.push({
          kind: "action",
          name: ref,
          description: spec.description,
          parameters: spec.inputSchema,
          effect: spec.effect,
        });
      } else if (simple(ref)) {
        const u = turn.accepts(ref.url);
        needs(
          u.origin === top.origin &&
            manifest.allowed_peers.includes(u.origin) &&
            u.pathname === "/stock-service" &&
            ref.tools?.length === 1 &&
            ref.tools[0] === "list_stock",
          "MCP outside the stock profile.",
        );
        descriptors.push({
          kind: "mcp",
          name: "list_stock",
          description:
            "Read the public sample prop inventory in cm, USD and kg. No arguments.",
          parameters: emptySchema,
          url: u.href,
        });
      } else {
        needs(
          typeof ref === "string" && /^https?:\/\//.test(ref),
          "Missing agent or tool name.",
        );
        const u = turn.accepts(ref),
          name = u.pathname.split("/").at(-1);
        needs(
          valid(name) &&
            !peer &&
            u.origin !== top.origin &&
            manifest.allowed_peers.includes(u.origin),
          "Undeclared peer or network cycle.",
        );
        needs(
          !(manifest.peer_policy.deny_origins || []).includes(u.origin),
          "Partner disallowed.",
        );
        descriptors.push({
          kind: "peer",
          name,
          url: u.href,
          description:
            "Ask the partner " +
            name +
            " for public prop-room stock. Only the public inventory request is used. Requires consent.",
          parameters: requestSchema,
        });
      }
    }
    needs(
      new Set(descriptors.map((t) => t.name)).size === descriptors.length,
      "Duplicate callable name.",
    );
    graph.tools.set(id, descriptors);
  }
  const seen = new Set(),
    done = new Set();
  function walk(id) {
    if (done.has(id)) return;
    needs(!seen.has(id), "Internal composition cycle.");
    seen.add(id);
    for (const t of graph.tools.get(id)) if (t.kind === "agent") walk(t.name);
    seen.delete(id);
    done.add(id);
  }
  for (const k of agents.keys()) walk(k);
  return graph;
}
export function toolset(graph, id) {
  return graph.tools.get(id);
}
export async function loadSite(turn, endpoint) {
  const url = turn.accepts(endpoint);
  const manifest = await turn.json(
    new URL("./agent-manifest.json", url).href,
    "Read the public network index",
  );
  const entry = exact(manifest, url.href);
  const network = await turn.json(
    new URL(entry.hocon, url).href,
    "Load " + entry.name + " as data in this browser",
  );
  return assertGraph(manifest, network, url.href, turn);
}
