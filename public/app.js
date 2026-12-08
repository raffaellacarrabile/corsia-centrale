// Corsia Centrale — interfaccia
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const DAY = 86400000;
const PAGE_LIMIT = 60;
const STORES = {
  lidl: { name: 'Lidl', site: 'lidl.it' },
  eurospin: { name: 'Eurospin', site: 'Eurospin Online' },
  md: { name: 'MD', site: 'MD Webstore' },
};
const storeLabel = (k) => STORES[k]?.name || k || 'Negozio';

const state = {
  products: [],
  meta: null,
  staticMode: false,
  historyCache: null,
  view: 'now',
  q: '',
  stores: new Set(),
  cats: new Set(),
  brands: new Set(),
  min: null,
  max: null,
  onlyDisc: false,
  showEnded: false,
  day: null, // 'YYYY-MM-DD'
  sort: 'date',
  limit: PAGE_LIMIT,
  favs: loadFavs(),
};

// ───────── utilità ─────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDay = (ts, opts = { weekday: 'long', day: '2-digit', month: '2-digit' }) => new Intl.DateTimeFormat('it-IT', opts).format(ts);
const euro = (n) => n == null ? '—' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);

function priceHtml(n) {
  if (n == null) return '<span>—</span>';
  const [i, c] = n.toFixed(2).split('.');
  return `<span class="cur">€</span>${i}<sup>,${c}</sup>`;
}

function endOf(p) {
  if (!p.validUntil) return null;
  const d = new Date(p.validUntil);
  // se la data è a mezzanotte vale per tutto quel giorno
  return d.getHours() === 0 && d.getMinutes() === 0 ? p.validUntil + DAY - 1 : p.validUntil;
}

function statusOf(p, now = Date.now()) {
  if (p.validFrom && p.validFrom > now) return 'soon';
  const end = endOf(p);
  if (end && end < now) return 'ended';
  return 'now';
}

function whenText(p) {
  const st = statusOf(p);
  const end = endOf(p);
  const from = p.validFrom ? fmtDay(p.validFrom, { weekday: 'short', day: '2-digit', month: '2-digit' }) : null;
  const to = end ? fmtDay(end, { weekday: 'short', day: '2-digit', month: '2-digit' }) : null;
  const where = p.onlineAvailable ? 'online / ritiro' : 'solo in negozio';
  if (st === 'soon') return `Arriva ${from}${to ? ` · fino a ${to}` : ''} · ${where}`;
  if (st === 'ended') return `Terminata${to ? ` ${to}` : ''}`;
  if (p.store !== 'lidl') return p.availabilityText || where;
  if (to) return `Fino a ${to} · ${where}`;
  return `Da ${from ?? 'subito'} · fino a esaurimento · ${where}`;
}

function flagsOf(p) {
  const st = statusOf(p);
  const f = [];
  if (st === 'soon') f.push(['soon', 'In arrivo']);
  else if (st === 'ended') f.push(['ended', 'Terminata']);
  else if (p.validFrom && Date.now() - p.validFrom < 4 * DAY) f.push(['new', 'Nuovo']);
  if (p.maxPrice != null && p.price != null && p.price < p.maxPrice) f.push(['low', 'Prezzo calato']);
  return f;
}

// ───────── preferiti ─────────
function loadFavs() {
  try { return JSON.parse(localStorage.getItem('cc:favs')) || {}; } catch { return {}; }
}
function saveFavs() {
  localStorage.setItem('cc:favs', JSON.stringify(state.favs));
  $('#fav-count').textContent = Object.keys(state.favs).length;
}
function toggleFav(id) {
  if (state.favs[id]) {
    delete state.favs[id];
    toast('Tolto dai preferiti');
  } else {
    const p = state.products.find((x) => x.id === id);
    if (!p) return;
    const { id: pid, title, brand, price, images, url, validFrom, validUntil, store, category } = p;
    state.favs[id] = { id: pid, title, brand, price, images: images.slice(0, 1), url, validFrom, validUntil, store, category, addedAt: Date.now() };
    toast('Aggiunto ai preferiti');
  }
  saveFavs();
  $$(`.heart[data-id="${CSS.escape(id)}"]`).forEach((b) => b.classList.toggle('is-on', !!state.favs[id]));
  $$('.js-fav-detail').forEach((b) => { if (b.dataset.id === id) b.textContent = state.favs[id] ? 'Togli dai preferiti' : 'Salva nei preferiti'; });
  if (state.view === 'fav') render();
}

