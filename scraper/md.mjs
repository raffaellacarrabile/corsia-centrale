// Legge il catalogo non alimentare da MD Webstore (PrestaShop JSON)
import { decodeEntities, stripHtml, cleanBrand, sleep } from './text.mjs';

const SITE = 'https://webstore.mdspa.it';
const PER_PAGE = 60;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0',
  'Accept': 'application/json',
  'Accept-Language': 'it-IT',
  'X-Requested-With': 'XMLHttpRequest',
};

const CATEGORIES = [
  { slug: '1412-fai-da-te-auto-e-moto', label: 'Fai da te e Giardino' },
  { slug: '1325-piccoli-elettrodomestici', label: 'Elettronica e Elettrodomestici' },
  { slug: '1322-informatica', label: 'Elettronica e Elettrodomestici' },
  { slug: '1323-tv-e-audio', label: 'Elettronica e Elettrodomestici' },
  { slug: '1327-casa-e-giardino', label: 'Casa e Arredo' },
  { slug: '1328-sport-giochi-e-tempo-libero', label: 'Sport e Tempo libero' },
];

async function getPage(slug, page) {
  const url = `${SITE}/${slug}?page=${page}&resultsPerPage=${PER_PAGE}`;
  const waits = [0, 2000, 5000];
  let last;
  for (const w of waits) {
    if (w) await sleep(w);
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) return res.json();
    last = res.status;
    if (![429, 500, 502, 503].includes(res.status)) break;
  }
  throw new Error(`MD Webstore ha risposto ${last} per ${slug} pag ${page}`);
}

function cleanTitle(rawName, brand) {
  let t = decodeEntities(rawName || '').trim();
  if (brand) {
    const re = new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–:]\\s*`, 'i');
    t = t.replace(re, '').trim();
  }
  // MD spesso usa TUTTO MAIUSCOLO: rendiamolo leggibile
  if (t.length > 6 && t === t.toUpperCase()) {
    t = t.charAt(0) + t.slice(1).toLowerCase();
  }
  return t;
}

function normalize(p, categoryLabel) {
  const brand = cleanBrand(p.manufacturer_name);
  const price = typeof p.price_amount === 'number' ? p.price_amount : null;
  const reg = typeof p.regular_price_amount === 'number' ? p.regular_price_amount : null;
  const hasDisc = Boolean(p.has_discount && reg && price != null && reg > price + 0.005);
  let discountPct = null;
  if (hasDisc) {
    const m = String(p.discount_percentage_absolute || p.discount_percentage || '').match(/(\d+)/);
    discountPct = m ? Number(m[1]) : Math.round(((reg - price) / reg) * 100);
  }

  const cover = p.cover?.bySize?.large_default?.url
    || p.cover?.bySize?.medium_default?.url
    || p.cover?.large?.url
    || null;
  const imgs = (p.images || [])
    .map((im) => im.bySize?.large_default?.url || im.bySize?.medium_default?.url)
    .filter(Boolean);
  if (cover && !imgs.includes(cover)) imgs.unshift(cover);

  const features = stripHtml(p.description_short || '');
  const sub = decodeEntities(p.category_name || '') || null;
  const cat = sub && /giardin|bricol|fai da te|auto|moto/i.test(sub) ? 'Fai da te e Giardino' : categoryLabel;

  return {
    id: `md:${p.id_product}`,
    store: 'md',
    title: cleanTitle(p.name, brand),
    fullTitle: decodeEntities(p.name || ''),
    brand,
    category: cat,
    subcategory: sub,
    department: categoryLabel,
    price,
    oldPrice: hasDisc ? reg : null,
    discountPct: discountPct && discountPct > 0 ? discountPct : null,
    basePrice: null,
    packaging: null,
    images: imgs.slice(0, 6),
    features,
    note: 'MD Webstore · spedizione o ritiro in negozio',
    ian: p.ean13 || p.reference || null,
    url: p.url || SITE,
    availabilityText: p.availability === 'last_remaining_items'
      ? 'Ultimi pezzi su MD Webstore'
      : 'Disponibile su MD Webstore',
    availabilityType: hasDisc ? 'PROMO' : 'CATALOG',
    onlineAvailable: true,
    validFrom: null,
    validUntil: null,
  };
}

export async function scrapeMd(log = console.log) {
  const byId = new Map();
  for (const cat of CATEGORIES) {
    let page = 1;
    let pagesCount = 1;
    while (page <= pagesCount) {
      const j = await getPage(cat.slug, page);
      const pg = j.pagination || {};
      pagesCount = Math.min(pg.pages_count || 1, 12);
      if (page === 1) log(`  MD › ${cat.slug} (${pg.total_items ?? 0})`);
      const items = j.products || [];
      for (const p of items) {
        if (p.availability === 'unavailable') continue;
        const norm = normalize(p, cat.label);
        if (norm.price != null && !byId.has(norm.id)) byId.set(norm.id, norm);
      }
      if (!items.length) break;
      page++;
      await sleep(250);
    }
  }
  return [...byId.values()];
}
