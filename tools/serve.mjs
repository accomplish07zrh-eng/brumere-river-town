import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url)),
  port = Number(process.env.PORT) || 4173,
  types = {
    '.html': 'text/html; charset=utf-8',
    '.mjs': 'text/javascript',
    '.js': 'text/javascript',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.json': 'application/json',
    '.jpg': 'image/jpeg',
  }
http
  .createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname),
        filename = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
      if (path.relative(root, filename).startsWith('..')) {
        res.writeHead(403).end()
        return
      }
      const data = await readFile(filename)
      res
        .writeHead(200, {
          'content-type': types[path.extname(filename)] || 'application/octet-stream',
          'cache-control': 'no-cache',
        })
        .end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  .listen(port, '127.0.0.1', () => console.log(`Brumère · http://127.0.0.1:${port}/`))
