import { publication } from "../src/publication.mjs";
import { reply } from "./mcp.mjs";
const types = {
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  html: "text/html; charset=utf-8",
  woff2: "font/woff2",
  zip: "application/zip",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
};
const apiHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "cross-origin",
};
export function createSite({ assets, partner, loft }) {
  return {
    async fetch(request) {
      try {
        const u = new URL(request.url);
        const isDev = u.hostname === "127.0.0.1" || u.hostname === "localhost";
        const site = publication({ origin: u.origin, partner, loft });
        let key = u.pathname.slice(1);
        if (key === "stock-service" && loft) return await reply(request);
        if (request.method === "OPTIONS")
          return new Response(null, { status: 204, headers: apiHeaders });
        if (!["GET", "HEAD"].includes(request.method))
          return new Response("Method unsupported.", {
            status: 405,
            headers: apiHeaders,
          });
        const head = request.method === "HEAD";
        if (Object.hasOwn(site.files, key)) {
          const obj = site.files[key];
          return new Response(head ? null : JSON.stringify(obj, null, 2), {
            headers: { ...apiHeaders, "Content-Type": types.json },
          });
        }
        if (key === "" || key === site.name) key = "index.html";
        if (!Object.hasOwn(assets, key))
          return new Response("No such resource.", {
            status: 404,
            headers: apiHeaders,
          });
        const type = types[key.split(".").at(-1)] || "application/octet-stream";
        const headers = { ...apiHeaders, "Content-Type": type };
        if (key === "index.html") {
          headers["Content-Security-Policy"] =
            "default-src 'self'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://api.openai.com https://openrouter.ai " +
            (loft ? "" : partner) +
            (isDev ? " http://127.0.0.1:*" : "");
          headers["Permissions-Policy"] =
            "camera=(), microphone=(), geolocation=()";
        }
        const file = assets[key];
        let content = null;
        if (!head)
          content =
            file.text ??
            Uint8Array.from(atob(file.encoded), (c) => c.charCodeAt(0));
        return new Response(content, { headers });
      } catch {
        return new Response("Request unavailable.", {
          status: 400,
          headers: apiHeaders,
        });
      }
    },
  };
}
