import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Bridge } from "./server/bridge.mjs";
const mime = {
  ".html": "text/html; charset=utf-8",
  ".woff2": "font/woff2",
  ".js": "text/javascript",
  ".css": "text/css",
  ".txt": "text/plain",
  ".zip": "application/zip",
};
export function makeServer({ key, bridge = new Bridge({ key }) } = {}) {
  const timer = setInterval(() => bridge.sweep(), 60000);
  timer.unref();
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; media-src blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
    );
    function send(status, body) {
      res
        .writeHead(status, { "Content-Type": "application/json" })
        .end(JSON.stringify(body));
    }
    if (req.headers.host !== host)
      return send(403, { error: "Use the local URL printed at startup." });
    if (req.url === "/local/bridge") {
      if (
        req.method !== "POST" ||
        req.headers.origin !== "http://" + host ||
        req.headers["x-showback"] !== "1" ||
        !/^application\/json(?:;|$)/.test(req.headers["content-type"] || "")
      )
        return send(403, { error: "Only the local desk may issue a request." });
      try {
        const size = Number(req.headers["content-length"]);
        if (!Number.isInteger(size) || size > 4096 || size < 2)
          return send(413, { error: "Check message size." });
        let body = "";
        req.setEncoding("utf8");
        for await (const c of req) body += c;
        const msg = JSON.parse(body);
        if (!msg?.op) throw Error("Invalid operation.");
        const result = await bridge.handle(msg);
        if (Buffer.isBuffer(result))
          return res
            .writeHead(200, { "Content-Type": "video/mp4" })
            .end(result);
        send(200, result);
      } catch (e) {
        send(400, {
          error:
            e instanceof SyntaxError || e instanceof TypeError
              ? "Check this request."
              : e.message,
        });
      }
      return;
    }
    const file = req.url === "/" ? "index.html" : req.url.slice(1);
    if (
      req.method === "GET" &&
      /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(file) &&
      Object.hasOwn(mime, extname(file))
    ) {
      try {
        const data = await readFile(new URL("./dist/" + file, import.meta.url));
        res.writeHead(200, { "Content-Type": mime[extname(file)] }).end(data);
        return;
      } catch {}
    }
    send(404, { error: "File unavailable." });
  });
  server.on("close", () => clearInterval(timer));
  return server;
}
if (import.meta.main) {
  const key = process.env.SIGN_SPEAK_API_KEY;
  makeServer({ key }).listen(4318, "127.0.0.1", () =>
    console.log(
      "http://127.0.0.1:4318/ · local review · " +
        (key ? "bridge configured" : "no service credential"),
    ),
  );
}
