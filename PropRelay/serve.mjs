import http from "node:http";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
export async function localSites({
  mainPort = 4329,
  loftPort = 4330,
  base = process.cwd(),
} = {}) {
  const services = [];
  for (const [name, port] of [
    ["loft", loftPort],
    ["worker", mainPort],
  ]) {
    const handler = (
      await import(pathToFileURL(resolve(base, "dist/" + name + ".js")).href)
    ).default;
    const site = http.createServer(async (req, res) => {
      try {
        const root = "http://127.0.0.1:" + port;
        const reqURL = new URL(req.url, root);
        if (
          reqURL.origin !== root ||
          req.headers.host !== reqURL.host ||
          Number(req.headers["content-length"] || 0) > 10000
        ) {
          res.writeHead(403).end();
          return;
        }
        const response = await handler.fetch(
          new Request(reqURL, {
            method: req.method,
            headers: req.headers,
            ...(req.method === "POST" ? { body: req, duplex: "half" } : {}),
          }),
        );
        res
          .writeHead(response.status, Object.fromEntries(response.headers))
          .end(new Uint8Array(await response.arrayBuffer()));
      } catch {
        res.writeHead(500).end("Local request failed.");
      }
    });
    services.push(site);
    await new Promise((ok, no) =>
      site.on("error", no).listen(port, "127.0.0.1", ok),
    );
  }
  return () => services.forEach((site) => site.close());
}
if (import.meta.main) {
  await localSites();
  console.log("Planner http://127.0.0.1:4329/ · Loft http://127.0.0.1:4330/");
}
