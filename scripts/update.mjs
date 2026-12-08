// Aggiorna i dati: scarica le offerte da Lidl, Eurospin e MD, aggiorna lo storico prezzi, salva in /data
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrapeLidl } from '../scraper/lidl.mjs';
import { scrapeEurospin } from '../scraper/eurospin.mjs';
import { scrapeMd } from '../scraper/md.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');

const SOURCES = [
  { key: 'lidl', label: 'Lidl', fn: scrapeLidl },
  { key: 'eurospin', label: 'Eurospin', fn: scrapeEurospin },
  { key: 'md', label: 'MD Webstore', fn: scrapeMd },
];

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

async function writeJson(file, value) {
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 1), 'utf8');
  await fs.rename(tmp, file);
}

export async function runUpdate(log = console.log) {
  await fs.mkdir(DATA, { recursive: true });
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  log('Scarico i cataloghi non alimentari (Lidl, Eurospin, MD)…');
  const prevProducts = await readJson(path.join(DATA, 'products.json'), []);

  const settled = await Promise.allSettled(SOURCES.map((s) => s.fn(log)));
  const products = [];
  const counts = {};
  const errors = {};

  settled.forEach((res, i) => {
    const src = SOURCES[i];
    if (res.status === 'fulfilled') {
      products.push(...res.value);
      counts[src.key] = res.value.length;
      log(`  ✓ ${src.label}: ${res.value.length} prodotti`);
    } else {
      errors[src.key] = res.reason?.message || String(res.reason);
      log(`  ✗ ${src.label}: ${errors[src.key]}`);
      // conserva i vecchi prodotti di quel negozio se lo scaricamento fallisce
      const fallback = prevProducts.filter((p) => p.store === src.key);
      products.push(...fallback);
      counts[src.key] = fallback.length;
    }
  });

  if (!products.length && Object.keys(errors).length) {
    throw new Error(Object.values(errors).join(' · '));
  }

  const history = await readJson(path.join(DATA, 'history.json'), {});
  for (const p of products) {
    const h = history[p.id] || { firstSeen: today, title: p.title, image: p.images[0] || null, prices: [] };
    h.lastSeen = today;
    h.title = p.title;
    h.image = p.images[0] || h.image;
    if (p.price != null) {
      const last = h.prices[h.prices.length - 1];
      if (last && last.d === today) last.p = p.price;
      else h.prices.push({ d: today, p: p.price });
    }
    h.prices = h.prices.slice(-365);
    history[p.id] = h;
    p.firstSeen = h.firstSeen;
    p.timesSeen = new Set(h.prices.map((x) => x.d.slice(0, 7))).size;
    const ps = h.prices.map((x) => x.p);
    p.minPrice = ps.length ? Math.min(...ps) : p.price;
    p.maxPrice = ps.length ? Math.max(...ps) : p.price;
  }

  await writeJson(path.join(DATA, 'products.json'), products);
  await writeJson(path.join(DATA, 'history.json'), history);
  await writeJson(path.join(DATA, 'meta.json'), {
    updatedAt: now.toISOString(),
    counts,
    errors: Object.keys(errors).length ? errors : undefined,
  });
  log(`Fatto. ${products.length} prodotti totali salvati in ${DATA}`);
  return { count: products.length, counts, errors, updatedAt: now.toISOString() };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runUpdate().catch((e) => { console.error('ERRORE:', e.message); process.exit(1); });
}
