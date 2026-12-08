// Legge le offerte non alimentari dall'endpoint di ricerca pubblico di lidl.it
const BASE = 'https://www.lidl.it/q/api/search?assortment=IT&locale=it_IT&version=v2.0.0';
const SITE = 'https://www.lidl.it';
const PAGE = 60;
const HEADERS = { 'Accept-Language': 'it-IT' };

// Categorie escluse: 10068374 = Cibo e bevande, 10068373 = Moda e Accessori.
// Togli un codice da qui per includere di nuovo quel reparto.
const EXCLUDED_CATEGORY_IDS = new Set(['10068374', '10068373']);
const EXCLUDED_WON_PREFIX = ['Cibo e quasi cibo', 'Vino, birra e liquori', 'Bevande'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(params) {
  const waits = [0, 3000, 8000];
  let last;
  for (const w of waits) {
    if (w) await sleep(w);
    const res = await fetch(BASE + params, { headers: HEADERS });
    if (res.ok) return res.json();
    last = res.status;
    if (![401, 429, 500, 502, 503].includes(res.status)) break;
  }
  throw new Error(`Lidl ha risposto ${last} per ${params}`);
}

async function fetchAllPages(params) {
  const out = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total) {
    const j = await getJson(`${params}&fetchsize=${PAGE}&offset=${offset}`);
    total = j.numFound ?? 0;
    const items = (j.items || []).map((i) => i.gridbox?.data).filter(Boolean);
    out.push(...items);
    if (items.length === 0) break;
    offset += PAGE;
    await sleep(800); // gentile con il server
  }
  return out;
}

const ENTITIES = {
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
  sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾',
  deg: '°', reg: '®', trade: '™', copy: '©', times: '×', euro: '€', micro: 'µ',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', bull: '•', middot: '·', plusmn: '±', Oslash: 'Ø', oslash: 'ø',
  szlig: 'ß', ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', frasl: '⁄',
};
const ACCENTS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', uml: '\u0308', tilde: '\u0303' };

function decodeEntities(s) {
  // due passaggi: alcuni testi Lidl sono codificati due volte (&amp;sup1;)
  for (let i = 0; i < 2; i++) {
    s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      if (ENTITIES[e]) return ENTITIES[e];
      const acc = e.match(/^([a-zA-Z])(grave|acute|circ|uml|tilde)$/);
      if (acc) return (acc[1] + ACCENTS[acc[2]]).normalize('NFC');
      return m;
    });
  }
  return s;
}

function stripHtml(html = '') {
  return decodeEntities(
    decodeEntities(html)
      .replace(/<\/(li|p)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<sup>(.*?)<\/sup>\s*<sub>(.*?)<\/sub>/gi, '$1/$2')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u200b/g, '')
    .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function cleanBrand(b) {
  if (!b || /keine marke|no brand|senza marca/i.test(b)) return null;
  // "LIVARNO" -> "Livarno", ma lascia sigle corte (CAT, MAX'S WORLD resta leggibile)
  return b.length > 4 && b === b.toUpperCase() ? b.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : b;
}

function normalize(d, categoryLabel) {
  const won = d.keyfacts?.wonCategoryPrimary?.split('/').slice(1) || [];
  const stock = d.stockAvailability || {};
  const window = (stock.badgeInfoV2 || [])[0] || {};
  const badge = window.badges?.[0] || stock.badgeInfo?.badges?.[0] || null;
  const price = d.price || {};
  const disc = price.discount || {};
  const images = (d.imageList_V2 || []).map((im) => {
    const v = im.variants?.find((x) => x.ratio === '4:3') || im.variants?.[0];
    return v?.sizes?.mediumUrl || v?.sizes?.smallUrl;
  }).filter(Boolean);
  const fallbackImages = d.imageList || (d.image ? [d.image] : []);

  return {
    id: `lidl:${d.productId || d.itemId || d.erpNumber}`,
    store: 'lidl',
    title: decodeEntities(d.keyfacts?.title || d.title || d.fullTitle || ''),
    fullTitle: decodeEntities(d.fullTitle || ''),
    brand: cleanBrand(d.brand?.name),
    category: categoryLabel,
    subcategory: won[1] || null,
    department: won[0] || null,
    price: typeof price.price === 'number' ? price.price : null,
    oldPrice: price.oldPrice ?? disc.deletedPrice ?? null,
    discountPct: disc.percentageDiscount ?? null,
    basePrice: price.basePrice?.text || null,
    packaging: price.packaging?.text || null,
    images: images.length ? images : fallbackImages,
    features: stripHtml(d.keyfacts?.description),
    note: stripHtml(d.keyfacts?.supplementalDescription).join(' ') || null,
    ian: d.ians?.[0] || null,
    url: SITE + (d.canonicalUrl || d.canonicalPath || ''),
    availabilityText: badge?.text || null,
    availabilityType: badge?.type || null,
    onlineAvailable: !!stock.onlineAvailable,
    validFrom: window.validFrom ? window.validFrom * 1000 : (d.storeStartDate ? d.storeStartDate * 1000 : null),
    validUntil: window.validUntil ? window.validUntil * 1000 : null,
  };
}

export async function scrapeLidl(log = console.log) {
  // 1. scopro le categorie dalle faccette
  const first = await getJson('&q=*&fetchsize=1');
  const catFacet = (first.facets || []).find((f) => /categor/i.test(f.label || f.name || ''));
  const cats = (catFacet?.topvalues || catFacet?.values || [])
    .filter((c) => c.value && !EXCLUDED_CATEGORY_IDS.has(String(c.value)));
  if (!cats.length) throw new Error('Nessuna categoria trovata: il formato del sito Lidl potrebbe essere cambiato.');

  const byId = new Map();
  for (const c of cats) {
    log(`  Lidl › ${c.label} (${c.count})`);
    await sleep(800);
    const items = await fetchAllPages(`&q=*&category.id=${encodeURIComponent(c.value)}`);
    for (const d of items) {
      const won = d.keyfacts?.wonCategoryPrimary || '';
      if (EXCLUDED_WON_PREFIX.some((p) => won.includes(`/${p}`))) continue;
      if ((d.category || d.keyfacts?.analyticsCategory) === 'Food') continue;
      if (!d.havingPrice && !d.price) continue;
      const p = normalize(d, c.label);
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
  }
  return [...byId.values()];
}