// ───────── dati ─────────
async function load() {
  renderSkeleton();
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  let loaded = false;
  if (isLocal) {
    try {
      const res = await fetch('./api/data');
      if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
        const j = await res.json();
        state.products = j.products || [];
        state.meta = j.meta;
        state.staticMode = false;
        loaded = true;
      }
    } catch {}
  }
  if (!loaded) {
    try {
      const bust = `?t=${Date.now()}`;
      const [rp, rm] = await Promise.all([
        fetch(`./data/products.json${bust}`),
        fetch(`./data/meta.json${bust}`),
      ]);
      if (!rp.ok) throw new Error('Dati non trovati');
      state.products = await rp.json();
      state.meta = rm.ok ? await rm.json() : null;
      state.staticMode = true;
      loaded = true;
    } catch {
      state.products = [];
      toast(isLocal ? 'Il server locale non risponde. Avvialo con Avvia.bat.' : 'Impossibile caricare i dati delle offerte.', true);
    }
  }
  const btn = $('#btn-update');
  if (btn) btn.querySelector('span').textContent = state.staticMode ? 'Ricarica' : 'Aggiorna dati';
  renderMeta();
  renderWeek();
  render();
}

async function update() {
  const btn = $('#btn-update');
  if (btn.classList.contains('is-busy')) return;
  if (state.staticMode) {
    btn.classList.add('is-busy');
    state.historyCache = null;
    await load();
    btn.classList.remove('is-busy');
    toast('Catalogo ricaricato');
    return;
  }
  btn.classList.add('is-busy');
  btn.querySelector('span').textContent = 'Aggiorno…';
  try {
    const res = await fetch('./api/update', { method: 'POST' });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || 'Aggiornamento non riuscito');
    await load();
    toast(`Dati aggiornati: ${j.count} prodotti`);
  } catch (e) {
    toast(`Aggiornamento non riuscito: ${e.message}. Riprova tra qualche minuto.`, true);
  } finally {
    btn.classList.remove('is-busy');
    btn.querySelector('span').textContent = 'Aggiorna dati';
  }
}

function renderMeta() {
  const el = $('#updated');
  if (!state.meta) { el.textContent = 'Nessun dato ancora scaricato.'; return; }
  const d = new Date(state.meta.updatedAt);
  const age = Date.now() - d.getTime();
  const c = state.meta.counts || {};
  const parts = Object.entries(c).filter(([, n]) => n > 0).map(([k, n]) => `${storeLabel(k)} ${n}`);
  el.textContent = `Aggiornato ${fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${parts.length ? ' · ' + parts.join(' · ') : ''}${age > 2 * DAY ? ' · conviene aggiornare' : ''}`;
  $('#fav-count').textContent = Object.keys(state.favs).length;
}

// ───────── striscia settimana ─────────
function renderWeek() {
  const today = startOfDay(Date.now());
  const dow = (new Date(today).getDay() + 6) % 7; // 0 = lunedì
  const start = today - dow * DAY;
  const counts = {};
  for (const p of state.products) if (p.validFrom) { const k = dayKey(p.validFrom); counts[k] = (counts[k] || 0) + 1; }
  const cells = [];
  for (let i = 0; i < 14; i++) {
    const ts = start + i * DAY;
    const k = dayKey(ts);
    const n = counts[k] || 0;
    const cls = ['day', n ? 'has-drop' : 'is-empty', ts === today ? 'is-today' : '', state.day === k ? 'is-active' : ''].join(' ');
    cells.push(`<button class="${cls}" data-day="${k}" ${n ? '' : 'disabled'} aria-pressed="${state.day === k}">
      <span class="day__wd">${fmtDay(ts, { weekday: 'short' })}</span>
      <span class="day__date">${fmtDay(ts, { day: '2-digit' })}<small style="font-size:.55em;opacity:.6">/${fmtDay(ts, { month: '2-digit' })}</small></span>
      <span class="day__n">${n ? `${n} ${n === 1 ? 'arrivo' : 'arrivi'}` : '—'}</span>
    </button>`);
  }
  $('#week').innerHTML = cells.join('');
}

