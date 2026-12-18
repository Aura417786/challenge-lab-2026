import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const types = {
  ".html": "text/html",
  ".json": "application/json",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".zip": "application/zip",
  ".txt": "text/plain",
};
http
  .createServer(async (req, res) => {
    const n =
      new URL(req.url, "http://localhost").pathname.slice(1) || "index.html";
    try {
      if (!/^[a-zA-Z0-9._-]+$/.test(n) || !Object.hasOwn(types, extname(n)))
        throw Error();
      const data = await readFile("dist/" + n);
      res.writeHead(200, { "Content-Type": types[extname(n)] }).end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  })
  .listen(4314, "127.0.0.1", () => console.log("http://127.0.0.1:4314"));
