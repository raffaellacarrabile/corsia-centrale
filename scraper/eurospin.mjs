// Legge il catalogo non alimentare dall'API pubblica di Eurospin Online Store
import { decodeEntities, stripHtml, cleanBrand, sleep } from './text.mjs';

const API = 'https://online.eurospin.com/ebsn/api/products';
const SITE = 'https://onlinestore.eurospin.it';
const PAGE_SIZE = 50;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0',
  'Accept': 'application/json',
  'Accept-Language': 'it-IT',
  'X-Ebsn-Client': 'site',
  'X-Ebsn-Version': '2.1.0',
};

// Categorie non alimentari (esclude alimentari, detersivi, carta/monouso, igiene)
const CATEGORIES = [
  { id: 41496, label: 'Fai da te e Giardino' },
  { id: 41398, label: 'Elettronica e Elettrodomestici' },
  { id: 41498, label: 'Sport e Tempo libero' },
  { id: 40743, label: 'Casa e Arredo' },
  { id: 41778, label: 'Casa e Arredo' },
  { id: 41776, label: 'Casa e Arredo' },
  { id: 42145, label: 'Casa e Arredo' },
];

function parseItDate(str) {
  if (!str) return null;
  const m = String(str).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
  const iso = Date.parse(str);
  return Number.isFinite(iso) ? iso : null;
}

function guessBrand(p) {
  const infoBrand = p.productInfos?.BRAND || p.productInfos?.MARCA || p.producer?.name;
  if (infoBrand) return cleanBrand(infoBrand);
  const hay = `${p.name || ''} ${p.slug || ''}`;
  const known = [
    ['Enkho Professional', /\benkho[\s-]+professional\b/i],
    ['Enkho', /\benkho\b/i],
    ['Termozeta', /\btermozeta\b/i],
    ['Ariete', /\bariete\b/i],
    ['Necchi', /\bnecchi\b/i],
    ['Majestic', /\bmajestic\b/i],
    ['Akai', /\bakai\b/i],
    ['Zephir', /\bzephir\b/i],
    ['Bialetti', /\bbialetti\b/i],
    ['Tognana', /\btognana\b/i],
    ['Bormioli', /\bbormioli\b/i],
    ['Guzzini', /\bguzzini\b/i],
    ['Hisense', /\bhisense\b/i],
    ['Samsung', /\bsamsung\b/i],
    ['Xiaomi', /\bxiaomi\b/i],
    ['Black+Decker', /\bblack[\s+&-]*decker\b/i],
    ['Bosch', /\bbosch\b/i],
    ['Einhell', /\beinhell\b/i],
    ['Intex', /\bintex\b/i],
    ['Bestway', /\bbestway\b/i],
  ];
  for (const [label, re] of known) if (re.test(hay)) return label;
  return null;
}

async function getPage(catId, page) {
  const url = `${API}?parent_category_id=${catId}&page=${page}&page_size=${PAGE_SIZE}`;
  const waits = [0, 2000, 5000];
  let last;
  for (const w of waits) {
    if (w) await sleep(w);
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) return res.json();
    last = res.status;
    if (![429, 500, 502, 503].includes(res.status)) break;
  }
  throw new Error(`Eurospin ha risposto ${last} per categoria ${catId} pag ${page}`);
}

function normalize(p, categoryLabel) {
  const price = typeof p.priceDisplay === 'number' ? p.priceDisplay : (typeof p.price === 'number' ? p.price : null);
  const stdPrice = typeof p.priceStandardDisplay === 'number' ? p.priceStandardDisplay : (typeof p.price === 'number' ? p.price : null);
  const promo = p.warehousePromo || null;
  const hasDisc = stdPrice != null && price != null && stdPrice > price + 0.005;
  const discountPct = hasDisc
    ? Math.round(promo?.discountPerc || ((stdPrice - price) / stdPrice) * 100)
    : null;

  const bc = (p.breadCrumbs || []).map((b) => decodeEntities(b.name)).filter(Boolean);
  const infos = p.productInfos || {};
  const features = [
    ...stripHtml(infos.TECHNICAL_DETAILS || ''),
    ...stripHtml(p.shortDescr || ''),
    ...stripHtml(p.description || ''),
  ];
  const uniqueFeatures = [...new Set(features)].slice(0, 8);

  const img = p.mediaURLMedium || p.mediaURL || null;
  const validFrom = parseItDate(promo?.validityDate);
  const validUntil = parseItDate(promo?.expireDate);

  const classes = (p.productClasses || []).map((c) => c.name || '');
  const drive = classes.some((c) => /drive/i.test(c));
  const home = classes.some((c) => /consegna a casa/i.test(c));
  const delivery = drive && home ? 'Consegna a casa o ritiro in negozio'
    : home ? 'Consegna a casa'
    : drive ? 'Ritiro in negozio (Drive)'
    : 'Eurospin Online Store';

  return {
    id: `eurospin:${p.productId || p.id}`,
    store: 'eurospin',
    title: decodeEntities(p.name || ''),
    fullTitle: decodeEntities(p.name || ''),
    brand: guessBrand(p),
    category: categoryLabel,
    subcategory: bc[bc.length - 1] || bc[1] || null,
    department: bc[0] || categoryLabel,
    price,
    oldPrice: hasDisc ? stdPrice : null,
    discountPct: discountPct && discountPct > 0 ? discountPct : null,
    basePrice: p.priceUnitDisplay ? decodeEntities(String(p.priceUnitDisplay)) : null,
    packaging: null,
    images: img ? [img] : [],
    features: uniqueFeatures,
    note: delivery,
    ian: p.barcode || p.code || null,
    url: SITE + (p.itemUrl || `/product/${p.slug}`),
    availabilityText: promo?.expireDate ? `In offerta fino al ${promo.expireDate} · ${delivery}` : delivery,
    availabilityType: promo ? 'PROMO' : 'CATALOG',
    onlineAvailable: true,
    validFrom,
    validUntil,
  };
}

export async function scrapeEurospin(log = console.log) {
  const byId = new Map();
  for (const cat of CATEGORIES) {
    let page = 1;
    let totPages = 1;
    while (page <= totPages) {
      const j = await getPage(cat.id, page);
      const pg = j.data?.page || {};
      totPages = Math.min(pg.totPages || 1, 15); // tetto di sicurezza
      if (page === 1) log(`  Eurospin › ${cat.label} #${cat.id} (${pg.totItems ?? 0})`);
      const items = j.data?.products || [];
      for (const p of items) {
        if (p.available === 0) continue;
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