// ───────── filtri ─────────
function baseSet() {
  const now = Date.now();
  let list = state.products;
  if (state.view === 'now') list = list.filter((p) => statusOf(p, now) === 'now');
  else if (state.view === 'soon') list = list.filter((p) => statusOf(p, now) === 'soon');
  else if (state.view === 'all' && !state.showEnded) list = list.filter((p) => statusOf(p, now) !== 'ended');
  if (state.day) list = list.filter((p) => p.validFrom && dayKey(p.validFrom) === state.day);
  return list;
}

function applyFilters(list, skip = '') {
  const q = norm(state.q).trim();
  const words = q ? q.split(/\s+/) : [];
  return list.filter((p) => {
    if (words.length) {
      const hay = norm([storeLabel(p.store), p.title, p.fullTitle, p.brand, p.category, p.subcategory, p.features?.join(' '), p.note, p.ian].join(' '));
      if (!words.every((w) => hay.includes(w))) return false;
    }
    if (skip !== 'store' && state.stores.size && !state.stores.has(p.store)) return false;
    if (skip !== 'cat' && state.cats.size && !state.cats.has(p.category)) return false;
    if (skip !== 'brand' && state.brands.size && !state.brands.has(p.brand || 'Senza marca')) return false;
    if (state.min != null && (p.price ?? 0) < state.min) return false;
    if (state.max != null && (p.price ?? Infinity) > state.max) return false;
    if (state.onlyDisc && !p.discountPct) return false;
    return true;
  });
}

