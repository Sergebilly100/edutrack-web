#!/usr/bin/env node
// Audit T11 : sert un build comme le nginx de production (gzip niveau 6, repli SPA sur
// index.html, /api/v1 relayé vers une API locale) pour mesurer en conditions réalistes.
// Usage : node scripts/audit/serve-dist.mjs <dossier dist> <port> [api=http://127.0.0.1:3998]
//   TENANT_SCHEMA=school_load_01 → force l'école (en-tête x-tenant-schema) sans reconstruire le front
import { createReadStream, existsSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import zlib from 'node:zlib'

const root = path.resolve(process.argv[2] ?? 'dist')
const port = Number(process.argv[3] ?? 4180)
const api = new URL(process.argv[4] ?? 'http://127.0.0.1:3998')
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' }
const compressible = /\.(js|css|html|json|svg|webmanifest)$/

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local')
  if (url.pathname.startsWith('/api/')) {
    const upstream = http.request({ host: api.hostname, port: api.port, path: req.url, method: req.method, headers: { ...req.headers, host: api.host, ...(process.env.TENANT_SCHEMA ? { 'x-tenant-schema': process.env.TENANT_SCHEMA } : {}) } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    upstream.on('error', () => { res.writeHead(502); res.end() })
    req.pipe(upstream)
    return
  }
  let file = path.join(root, decodeURIComponent(url.pathname))
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html')
  const ext = path.extname(file)
  const headers = { 'Content-Type': types[ext] ?? 'application/octet-stream', 'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000' : 'no-cache' }
  if (compressible.test(ext) && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' })
    createReadStream(file).pipe(zlib.createGzip({ level: 6 })).pipe(res)
  } else {
    res.writeHead(200, headers)
    createReadStream(file).pipe(res)
  }
}).listen(port, () => console.log(`serve-dist ${root} → http://localhost:${port} (api ${api.origin})`))
