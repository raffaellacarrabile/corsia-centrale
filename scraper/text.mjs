// Decodifica entità HTML e pulisce stringhe/liste provenienti dai cataloghi
const ENTITIES = {
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
  sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾',
  deg: '°', reg: '®', trade: '™', copy: '©', times: '×', euro: '€', micro: 'µ',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', bull: '•', middot: '·', plusmn: '±', Oslash: 'Ø', oslash: 'ø',
  szlig: 'ß', ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', frasl: '⁄',
};
const ACCENTS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', uml: '\u0308', tilde: '\u0303' };

export function decodeEntities(s = '') {
  for (let i = 0; i < 2; i++) {
    s = String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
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

export function stripHtml(html = '') {
  return decodeEntities(
    decodeEntities(html)
      .replace(/<\/(li|p|div)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<sup>(.*?)<\/sup>\s*<sub>(.*?)<\/sub>/gi, '$1/$2')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u200b/g, '')
    .split('\n')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function cleanBrand(b) {
  if (!b || /keine marke|no brand|senza marca/i.test(b)) return null;
  const s = decodeEntities(b).trim();
  if (!s) return null;
  return s.length > 4 && s === s.toUpperCase()
    ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase())
    : s;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