function sortList(list) {
  const s = state.sort;
  const by = {
    'date': (a, b) => (b.validFrom || 0) - (a.validFrom || 0) || a.title.localeCompare(b.title),
    'price-asc': (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
    'price-desc': (a, b) => (b.price ?? -1) - (a.price ?? -1),
    'disc': (a, b) => (b.discountPct || 0) - (a.discountPct || 0) || (a.price ?? 0) - (b.price ?? 0),
    'name': (a, b) => a.title.localeCompare(b.title, 'it'),
  }[s];
  if (state.view === 'soon' && s === 'date') return [...list].sort((a, b) => (a.validFrom || 0) - (b.validFrom || 0));
  return [...list].sort(by);
}

function countBy(list, key) {
  const m = new Map();
  for (const p of list) { const k = key(p); m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

function renderFilters(base) {
  const storeSrc = applyFilters(base, 'store');
  const catSrc = applyFilters(base, 'cat');
  const brandSrc = applyFilters(base, 'brand');
  const allStores = new Set([...countBy(base, (p) => p.store).map(([k]) => k), ...state.stores]);
  const storeCounts = new Map(countBy(storeSrc, (p) => p.store));
  $('#f-store').innerHTML = [...allStores].map((s) => `
    <label class="check"><input type="checkbox" data-store="${esc(s)}" ${state.stores.has(s) ? 'checked' : ''}> ${esc(storeLabel(s))} <span class="check__n">${storeCounts.get(s) || 0}</span></label>`).join('');
  const allCats = new Set([...countBy(base, (p) => p.category).map(([k]) => k), ...state.cats]);
  const catCounts = new Map(countBy(catSrc, (p) => p.category));
  $('#f-cat').innerHTML = [...allCats].sort().map((c) => `
    <label class="check"><input type="checkbox" data-cat="${esc(c)}" ${state.cats.has(c) ? 'checked' : ''}> ${esc(c)} <span class="check__n">${catCounts.get(c) || 0}</span></label>`).join('');
  const brandCounts = countBy(brandSrc, (p) => p.brand || 'Senza marca');
  for (const b of state.brands) if (!brandCounts.find(([k]) => k === b)) brandCounts.push([b, 0]);
  $('#f-brand').innerHTML = brandCounts.map(([b, n]) => `
    <label class="check"><input type="checkbox" data-brand="${esc(b)}" ${state.brands.has(b) ? 'checked' : ''}> ${esc(b)} <span class="check__n">${n}</span></label>`).join('');
}

// ───────── render ─────────
function cardHtml(p, extra = {}) {
  const st = extra.missing ? 'ended' : statusOf(p);
  const flags = extra.missing ? [['ended', 'Non più in elenco']] : flagsOf(p);
  const img = p.images?.[0];
  return `<article class="card ${st === 'ended' ? 'is-ended' : ''}" data-id="${esc(p.id)}" tabindex="0" aria-label="${esc(p.title)}, ${euro(p.price)}">
    <div class="card__img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</div>
    <div class="card__flags">${flags.map(([k, t]) => `<span class="flag flag--${k}">${t}</span>`).join('')}</div>
    <button class="heart ${state.favs[p.id] ? 'is-on' : ''}" data-id="${esc(p.id)}" type="button" aria-label="Preferito">
      <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>
    </button>
    <div class="card__body">
      <span class="store-pill store-pill--${esc(p.store)}">${esc(storeLabel(p.store))}</span>
      <span class="card__brand">${esc(p.brand || p.subcategory || p.category || '')}</span>
      <h3 class="card__title">${esc(p.title)}</h3>
      <span class="card__when ${st === 'soon' ? 'is-soon' : ''}">${extra.missing ? 'Offerta non più presente nel catalogo' : esc(whenText(p))}</span>
    </div>
    ${tagHtml(p)}
  </article>`;
}

function tagHtml(p, big = false) {
  const meta = [
    p.oldPrice ? `<span class="tag__old">${euro(p.oldPrice)}</span>` : '',
    p.packaging ? `<span>${esc(p.packaging)}</span>` : '',
    p.basePrice ? `<span>${esc(p.basePrice)}</span>` : '',
  ].filter(Boolean).join('');
  return `<div class="tag ${big ? 'tag--big' : ''}">
    <div class="tag__price">${priceHtml(p.price)}</div>
    ${meta ? `<div class="tag__meta">${meta}</div>` : ''}
    ${p.discountPct ? `<div class="tag__disc">−${p.discountPct}%</div>` : ''}
  </div>`;
}

function renderSkeleton() {
  $('#grid').innerHTML = Array.from({ length: 8 }, () => `<article class="card card--ghost"><div class="card__img"></div><div class="card__body"><span class="card__brand">&nbsp;</span><h3 class="card__title">&nbsp;</h3></div><div class="tag"><div class="tag__price">&nbsp;</div></div></article>`).join('');
}

function setTabs() {
  $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.view === state.view));
  const now = Date.now();
  $('#n-now').textContent = state.products.filter((p) => statusOf(p, now) === 'now').length || '';
  $('#n-soon').textContent = state.products.filter((p) => statusOf(p, now) === 'soon').length || '';
  $('#n-all').textContent = state.products.length || '';
}

function render() {
  setTabs();
  const main = $('#main');
  const grid = $('#grid');
  const empty = $('#empty');
  const ad = $('#active-day');
  main.classList.toggle('no-filters', state.view === 'action' || state.view === 'fav');
  $('.results__bar').hidden = state.view === 'action';
  empty.hidden = true;

  if (state.view === 'action') { ad.hidden = true; $('#more').hidden = true; return renderAction(); }
  if (state.view === 'fav') { ad.hidden = true; $('#more').hidden = true; return renderFavs(); }

  if (!state.products.length) {
    grid.innerHTML = '';
    $('#count').innerHTML = '';
    empty.hidden = false;
    empty.innerHTML = `<h3>Ancora nessuna offerta</h3><p>Scarica le offerte non alimentari della settimana da lidl.it. Ci vogliono circa 15 secondi.</p><button class="btn btn--dark js-update" type="button">Scarica le offerte</button>`;
    return;
  }

  const base = baseSet();
  renderFilters(base);
  const list = sortList(applyFilters(base));

  ad.hidden = !state.day;
  if (state.day) {
    const ts = new Date(state.day + 'T12:00').getTime();
    ad.innerHTML = `Arrivi di <b>${fmtDay(ts, { weekday: 'long', day: 'numeric', month: 'long' })}</b> <button class="link" id="clear-day" type="button">Mostra tutti i giorni</button>`;
  }

  const label = { now: 'Disponibili ora', soon: 'In arrivo', all: 'Tutto il catalogo' }[state.view];
  $('#count').innerHTML = `${label}<small>${list.length} ${list.length === 1 ? 'prodotto' : 'prodotti'}</small>`;
  const shown = list.slice(0, state.limit);
  grid.innerHTML = shown.map((p) => cardHtml(p)).join('');
  const more = $('#more');
  if (list.length > shown.length) {
    more.hidden = false;
    more.innerHTML = `<button class="btn btn--dark" id="load-more" type="button">Mostra altri (${list.length - shown.length} rimasti)</button>`;
  } else {
    more.hidden = true;
    more.innerHTML = '';
  }

  if (!list.length) {
    empty.hidden = false;
    const hasFilters = state.q || state.cats.size || state.brands.size || state.min != null || state.max != null || state.onlyDisc || state.day;
    empty.innerHTML = hasFilters
      ? `<h3>Nessun prodotto con questi filtri</h3><p>Prova a togliere qualche filtro o a cercare un'altra parola.</p><button class="btn btn--dark" id="reset-2" type="button">Azzera i filtri</button>`
      : state.view === 'soon'
        ? `<h3>Niente in arrivo per ora</h3><p>Lidl pubblica le nuove offerte qualche giorno prima. Aggiorna i dati verso il fine settimana.</p>`
        : `<h3>Vuoto</h3><p>Nessun prodotto in questa sezione.</p>`;
  }
}

function renderFavs() {
  const grid = $('#grid');
  const favs = Object.values(state.favs).sort((a, b) => b.addedAt - a.addedAt);
  const byId = new Map(state.products.map((p) => [p.id, p]));
  const items = favs.map((f) => byId.get(f.id) ? { p: byId.get(f.id) } : { p: f, missing: true });
  const live = items.filter((x) => !x.missing && statusOf(x.p) !== 'ended');
  const total = live.reduce((s, x) => s + (x.p.price || 0), 0);
  $('#count').innerHTML = `Preferiti<small>${items.length} ${items.length === 1 ? 'prodotto' : 'prodotti'}</small>`;
  if (!items.length) {
    grid.innerHTML = '';
    $('#empty').hidden = false;
    $('#empty').innerHTML = `<h3>Nessun preferito</h3><p>Tocca il cuore su un prodotto per salvarlo qui e fare la lista prima di andare al negozio.</p><button class="btn btn--dark" data-view="now" type="button">Guarda le offerte</button>`;
    return;
  }
  grid.innerHTML = `<div class="fav-summary" style="grid-column:1/-1"><span>${live.length} ancora disponibili · totale</span><strong>${euro(total)}</strong><button class="btn btn--small" id="clear-ended" type="button">Togli quelli terminati</button></div>`
    + items.map((x) => cardHtml(x.p, { missing: x.missing })).join('');
}

function renderAction() {
  $('#grid').innerHTML = `<div class="action-panel" style="grid-column:1/-1">
    <section class="action-card">
      <h2>Action<br>sul sito ufficiale</h2>
      <p>Il sito di Action blocca la lettura automatica con un controllo anti-bot, quindi qui non possiamo mostrare i suoi prodotti. Le offerte e il catalogo si consultano direttamente su action.com.</p>
      <div class="action-links">
        <a href="https://www.action.com/it-it/" target="_blank" rel="noopener"><span>Promo della settimana e catalogo</span><span>action.com ↗</span></a>
      </div>
    </section>
    <section class="action-card action-why">
      <h3>Quando cambiano le offerte</h3>
      <p>Le promo di Action partono il mercoledì e valgono fino al martedì successivo. Lidl porta il non alimentare in negozio di solito il lunedì e il giovedì: li vedi nella striscia dei giorni in alto.</p>
    </section>
  </div>`;
}

// ───────── dettaglio ─────────
async function openDetail(id) {
  const p = state.products.find((x) => x.id === id) || state.favs[id];
  if (!p) return;
  const dlg = $('#detail');
  const imgs = p.images || [];
  const sInfo = STORES[p.store] || { name: storeLabel(p.store), site: 'sito ufficiale' };
  const crumbs = [sInfo.name, p.category, p.subcategory].filter(Boolean).map(esc).join(' › ');
  $('#detail-body').innerHTML = `<button class="d__close" type="button" aria-label="Chiudi">×</button>
  <div class="d">
    <div class="d__gallery">
      <div class="d__main">${imgs[0] ? `<img id="d-img" src="${esc(imgs[0])}" alt="${esc(p.title)}">` : ''}</div>
      ${imgs.length > 1 ? `<div class="d__thumbs">${imgs.map((src, i) => `<button type="button" data-src="${esc(src)}" class="${i === 0 ? 'is-on' : ''}" aria-label="Foto ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <div class="d__info">
      <div class="d__crumbs">${crumbs}</div>
      <div>
        ${p.brand ? `<div class="d__brand">${esc(p.brand)}</div>` : ''}
        <h2 class="d__title" id="d-title">${esc(p.title)}</h2>
      </div>
      ${tagHtml(p, true)}
      <div class="d__when">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
        <span>${esc(p.availabilityText ? capital(p.availabilityText) : whenText(p))}${statusOf(p) === 'soon' && p.validFrom ? ` · ${fmtDay(p.validFrom, { weekday: 'long' })}` : ''}</span>
      </div>
      ${p.features?.length ? `<div><h3>Caratteristiche</h3><ul class="d__features">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
      ${p.note ? `<div class="d__meta"><span>${esc(p.note)}</span></div>` : ''}
      <div><h3>Storico prezzo</h3><div id="d-chart"><p class="chart-note">Carico…</p></div></div>
      <div class="d__actions">
        <a class="btn btn--dark" href="${esc(p.url)}" target="_blank" rel="noopener">Apri su ${esc(sInfo.site)} ↗</a>
        <button class="btn btn--line js-fav-detail" data-id="${esc(p.id)}" type="button">${state.favs[p.id] ? 'Togli dai preferiti' : 'Salva nei preferiti'}</button>
      </div>
      <div class="d__meta">${p.ian ? `<span>IAN ${esc(p.ian)}</span>` : ''}${p.firstSeen ? `<span>Visto la prima volta il ${new Date(p.firstSeen).toLocaleDateString('it-IT')}</span>` : ''}</div>
    </div>
  </div>`;
  dlg.showModal();
  $('.d__close', dlg).focus();
  try {
    let h = null;
    if (state.staticMode) {
      if (!state.historyCache) {
        const r = await fetch('./data/history.json');
        state.historyCache = r.ok ? await r.json() : {};
      }
      h = state.historyCache[id] || null;
    } else {
      h = await (await fetch(`./api/history?id=${encodeURIComponent(id)}`)).json();
    }
    $('#d-chart').innerHTML = chartHtml(h?.prices || []);
  } catch { $('#d-chart').innerHTML = '<p class="chart-note">Storico non disponibile.</p>'; }
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function chartHtml(points) {
  if (!points.length) return '<p class="chart-note">Nessun prezzo registrato.</p>';
  if (points.length === 1) {
    return `<p class="chart-note">Primo rilevamento il ${new Date(points[0].d).toLocaleDateString('it-IT')} a ${euro(points[0].p)}. Il grafico si riempie a ogni aggiornamento: se il prodotto torna in offerta nelle prossime settimane vedrai se il prezzo cambia.</p>`;
  }
  const W = 440, H = 150, P = { l: 46, r: 12, t: 12, b: 24 };
  const ts = points.map((x) => new Date(x.d).getTime());
  const ps = points.map((x) => x.p);
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  if (lo === hi) { lo -= 1; hi += 1; }
  const x = (t) => P.l + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  // linea a gradini: il prezzo resta uguale fino al punto successivo
  let d = '';
  points.forEach((pt, i) => {
    const X = x(ts[i]), Y = y(pt.p);
    d += i === 0 ? `M${X},${Y}` : `H${X}V${Y}`;
  });
  const fmtShort = (t) => new Date(t).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Storico prezzo da ${euro(Math.min(...ps))} a ${euro(Math.max(...ps))}">
    <line class="chart__grid" x1="${P.l}" x2="${W - P.r}" y1="${y(hi)}" y2="${y(hi)}"/>
    <line class="chart__grid" x1="${P.l}" x2="${W - P.r}" y1="${y(lo)}" y2="${y(lo)}"/>
    <text x="${P.l - 6}" y="${y(hi) + 4}" text-anchor="end">${hi.toFixed(2)}</text>
    <text x="${P.l - 6}" y="${y(lo) + 4}" text-anchor="end">${lo.toFixed(2)}</text>
    <path class="chart__line" d="${d}"/>
    ${points.map((pt, i) => `<circle class="chart__dot" cx="${x(ts[i])}" cy="${y(pt.p)}" r="4"><title>${new Date(pt.d).toLocaleDateString('it-IT')}: ${euro(pt.p)}</title></circle>`).join('')}
    <text x="${P.l}" y="${H - 6}">${fmtShort(t0)}</text>
    <text x="${W - P.r}" y="${H - 6}" text-anchor="end">${fmtShort(t1)}</text>
  </svg>
  <p class="chart-note">Minimo ${euro(Math.min(...ps))} · massimo ${euro(Math.max(...ps))} · ${points.length} rilevamenti</p>`;
}

// ───────── toast ─────────
let toastTimer;
function toast(msg, error = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('is-error', error);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, error ? 6000 : 2200);
}

// ───────── eventi ─────────
function resetFilters() {
  state.q = ''; $('#q').value = '';
  state.stores.clear(); state.cats.clear(); state.brands.clear();
  state.min = state.max = null; $('#f-min').value = ''; $('#f-max').value = '';
  state.onlyDisc = false; $('#f-disc').checked = false;
  state.day = null;
  state.limit = PAGE_LIMIT;
  renderWeek();
  render();
}

function setView(v) {
  state.view = v;
  state.limit = PAGE_LIMIT;
  if (v === 'fav' || v === 'action') state.day = null;
  renderWeek();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', (e) => {
  const heart = e.target.closest('.heart');
  if (heart) { e.stopPropagation(); return toggleFav(heart.dataset.id); }
  const favBtn = e.target.closest('.js-fav-detail');
  if (favBtn) return toggleFav(favBtn.dataset.id);
  const viewBtn = e.target.closest('[data-view]');
  if (viewBtn) { e.preventDefault(); return setView(viewBtn.dataset.view); }
  const day = e.target.closest('.day');
  if (day && !day.disabled) {
    state.day = state.day === day.dataset.day ? null : day.dataset.day;
    if (state.day && state.view !== 'all') state.view = 'all';
    renderWeek(); render();
    return;
  }
  if (e.target.closest('#clear-day')) { state.day = null; state.limit = PAGE_LIMIT; renderWeek(); return render(); }
  if (e.target.closest('#load-more')) { state.limit += PAGE_LIMIT; return render(); }
  if (e.target.closest('#reset, #reset-2')) return resetFilters();
  if (e.target.closest('.js-update')) return update();
  if (e.target.closest('#clear-ended')) {
    const byId = new Map(state.products.map((p) => [p.id, p]));
    for (const id of Object.keys(state.favs)) { const p = byId.get(id); if (!p || statusOf(p) === 'ended') delete state.favs[id]; }
    saveFavs(); return render();
  }
  if (e.target.closest('.d__close')) return $('#detail').close();
  const thumb = e.target.closest('.d__thumbs button');
  if (thumb) {
    $('#d-img').src = thumb.dataset.src;
    $$('.d__thumbs button').forEach((b) => b.classList.toggle('is-on', b === thumb));
    return;
  }
  const card = e.target.closest('.card[data-id]');
  if (card) return openDetail(card.dataset.id);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('.card[data-id]')) openDetail(e.target.dataset.id);
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); $('#q').focus(); }
});

