// Server locale: serve l'interfaccia e i dati, e permette di aggiornare dal browser
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runUpdate } from './scripts/update.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT) || 5173;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let updating = null;

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/data' && req.method === 'GET') {
      const [products, meta] = await Promise.all([
        readJson(path.join(DATA, 'products.json'), []),
        readJson(path.join(DATA, 'meta.json'), null),
      ]);
      return send(res, 200, { products, meta, updating: !!updating });
    }
    if (url.pathname === '/api/history' && req.method === 'GET') {
      const history = await readJson(path.join(DATA, 'history.json'), {});
      return send(res, 200, history[url.searchParams.get('id')] || null);
    }
    if (url.pathname === '/api/update' && req.method === 'POST') {
      if (!updating) updating = runUpdate(() => {}).finally(() => { updating = null; });
      try { return send(res, 200, await updating); }
      catch (e) { return send(res, 502, { error: e.message }); }
    }

    // file statici
    let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'Vietato', 'text/plain');
    const body = await fs.readFile(file);
    return send(res, 200, body, TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT') return send(res, 404, 'Non trovato', 'text/plain');
    console.error(e);
    return send(res, 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Corsia Centrale è attiva su  http://localhost:${PORT}\n  (chiudi questa finestra per spegnerla)\n`);
});
