import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import worker from '../src/index.js';
import { localDb } from './local-db.mjs';

const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const port = Number(process.env.PORT || 8000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
const server = http.createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, `http://localhost:${port}`);
    if (url.pathname.startsWith('/api/') || url.pathname === '/health') {
      const chunks = []; let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > (url.pathname.startsWith('/api/history') ? 120_000 : 4096)) { outgoing.writeHead(413); outgoing.end(); return; }
        chunks.push(chunk);
      }
      const request = new Request(url, { method: incoming.method, headers: incoming.headers, ...(!['GET', 'HEAD'].includes(incoming.method) ? { body: Buffer.concat(chunks) } : {}) });
      const response = await worker.fetch(request, { ...process.env, DB: localDb });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers)); outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const path = resolve(root, '.' + pathname);
    if (!path.startsWith(root + sep) || pathname.split('/').some(part => part.startsWith('.')) || /\/(?:services|scripts)\//.test(pathname)) {
      outgoing.writeHead(404); outgoing.end(); return;
    }
    const body = await readFile(path);
    outgoing.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); outgoing.end(body);
  } catch { outgoing.writeHead(404); outgoing.end('Não encontrado'); }
});
server.listen(port, '127.0.0.1', () => console.log(`A4 nas Redes: http://localhost:${port}`));