$('#detail').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#btn-update').addEventListener('click', update);
$('#toggle-filters').addEventListener('click', () => $('#filters').classList.toggle('is-open'));

let qTimer;
$('#q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => {
    state.q = e.target.value;
    if (state.q && (state.view === 'fav' || state.view === 'action')) state.view = 'all';
    render();
  }, 120);
});
$('#filters').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.store) { t.checked ? state.stores.add(t.dataset.store) : state.stores.delete(t.dataset.store); }
  else if (t.dataset.cat) { t.checked ? state.cats.add(t.dataset.cat) : state.cats.delete(t.dataset.cat); }
  else if (t.dataset.brand) { t.checked ? state.brands.add(t.dataset.brand) : state.brands.delete(t.dataset.brand); }
  else if (t.id === 'f-disc') state.onlyDisc = t.checked;
  else if (t.id === 'f-ended') { state.showEnded = t.checked; if (t.checked && state.view !== 'all') state.view = 'all'; }
  state.limit = PAGE_LIMIT;
  render();
});
for (const id of ['f-min', 'f-max']) {
  $('#' + id).addEventListener('input', (e) => {
    const v = e.target.value === '' ? null : Number(e.target.value);
    state[id === 'f-min' ? 'min' : 'max'] = Number.isFinite(v) ? v : null;
    render();
  });
}
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

load();
