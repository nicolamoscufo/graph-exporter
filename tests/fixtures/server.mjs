import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'public');
const ports = [4173, 4174];
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.otf': 'font/otf',
};

// La porta 4174 non invia header CORS: serve per canvas contaminati e iframe cross-origin.
const servers = ports.map((port) =>
  createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      if (url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, port }));
        return;
      }
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/opaque-vector') {
        const data = await readFile(path.join(root, 'assets/vector-chart.svg'));
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
        res.end(data);
        return;
      }
      if (pathname === '/spa') pathname = '/spa.html';
      if (pathname === '/') pathname = '/index.html';
      const filePath = path.resolve(root, `.${pathname}`);
      if (!filePath.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const info = await stat(filePath);
      if (!info.isFile()) throw new Error('not a file');
      const ext = path.extname(filePath).toLowerCase();
      const data = await readFile(filePath);
      res.writeHead(200, {
        'content-type': types[ext] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  }),
);

await Promise.all(
  servers.map(
    (server, index) =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(ports[index], '127.0.0.1', resolve);
      }),
  ),
);
console.log(`Fixture server: http://127.0.0.1:${ports[0]} e http://127.0.0.1:${ports[1]}`);

const shutdown = () => {
  for (const server of servers) server.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
