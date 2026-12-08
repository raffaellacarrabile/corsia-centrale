// Costruisce la cartella dist/ pronta per GitHub Pages (o qualsiasi hosting statico)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');

await fs.rm(DIST, { recursive: true, force: true });
await fs.mkdir(path.join(DIST, 'data'), { recursive: true });

await fs.cp(PUBLIC, DIST, { recursive: true });

for (const name of ['products.json', 'history.json', 'meta.json']) {
  const src = path.join(DATA, name);
  try {
    await fs.copyFile(src, path.join(DIST, 'data', name));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

await fs.writeFile(path.join(DIST, '.nojekyll'), '');
console.log(`Build statico completato in ${DIST}`);
