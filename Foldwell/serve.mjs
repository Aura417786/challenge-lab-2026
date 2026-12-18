import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
const type = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
  '.css': 'text/css',
}
http
  .createServer(async (req, res) => {
    const n = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html'
    try {
      if (!/^[a-zA-Z0-9._-]+$/.test(n) || !Object.hasOwn(type, path.extname(n))) throw Error()
      const bytes = await readFile('dist/' + n)
      res.writeHead(200, { 'Content-Type': type[path.extname(n)] }).end(bytes)
    } catch {
      res.writeHead(404).end('Not found')
    }
  })
  .listen(4325, '127.0.0.1', () => console.log('http://127.0.0.1:4325'))
