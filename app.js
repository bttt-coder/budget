'use strict';
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const WIN = /Windows/.test(navigator.userAgent);
const att = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Windows has no flag pictures and shows them as letters ("KG"), so there they are left out. Editable values use att() and keep them.
const esc = s => att(WIN ? String(s ?? '').replace(/\s*[\u{1F1E6}-\u{1F1FF}]{2}/gu, '') : s);
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
// "1 234,56", "1,234.56" and "1.234,56" are all 1234.56
function pn(v) { let s = String(v).replace(/\s/g, ''); const c = s.lastIndexOf(','), d = s.lastIndexOf('.'); if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); else s = s.replace(',', '.'); return parseFloat(s); }
const r2 = n => Math.round(n * 100) / 100;
const live = a => a.filter(x => !x.x);
const byOrder = (a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name);
const BASE = 'KGS';
const SYM = { KGS: 'сом', USD: '$', EUR: '€', TRY: '₺', THB: '฿', RUB: '₽', KZT: '₸', GBP: '£', CNY: '¥' };
const CRYPTO = { ETH: 'ethereum', BTC: 'bitcoin', USDT: 'tether', SOL: 'solana', TON: 'the-open-network', BNB: 'binancecoin' };
const FALLBACK = { USD: 1, KGS: 87.45, EUR: 0.86, TRY: 43, THB: 33, RUB: 80, KZT: 520, ETH: 1 / 3000, BTC: 1 / 90000, USDT: 1 };
const HUES = ['#d85a30', '#d4537e', '#ba7517', '#1d9e75', '#378add', '#9160e8', '#993c1d', '#639922', '#0097a7', '#c04fb4', '#c4304c', '#a3961a', '#4a55b8', '#8c3c86', '#437200', '#a3394e', '#00729b', '#746400', '#007a55', '#4c8fb0', '#2fae5a', '#7a5a46', '#b86a9a'];
const oklab = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// The usual colour of the common kinds of category, by icon.
const ICON_HUE = { movie: '#d85a30', 'baby-carriage': '#d4537e', 'device-laptop': '#ba7517', 'photo-dollar': '#1d9e75', home: '#378add', users: '#9160e8', 'shopping-bag': '#993c1d', pill: '#639922', 'shopping-cart': '#0097a7', 'tools-kitchen-2': '#c04fb4', 'chart-line': '#4a55b8', gift: '#c4304c', bus: '#a3961a', confetti: '#8c3c86', dots: '#74747c' };
// Colours of the main categories: the user's own choice, else the usual colour of its icon, else the most different free one.
// Only the order of categories matters, never the amounts, so a category keeps its colour from month to month and on every device.
function assignColors(tops, iconOf) {
  const out = new Map(), used = [], take = (c, h) => { out.set(c.id, h); used.push(oklab(h)); }, gap = v => Math.min(1, ...used.map(u => far(u, v)));
  for (const c of tops) if (c.col) take(c, c.col);
  for (const c of tops) { const h = ICON_HUE[iconOf(c)]; if (!out.has(c.id) && h && (iconOf(c) === 'dots' || gap(oklab(h)) > .02)) take(c, h); }
  for (const c of tops) if (!out.has(c.id)) take(c, HUES.reduce((a, b) => gap(oklab(b)) > gap(oklab(a)) + 1e-9 ? b : a));
  return out;
}
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
// Debts: [label, effect on the account, effect on "they owe me"]. Not expenses and not income.
const DEBT = { l: ['Дал в долг', -1, 1], r: ['Мне вернули', 1, -1], b: ['Взял в долг', 1, -1], p: ['Вернул долг', -1, 1] };
const EVERY = { week: 'Каждую неделю', month: 'Каждый месяц', half: 'Раз в полгода', year: 'Каждый год' };

/* ---------- state ---------- */
let S = { accounts: [], cats: [], tx: [], rec: [], rules: [], settings: { curs: ['KGS', 'USD', 'TRY', 'THB', 'EUR', 'RUB'], u: 0 }, rates: { ...FALLBACK }, ratesAt: 0 };
let L = { pin: null, bio: null, lockMin: 1, hide: false, gClientId: '', lastSync: 0, lastAcc: '' }; // this device only
let accMap = new Map(), catMap = new Map();
let view = 'home', month = today().slice(0, 7), repType = 'e', repYear = false, fAcc = '', search = '', fil = null, LISTS = [], open = new Set(), sub = '';

let dbP = null; // one connection for the whole session: a save started while the app is closing has time to finish
function idb() { return dbP = dbP || new Promise((res, rej) => { const r = indexedDB.open('budget', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); dbP = null; }; res(r.result); }; r.onerror = () => { dbP = null; rej(r.error); }; }); }
async function dbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function dbSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
let saveT = 0, savePend = false;
function flush() { if (!savePend) return Promise.resolve(); clearTimeout(saveT); savePend = false; return dbSet('state', S).then(() => BC?.postMessage(1)).catch(e => toast('Не удалось сохранить: ' + e.message)); }
// L.dirty = time of the last change that Google Drive does not have yet.
function save(noSync) { savePend = true; clearTimeout(saveT); saveT = setTimeout(flush, 30); if (!noSync) { L.dirty = Date.now(); saveL(); scheduleSync(); } }
addEventListener('pagehide', flush);
function saveL() { localStorage.setItem('budget.local', JSON.stringify(L)); }
let COL = new Map();
function reindex() { accMap = new Map(S.accounts.map(a => [a.id, a])); catMap = new Map(S.cats.map(c => [c.id, c])); COL = new Map(['exp', 'inc'].flatMap(ty => [...assignColors(allTops(ty), catIcon)])); PAS = assignPass(); countUse(); }
// h: hidden. Such an account or category keeps its operations and colour but is not offered anywhere.
const allTops = type => live(S.cats).filter(c => c.type === type && (!c.parent || !catMap.has(c.parent))).sort(byOrder);
const topCats = type => allTops(type).filter(c => !c.h).sort(byUse);
const kidCats = id => live(S.cats).filter(c => c.parent === id && !c.h).sort(byUse);
const shownAccs = () => { const l = live(S.accounts).sort(byOrder), v = l.filter(a => !a.h); return v.length ? v : l; };
// The most used categories of the half year before this month come first. The order changes only on the 1st, so the circles do not jump about.
let USE = new Map(), useKey = '';
function countUse() {
  const m0 = today().slice(0, 7) + '-01', k = m0 + ':' + S.tx.length; if (k === useKey) return; useKey = k; USE = new Map();
  const from = iso(new Date(Date.parse(m0 + 'T12:00') - 183 * 864e5));
  for (const t of S.tx) if (!t.x && t.cat && t.d >= from && t.d < m0) for (const id of new Set([t.cat, catMap.get(t.cat)?.parent])) if (id) USE.set(id, (USE.get(id) || 0) + 1);
}
const byUse = (a, b) => (USE.get(b.id) || 0) - (USE.get(a.id) || 0) || byOrder(a, b);
const topOf = c => c?.parent && catMap.get(c.parent) || c;
function catIcon(c) {
  if (!c) return 'dots'; if (c.ic && ICON[c.ic]) return c.ic; const g = c.type === 'inc' && c.parent && LOGO.find(([re]) => re.test(c.name)); if (g) return g[1];
  const w = ICON_WORDS.find(([re]) => re.test(c.name)); if (w) return w[1];
  const p = c.parent && catMap.get(c.parent); return p ? catIcon(p) : ICON_EMOJI[c.icon] || 'dots';
}
const catColor = c => COL.get(topOf(c)?.id) || '#74747c';
const dim = col => `background:color-mix(in srgb,${col} 24%,#000);color:color-mix(in srgb,${col} 55%,#fff)`;
const box = n => `<div class="i">${ic(n)}</div>`;

/* ---------- money ---------- */
const rate = c => S.rates[c] || FALLBACK[c] || 1;
const conv = (a, from, to) => from === to ? a : a / rate(from) * rate(to);
const sym = c => SYM[c] || c;
function num(n, cur) { const cr = CRYPTO[cur]; n = (cr ? n : r2(n)) || 0; return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: cr || Number.isInteger(n) ? 0 : 2, maximumFractionDigits: cr ? 6 : 2 }).format(n).replace('-', '−'); }
function money(n, cur) { return L.hide ? '•••' : num(n, cur) + ' ' + sym(cur); }
function balances() {
  const b = new Map(S.accounts.map(a => [a.id, a.initial || 0]));
  for (const t of S.tx) { if (t.x) continue; b.set(t.acc, (b.get(t.acc) || 0) + (t.t === 'i' || DEBT[t.t]?.[1] > 0 ? t.amt : -t.amt)); if (t.t === 'x') b.set(t.to, (b.get(t.to) || 0) + t.toAmt); }
  return b;
}
const MAINC = () => S.settings.main || 'USD';
// Value in the main currency. Money that was paid in it is taken as is; the rest goes through the rate saved with the operation.
const val = t => { const M = MAINC(); return accMap.get(t.acc)?.cur === M ? t.amt : t.orig?.c === M ? t.orig.a : conv(t.k || 0, BASE, M); };
const mv = v => money(Math.round(v), MAINC()), nb = l => l.map((x, i) => `<span class="nb">${x}${i < l.length - 1 ? ' ·' : ''}</span>`).join(' ');
function catName(id) { const c = catMap.get(id); if (!c) return 'Без категории'; const p = c.parent && catMap.get(c.parent); return p ? p.name + ' / ' + c.name : c.name; }
function sortedTx() { return live(S.tx).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.ts || 0) - (a.ts || 0)); }

/* ---------- rates ---------- */
async function fetchRates(manual) {
  try {
    const j = await (await fetch('https://open.er-api.com/v6/latest/USD')).json();
    if (j.rates) S.rates = { ...S.rates, ...j.rates };
    const need = [...new Set([...S.accounts.map(a => a.cur), ...S.settings.curs])].filter(c => CRYPTO[c]);
    if (need.length) {
      const ids = need.map(c => CRYPTO[c]).join(',');
      const p = await (await fetch('https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=' + ids)).json();
      for (const c of need) if (p[CRYPTO[c]]?.usd) S.rates[c] = 1 / p[CRYPTO[c]].usd;
    }
    S.ratesAt = Date.now(); save(true); render(); if (manual) toast('Курсы обновлены');
  } catch (e) { if (manual) toast('Нет связи — курсы не обновлены'); }
}

/* ---------- recurring ---------- */
function nextDate(d, every, day) {
  const [y, m, dd] = d.split('-').map(Number);
  if (every === 'week') return iso(new Date(y, m - 1, dd + 7));
  if (every === 'year') return iso(new Date(y + 1, m - 1, dd));
  if (every === 'half') return iso(new Date(y, m + 5, Math.min(day || dd, new Date(y, m + 6, 0).getDate())));
  const want = day || dd, last = new Date(y, m + 1, 0).getDate();
  return iso(new Date(y, m, Math.min(want, last)));
}
function runRec() {
  runDep();
  const now = today(), ids = new Set(S.tx.map(t => t.id)); let n = 0, moved = false;
  for (const r of S.rec) {
    if (r.x || !r.active || r.man) continue;
    for (let i = 0; i < 80 && r.next <= now; i++) {
      const id = r.id + ':' + r.next, a = accMap.get(r.acc);
      // Every device writes the same record by itself. Its time is the charge date, not "now", so that a later edit, deletion or price change made on another device always wins.
      if (!ids.has(id) && a) { S.tx.push({ id, t: 'e', d: r.next, ts: Date.parse(r.next), acc: r.acc, amt: r.amt, cat: r.cat, k: r2(conv(r.amt, a.cur, BASE)), note: r.name, rid: r.id, u: Date.parse(r.next) }); n++; }
      r.next = nextDate(r.next, r.every, r.day); moved = true;
    }
  }
  if (n) { save(); toast('Записано подписок: ' + n); } else if (moved) save(true);
}

// A payment the owner makes himself (r.man) is paid when an expense of about this size stands in the same category near the date. Later than that it is not asked about any more.
const PAYWIN = { week: [3, 3], month: [12, 17], half: [30, 60], year: [30, 60] };
function recPaid() {
  const now = dayN(today());
  for (const r of S.rec) {
    const c = accMap.get(r.acc)?.cur, [bef, aft] = PAYWIN[r.every] || PAYWIN.month; if (r.x || !r.man || !r.active || !c) continue;
    for (let i = 0; i < 60; i++) {
      const n = dayN(r.next); if (n - bef > now) break;
      const paid = S.tx.some(t => { if (t.x || t.t !== 'e' || t.cat !== r.cat) return false; const d = dayN(t.d); return d >= n - bef && d <= n + aft && Math.abs(conv(t.amt, accMap.get(t.acc)?.cur || BASE, c) - r.amt) <= r.amt * .4; });
      if (!paid && now <= n + aft) break;
      r.next = nextDate(r.next, r.every, r.day);
    }
  }
}
function payRec(id) {
  const r = S.rec.find(x => x.id === id), c = r && accMap.get(r.acc); if (!c) return; openTx(null, 'e', r.cat); if (!F) return;
  Object.assign(F, { acc: r.acc, cur: c.cur, expr: String(r.amt).replace('.', ','), note: r.name, manual: false, fresh: true }); F.was = sig(F); drawTx();
}

/* ---------- merge (import + sync) ---------- */
function merge(R) {
  let n = 0;
  for (const k of ['accounts', 'cats', 'tx', 'rec', 'rules']) {
    const m = new Map((S[k] || []).map(x => [x.id, x]));
    for (const r of R[k] || []) { const l = m.get(r.id); if (!l || (r.u || 0) > (l.u || 0)) { m.set(r.id, r); n++; } }
    S[k] = [...m.values()];
  }
  if (R.settings) mergeSettings(R.settings);
  reindex(); return n;
}
// Every setting has its own time of change (settings.at): a new device that only changed the currency cannot wipe the names kept on another one.
const setAt = (s, k) => !(k in s) ? -1 : s.at ? s.at[k] ?? 0 : s.u || 0;
function mergeSettings(R) {
  const s = S.settings, at = {};
  for (const k of new Set([...Object.keys(s), ...Object.keys(R)])) { if (k === 'u' || k === 'at') continue; const a = setAt(s, k), b = setAt(R, k); if (b > a) s[k] = R[k]; at[k] = Math.max(a, b); }
  s.at = at; s.u = Math.max(s.u || 0, R.u || 0);
}
function setS(k, v) { const s = S.settings; if (!s.at) { const at = {}; for (const x of Object.keys(s)) if (x !== 'u') at[x] = s.u || 0; s.at = at; } s[k] = v; s.at[k] = s.u = Date.now(); save(); }

/* ---------- UI shell ---------- */
let toastT = 0, toastF = null;
// A message; with btn it stays for seven seconds and its button does fn.
function toast(m, btn, fn, line) {
  if (line && L.hide) line = line.replace(/\d[\d\s]*(?:[.,]\d+)?/g, '••• '); const t = $('#toast'); clearTimeout(toastT); toastF = fn || null; t.className = fn ? 'act' : ''; t.innerHTML = `<span>${esc(m)}${line ? `<small>${esc(line)}</small>` : ''}</span>${fn ? `<button onclick="toastDo()">${btn}</button>` : ''}`; t.style.display = fn ? 'flex' : 'block';
  if (fn && !calm()) anim(t, [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], 200); toastT = setTimeout(toastHide, fn ? 7000 : 2600);
}
function toastHide() { clearTimeout(toastT); toastF = null; $('#toast').style.display = 'none'; }
function toastDo() { const f = toastF; toastHide(); f?.(); }
// Screens and sheets are history entries, so the phone's Back button steps back instead of leaving the app.
let popSkip = 0, depth = 0; // depth: history entries of the open sheet (1 = the sheet, 2 = the category picker inside it)
function clearFilters() { search = ''; fAcc = ''; fil = null; }
function go(v, s, keep) { if (v === 'ops' && !keep) clearFilters(); const ch = v !== view || (s || '') !== sub; view = v; sub = s || ''; if (ch) { history.replaceState({ ...history.state, y: $('#main').scrollTop }, ''); history.pushState({ v: view, s: sub }, ''); } render(); $('#main').scrollTop = 0; }
function back(v) { if (history.state?.v) history.back(); else go(v); }
const bk = v => `<button class="ib" onclick="back('${v}')" aria-label="Назад">${ic('chevron-left')}</button>`;
// Opens «Операции» with exactly these records (from «Команда» and «Обзор»).
function showList(i) { const [label, ids] = LISTS[i]; clearFilters(); fil = { label, ids: new Set(ids) }; go('ops', '', true); }
function sheetOpen() { const el = $('#sheet'); if (toastF) toastHide(); if (!el.classList.contains('on')) { el.classList.add('on'); if (!calm()) (innerWidth < 900 ? el : el.firstElementChild).animate([{ transform: 'translateY(9%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: EASE }); depth = 1; history.pushState({ sheet: 1, v: view, s: sub }, ''); tint(); } }
addEventListener('popstate', e => {
  if (popSkip > 0) { popSkip--; return; }
  if ($('#sheet').classList.contains('on')) {
    if (depth === 2) { depth = 1; F.pick = F.then = false; return drawTx(); } // Back in the category picker returns to the amount
    return closeSheet(true);
  }
  if (ST) { const f = ST.then; storyClose(); return f?.(); } const fr = view === 'co' && [sub, $('#main .co .ci')?.getBoundingClientRect()], st = e.state || {}; view = st.v || 'home'; sub = st.s || ''; if (view === 'imp' && !IMP) view = 'home'; render(); $('#main').scrollTop = st.y || 0; if (fr && view === 'home') fly(lpIcon($(`#main [data-lp="${fr[0]}"]`)), fr[1]);
});
const TM = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="3.5" y="4" width="17" height="4.2" rx="1.2"/><rect x="9.9" y="4" width="4.2" height="16.500" rx="1.2"/><rect x="6.8" y="11.6" width="10.4" height="2.4" rx="1"/></g></svg>';
function drawNav() {
  const items = [['accs', 'wallet', 'Счета'], ['home', 'chart-donut', 'Категории'], ['ops', 'receipt', 'Операции'], ['debts', 'heart-handshake', 'Долги'], ['rep', 'chart-bar', 'Обзор'], ['team', 'users-group', 'Команда', 1], ['subs', 'repeat', 'Подписки', 1], ['more', 'dots', 'Ещё', 1]];
  const phone = innerWidth < 900, cur = { co: 'home', cats: 'more', cat: 'more', curs: 'more', sec: 'more', sync: 'more', look: phone ? 'more' : 'look', imp: 'home', real: 'accs', team: phone ? 'rep' : 'team', trips: 'rep' }[view] || view;
  $('#nav').innerHTML = '<div class="brand"><i>' + TM + '</i>T-Money</div><div class="tabs">' + items.map(([v, i, n, desk]) =>
    `<button class="${desk ? 'desk ' : ''}${cur === v ? 'on' : ''}" onclick="go('${v}')"><b>${ic(i)}</b>${n}</button>`).join('') + '</div><button class="lkb desk '+(cur==='look'?'on':'')+'" onclick="go(\'look\')" title="Дизайн" aria-label="Дизайн"><b>' + ic('palette') + '</b><span>Дизайн</span></button><button class="fabb desk" onclick="openTx()">' + ic('plus') + 'Добавить</button>';
}
function render() {
  reindex(); recPaid(); drawNav(); LISTS = [];
  const empty = !live(S.accounts).length;
  $('#main').innerHTML = empty && view !== 'sync' ? vWelcome() : ({ home: vHome, co: vCatOps, ops: vOps, rep: vRep, subs: vSubs, accs: vAccs, more: vMore, trips: vTrips, cats: vCats, cat: vCat, curs: vCurs, sec: vSec, sync: vSync, imp: vImp, debts: vDebts, team: vTeam, real: vReal, look: vLook })[view]();
  if (L.hide) maskSums(); fitNames(); tint();
}
// «Скрывать суммы»: also the sums inside notes, names of subscriptions and foreign-currency prices.
function maskSums() { const w = document.createTreeWalker($('#main'), NodeFilter.SHOW_TEXT), re = /\d[\d\s]*(?:[.,]\d+)?\s?(сом|₽|\$|€|₺|฿|USD|KGS)/g; for (let t; t = w.nextNode();) if (/\d/.test(t.data)) t.data = t.data.replace(re, '••• $1'); }
// A name in the grid of circles takes up to two lines. A word that is still too wide for its column gets smaller letters.
// Big figures are made smaller until they fit their place.
function fitNames() {
  for (const e of document.querySelectorAll('.cg .nm')) { e.classList.remove('s', 'xs'); if (e.scrollWidth > e.clientWidth + 1) { e.classList.add('s'); if (e.scrollWidth > e.clientWidth + 1) e.classList.add('xs'); } }
  for (const e of document.querySelectorAll('#main .fit,#story .fit')) { e.style.fontSize = ''; const w = e.clientWidth; if (w && e.scrollWidth > w + 1) e.style.fontSize = Math.floor(parseFloat(getComputedStyle(e).fontSize) * w / e.scrollWidth * .985 * 10) / 10 + 'px'; }
}
document.fonts?.addEventListener('loadingdone', fitNames);
/* ---------- which service a software payment is for ---------- */
// The bank writes "GOOGLE *GOOGLE*ONE 04M 855-836- 3987"; on the screen it is "Google AI". The first match wins, so the shops that only pass the money on come last.
const SRV = [[/anthropic|claude/i, 'Claude'], [/open ?ai|chat ?gpt/i, 'ChatGPT'], [/google\W*(google\W*)?(one\b|ai\b|veo|gemini)|gemini|antigravity/i, 'Google AI'], [/eleven ?labs/i, 'ElevenLabs'], [/higgsfield/i, 'Higgsfield'], [/midjourney/i, 'Midjourney'], [/\bsuno\b/i, 'Suno'], [/topaz/i, 'Topaz'], [/runway/i, 'Runway'], [/\bkling\b/i, 'Kling'], [/leonardo/i, 'Leonardo'], [/mureka/i, 'Mureka'],
  [/adobe/i, 'Adobe'], [/artlist/i, 'Artlist'], [/epidemic/i, 'Epidemic Sound'], [/vidiq/i, 'VidIQ'], [/trello/i, 'Trello'], [/envato/i, 'Envato'], [/canva\b/i, 'Canva'], [/capcut/i, 'CapCut'], [/descri?pt/i, 'Descript'], [/google workspace/i, 'Google Workspace'], [/cloudflare/i, 'Cloudflare'], [/godaddy|\bdomain|домен/i, 'Домены и сайт'], [/wi?folio/i, 'Wfolio'], [/im ?stocker|i am stocker/i, 'ImStocker'], [/microstock/i, 'Microstockr'], [/xpiks/i, 'Xpiks'],
  [/spotify/i, 'Spotify'], [/netflix/i, 'Netflix'], [/(yandex|яндекс)\W*(plus|плюс)/i, 'Яндекс Плюс'], [/telegram/i, 'Telegram'], [/google\W*curr/i, 'Конвертер валют'], [/google/i, 'Google']];
const srvOf = s => (SRV.find(([re]) => re.test(s || '')) || [])[1] || '', OTHER = 'Другое';
const isSoft = c => c?.type === 'exp' && /программ|software/i.test(c.name), srvT = t => t.t === 'e' && isSoft(catMap.get(t.cat)) ? srvOf(t.note) : '';
const rawNote = t => !!t.src && (/\*/.test(t.note || '') || !/[a-zа-яё]/.test(t.note || '')); // the bank's own text, not the owner's words
const opName = t => { const s = srvT(t); return s && rawNote(t) ? s : t.note; };
// What the shown payments went to, biggest first. Only for lists that are mostly software.
function srvGroups(list) {
  const G = new Map(); let soft = 0, sum = 0;
  for (const t of list) { if (t.t !== 'e') return null; if (isSoft(catMap.get(t.cat))) soft++; const k = srvOf(t.note) || OTHER, g = G.get(k) || G.set(k, { v: 0, n: 0, last: '' }).get(k), v = val(t); g.v += v; g.n++; sum += v; if (t.d > g.last) g.last = t.d; }
  return soft * 2 >= list.length && G.size > 1 ? { sum, rows: [...G].sort((a, b) => (a[0] === OTHER) - (b[0] === OTHER) || b[1].v - a[1].v) } : null;
}
function srvCard(list) {
  const g = srvGroups(list); if (!g) return '';
  return `<div class="card srv" style="padding:4px 18px;margin:8px 0 12px"><div class="r" style="margin:10px 0 2px"><b>По сервисам</b><b>${mv(g.sum)}</b></div>${g.rows.map(([k, o]) => { const p = g.sum ? o.v / g.sum * 100 : 0; return `<button class="tx" onclick="go('ops','${k}',true)">${box(k === OTHER ? 'dots' : 'apps')}<div class="n">${k}<small>${o.n} ${plural(o.n, 'оплата', 'оплаты', 'оплат')} · последняя ${dm(o.last).replace(/^(\d+ \D{3}).*/, '$1')}</small><div class="bar" style="--w:${p.toFixed(1)}%;--v:${p.toFixed(1)}%;${catVars(catMap.get(list[0].cat))}"><i></i></div></div><div class="a">${mv(o.v)}<small>${p < 1 ? '&lt;1' : Math.round(p)}%</small></div></button>`; }).join('')}</div>`;
}
function txRow(t) {
  const a = accMap.get(t.acc), c = catMap.get(t.cat);
  if (DEBT[t.t]) return `<button class="tx" onclick="editDebt('${t.id}')">${box('heart-handshake')}<div class="n">${DEBT[t.t][0]}: ${esc(t.who)}<small>${esc([t.note, a?.name].filter(Boolean).join(' · '))}</small></div><div class="a ${DEBT[t.t][1] > 0 ? 'pos' : ''}">${DEBT[t.t][1] > 0 ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
  if (t.t === 'x') { const b = accMap.get(t.to); return `<button class="tx" onclick="openTx('${t.id}')">${box('arrows-exchange')}<div class="n">${esc(a?.name)} → ${esc(b?.name)}<small>${esc(t.note || 'Обмен')}</small></div><div class="a">${money(t.amt, a?.cur)}<small>${money(t.toAmt, b?.cur)}</small></div></button>`; }
  const sv = srvT(t), subl = [sv && !(view === 'ops' && fil) ? c.name : '', t.orig ? num(t.orig.a, t.orig.c) + ' ' + sym(t.orig.c) : '', sv && (rawNote(t) || t.note.toLowerCase() === sv.toLowerCase()) ? '' : t.note, a?.name, t.rid || t.sid ? 'подписка' : '', t.t === 'e' && flowOf(t) === 'i' ? 'доля автора, не расход' : ''].filter(Boolean).join(' · ');
  if (view === 'co') { const kid = t.cat !== sub ? c?.name || '' : '', nm = opName(t); return `<button class="tx" onclick="openTx('${t.id}')">${catBox(c)}<div class="n">${esc(nm || kid || c?.name)}<small>${esc([nm && kid !== nm ? kid : '', t.orig ? num(t.orig.a, t.orig.c) + ' ' + sym(t.orig.c) : '', a?.name, t.rid || t.sid ? 'подписка' : '', t.t === 'e' && flowOf(t) === 'i' ? 'доля автора, не расход' : ''].filter(Boolean).join(' · '))}</small></div><div class="a ${t.t === 'i' ? 'pos' : ''}">${t.t === 'i' ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`; }
  return `<button class="tx" onclick="openTx('${t.id}')">${catBox(c)}<div class="n">${esc(sv || catName(t.cat))}<small>${esc(subl)}</small></div><div class="a ${t.t === 'i' ? 'pos' : ''}">${t.t === 'i' ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
}
let teamYear = true;
const yearMode = () => (repYear && view === 'rep') || (teamYear && view === 'team') || (view === 'ops' && findBy() === 'y');
function monthNav() { const [y, m] = month.split('-').map(Number); const n = today(), far = yearMode() ? y !== +n.slice(0, 4) : month !== n.slice(0, 7), t = yearMode() ? 'К этому году' : 'К этому месяцу';
  return `<div class="r mn"><button class="ib pv" onclick="shiftMonth(-1)" aria-label="Назад">${ic('chevron-left')}</button><b>${yearMode() ? y : MONTHS[m - 1] + ' ' + y}</b><button class="ib nx" onclick="shiftMonth(1)" aria-label="Вперёд">${ic('chevron-right')}</button>${far ? `<button class="now" onclick="toNow()" aria-label="${t}" title="${t}"><svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v3M8 3v3"/><text x="12" y="17.4" text-anchor="middle" fill="currentColor" font-size="10.5" font-weight="800">${+n.slice(8)}</text></svg></button>` : ''}</div>`; }
function toNow() { const n = today().slice(0, 7), d = month < n ? 1 : -1; month = n; turn(d); }
function shiftMonth(n) { const [y, m] = month.split('-').map(Number); const d = yearMode() ? new Date(y + n, m - 1, 1) : new Date(y, m - 1 + n, 1); month = iso(d).slice(0, 7); turn(n); }
// The new month slides in from the side it came from.
function slideIn(n, stay) {
  if (!document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const mn = $('#main .mn'), els = [...document.querySelectorAll('#main .sl')];
  if (!els.length && mn) { let top = mn; while (top.parentElement && top.parentElement.childElementCount < 2) top = top.parentElement; if (top.closest('.hero')) top = top.closest('.hero'); for (let e = top.nextElementSibling; e; e = e.nextElementSibling) els.push(e); }
  for (const e of els) if (!stay || !stay.has(e) && !e.querySelector('.yb')) e.animate([{ transform: `translateX(${n > 0 ? 36 : -36}px)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-out' });
}
// A swipe left opens the next month, a swipe right the previous one, on every screen that has the month switch.
// It must be quick and clearly horizontal, and start away from the screen edges: those belong to the phone's own Back gesture.
let swipeAt = null;
const sideScroll = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 8 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; return false; };
addEventListener('touchstart', e => {
  const t = e.touches[0], el = e.target;
  swipeAt = e.touches.length === 1 && $('#main').contains(el) && $('#main .mn') && !$('#sheet').classList.contains('on') && !$('#lock').classList.contains('on')
    && t.clientX > 24 && t.clientX < innerWidth - 24 && !el.closest('input,select,textarea,.ybs') && !sideScroll(el) ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
}, { passive: true });
addEventListener('touchmove', e => { if (e.touches.length > 1) swipeAt = null; }, { passive: true });
addEventListener('touchcancel', () => { swipeAt = null; }, { passive: true });
addEventListener('touchend', e => {
  const s = swipeAt; swipeAt = null; if (!s) return;
  const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
  if (Math.abs(dx) >= 60 && Math.abs(dx) > 1.8 * Math.abs(dy) && Date.now() - s.t < 800 && $('#main .mn')) shiftMonth(dx < 0 ? 1 : -1);
}, { passive: true });

// Holding a finger on a category (or the right mouse button) opens its operations of the month. A short tap works as before.
let lpT = 0, lpAt = null, lpOff = false; // lpOff: the list is open and the finger is still down, so letting go must not press what is under it now
const lpStop = () => { clearTimeout(lpT); lpAt = null; };
function lpOpen(el) { lpStop(); swipeAt = null; if (!el.isConnected) return; lpOff = true; document.documentElement.classList.add('hold'); try { navigator.vibrate?.(15); } catch { } const r = lpIcon(el)?.getBoundingClientRect(); go('co', el.dataset.lp); fly($('#main .co .ci'), r); }
addEventListener('pointerdown', e => {
  lpStop(); lpOff = false; document.documentElement.classList.remove('hold'); const el = e.isPrimary && e.button === 0 && e.target.closest?.('[data-lp]'); if (!el) return;
  const me = lpAt = { x: e.clientX, y: e.clientY, t: e.timeStamp, el }; lpT = setTimeout(() => requestAnimationFrame(() => { if (lpAt === me) lpOpen(el); }), 450); // after a busy moment the finger's moves come first
}, true);
addEventListener('pointermove', e => { if (lpAt && Math.hypot(e.clientX - lpAt.x, e.clientY - lpAt.y) > 10) lpStop(); }, true);
addEventListener('pointerup', e => { if (lpAt && e.timeStamp - lpAt.t >= 450) lpOpen(lpAt.el); else lpStop(); }, true); // held long enough, only the phone was too busy to answer in time
addEventListener('pointercancel', lpStop, true);
addEventListener('click', e => { if (lpOff && e.detail) { e.preventDefault(); e.stopPropagation(); } lpOff = false; }, true);
addEventListener('contextmenu', e => { const el = e.target.closest?.('[data-lp]'); if (el || lpOff) e.preventDefault(); if (el && !lpOff) lpOpen(el); }, true);

/* ---------- motion: what stays on the screen moves and changes in its own place ---------- */
const calm = () => !document.body.animate || matchMedia('(prefers-reduced-motion: reduce)').matches, EASE = 'cubic-bezier(.22,.8,.24,1)', kidsOf = s => document.querySelectorAll('#main ' + s), anim = (e, k, ms = 360) => e.animate(k, { duration: ms, easing: EASE });
const posId = e => e.dataset.lp || e.dataset.rp;
function snap() {
  const o = { n: new Map(), w: new Map(), c: new Map(), p: new Map() };
  for (const e of kidsOf('[data-n]')) o.n.set(e.dataset.n, e._v ?? e.textContent);
  for (const e of kidsOf('[data-w]')) { const r = e.getBoundingClientRect(); o.w.set(e.dataset.w, e.dataset.w[0] === 'h' ? r.height : r.width); }
  for (const e of kidsOf('circle[data-c]')) { const s = getComputedStyle(e); o.c.set(e.dataset.c, [s.strokeDasharray, s.strokeDashoffset]); }
  for (const e of kidsOf('[data-lp],[data-rp]')) o.p.set(posId(e), e.getBoundingClientRect());
  return o;
}
// Draws the screen again and lets the figures roll, the donut and the bars change and the categories move to their new places.
function turn(n) {
  if (calm()) return render(); const o = snap(); render(); const stay = new Set(), pos = [...kidsOf('[data-lp],[data-rp]')].map(e => [e, o.p.get(posId(e)), e.getBoundingClientRect()]);
  const arcs = [...kidsOf('circle[data-c]')].map(e => { const s = getComputedStyle(e); return [e, [s.strokeDasharray, s.strokeDashoffset]]; }), seen = r => r && r.bottom > 0 && r.top < innerHeight, figs = [...kidsOf('[data-n]')].map(e => [e, seen(e.getBoundingClientRect())]), bars = [...kidsOf('[data-w]')].map(e => { const h = e.dataset.w[0] === 'h' ? 'height' : 'width'; return [e, h, e.getBoundingClientRect()[h]]; });
  for (const [e, r, q] of pos) {
    if (r) { const x = r.left - q.left, y = r.top - q.top; stay.add(e.closest('.sl')); if ((Math.abs(x) > 1 || Math.abs(y) > 1) && (seen(r) || seen(q))) anim(e, [{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }]); }
    else if (o.p.size && seen(q)) anim(e, [{ opacity: 0, transform: q.width < 130 ? 'scale(.6)' : 'translateY(14px)' }, { opacity: 1, transform: 'none' }]);
  }
  for (const [e, to] of arcs) { const f = o.c.get(e.dataset.c) || ['0px, 100px', to[1]]; if (o.c.size) anim(e, [{ strokeDasharray: f[0], strokeDashoffset: f[1] }, { strokeDasharray: to[0], strokeDashoffset: to[1] }], 460); }
  for (const [e, h, r] of bars) { const f = o.w.get(e.dataset.w); if (f != null && Math.abs(f - r) > .5) anim(e, [{ [h]: f + 'px' }, { [h]: r + 'px' }], 420); }
  for (const [e, on] of figs) { const f = o.n.get(e.dataset.n); if (f != null) { stay.add(e.closest('.sl')); if (on) roll(e, f); } }
  for (const e of kidsOf('.ch .ln')) { e.setAttribute('pathLength', 1); anim(e, [{ strokeDasharray: '0 1' }, { strokeDasharray: '1 1' }], 520); }
  if (n) { for (const e of kidsOf('.mn b')) anim(e, [{ transform: `translateX(${n > 0 ? 26 : -26}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 240); slideIn(n, stay); }
}
// Only the digits that differ roll: up when the sum grows, down when it gets smaller.
function roll(e, a) {
  const b = e._v = e.textContent; if (a === b || a.length > 16 || b.length > 16) return; const v = s => pn(s.replace('−', '-')) || 0, d = Math.abs(v(b)) >= Math.abs(v(a)) ? 1 : -1, n = Math.max(a.length, b.length), A = a.padStart(n), B = b.padStart(n), one = (x, y) => `<x-d><x-i>${esc(x)}</x-i><x-u>${esc(y)}</x-u></x-d>`; let last;
  e.innerHTML = e.tagName === 'SMALL' ? one(b, a) : [...B].map((c, i) => c === A[i] ? esc(c) : one(c, A[i])).join('');
  const l = [...e.querySelectorAll('x-d')]; l.forEach((x, i) => { const o = { duration: 300, delay: (l.length - 1 - i) * 14, easing: EASE, fill: 'both' }; x.firstChild.animate([{ transform: `translateY(${d * 70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], o); last = x.lastChild.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-d * 70}%)`, opacity: 0 }], o); });
  setTimeout(() => { if (e._v === b && e.querySelector('x-d')) e.textContent = b; }, 330 + l.length * 14);
}
// The circle of a category flies to its place on the next screen and back.
function fly(e, r) { if (!e || !r || !r.width || calm()) return; const q = e.getBoundingClientRect(); e.style.transition = 'none'; e.animate([{ transformOrigin: '0 0', transform: `translate(${r.left - q.left}px,${r.top - q.top}px) scale(${r.width / q.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 300, easing: EASE }).onfinish = () => { e.style.transition = ''; }; }
const lpIcon = el => el?.querySelector('.ci,.pn i,.ti');
function hideSums() { L.hide = !L.hide; saveL(); render(); if (!calm()) for (const e of kidsOf('.g,.a,.io b,.sts b,.gp,.ba')) anim(e, [{ filter: 'blur(9px)', opacity: .3 }, { filter: 'blur(0px)', opacity: 1 }], 320); }
const eye = () => `<button class="eye" onclick="hideSums()" aria-pressed="${!!L.hide}" aria-label="${L.hide ? 'Показать суммы' : 'Скрыть суммы'}" title="${L.hide ? 'Показать суммы' : 'Скрыть суммы'}">${ic(L.hide ? 'eye-off' : 'eye')}</button>`;

/* ---------- a finger over the bars of the year: the figures of the month under it, letting go opens the month ---------- */
let scr = null, yhWas = null;
const savedLine = o => o.s >= 0 ? `отложили ${mv(o.s)}${o.pc == null ? '' : ' · ' + pct(o.pc)}` : `расходов больше на ${mv(-o.s)}`;
// The hint stays until the finger has been used once, then the line tells what the year has saved.
function yearLine(y) { const o = savedIn(y); return !L.yh || !o.i && !o.e ? innerWidth < 900 ? 'проведите пальцем по столбикам' : 'наведите на месяц' : 'за год ' + savedLine(o); }
function pickMonth(m) { if (yhWas && !L.yh) { L.yh = 1; saveL(); } const n = m > month ? 1 : m < month ? -1 : 0; ybHide(); month = m; repYear = false; turn(n); }
function ybShow(x) {
  const g = $('#main .ybs'); if (!g) return null; const l = [...g.children], k = Math.max(0, l.findIndex((e, i) => x < e.getBoundingClientRect().right || i === l.length - 1)), b = l[k], m = b.dataset.mo, yb = g.parentElement;
  if (yhWas?.k === k) return m; if (!yhWas) yhWas = { a: yb.querySelector('.yh').innerHTML, b: yb.querySelector('.yh2').innerHTML }; yhWas.k = k; const o = savedIn(m);
  yb.querySelector('.yh').innerHTML = `<b>${MONTHS[k]}</b><span class="lg on"><i class="in"></i>${mv(o.i)}<i class="ex"></i>${mv(o.e)}</span>`; yb.querySelector('.yh2').textContent = !o.i && !o.e ? 'записей нет' : savedLine(o);
  g.classList.add('scr'); l.forEach((e, i) => e.classList.toggle('at', i === k)); return m;
}
function ybHide() { const yb = $('#main .yb'), was = yhWas; scr = yhWas = null; if (!was || !yb?.querySelector('.ybs.scr')) return; yb.querySelector('.yh').innerHTML = was.a; yb.querySelector('.yh2').innerHTML = was.b; const g = yb.querySelector('.ybs'); g.classList.remove('scr'); for (const e of g.children) e.classList.remove('at'); }
addEventListener('pointerdown', e => { const g = e.isPrimary && e.button === 0 && e.target.closest?.('.ybs'); scr = g ? { x: e.clientX, y: e.clientY, g } : null; }, true);
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse' && !e.buttons) { if (e.target.closest?.('.ybs')) ybShow(e.clientX); else if (yhWas) ybHide(); return; }
  if (!scr) return; if (!scr.on) { const dx = Math.abs(e.clientX - scr.x); if (dx < 7 || dx < Math.abs(e.clientY - scr.y)) return; scr.on = true; try { scr.g.setPointerCapture(e.pointerId); } catch { } }
  const was = scr.m; scr.m = ybShow(e.clientX); if (was && was !== scr.m) try { navigator.vibrate?.(5); } catch { }
}, true);
addEventListener('pointerup', () => { const s = scr; scr = null; if (!s?.on) return; const o = s.m && savedIn(s.m); if (o && (o.i || o.e)) pickMonth(s.m); else ybHide(); }, true);
addEventListener('pointercancel', () => { if (scr) ybHide(); }, true);

/* ---------- «Итоги»: the month or the year on a few full-screen cards ---------- */
let ST = null;
const prevOf = p => p.length === 4 ? String(p - 1) : iso(new Date(+p.slice(0, 4), +p.slice(5) - 2, 1)).slice(0, 7), sumUpOf = p => 'Итоги ' + (p.length === 4 ? p + ' года' : MONTHS_OF[+p.slice(5) - 1]), inOf = p => 'в ' + (p.length === 4 ? p + ' году' : MONTHS_IN[+p.slice(5) - 1]);
const hasOps = p => S.tx.some(t => !t.x && (flowOf(t) === 'e' || flowOf(t) === 'i') && t.d.startsWith(p));
const storyRow = (p, end) => `<button class="card r stb" onclick="storyOpen('${p}')"><span>${ic('sparkles')}<b>${sumUpOf(p)}${end}</b></span>${ic('chevron-right')}</button>`, storyBtn = p => p <= today().slice(0, p.length) && hasOps(p) ? storyRow(p, '') : '';
// In the first week of a month the finished one is offered until it is opened; in January it is the whole year.
const storyLast = () => { const d = today(); return prevOf(d.slice(5, 7) === '01' ? d.slice(0, 4) : d.slice(0, 7)); };
function storyDue() { const p = storyLast(); return +today().slice(8) <= 7 && L.rcp !== p && hasOps(p) ? storyRow(p, ' готовы') : ''; }
function storyCards(pre) {
  const yr = pre.length === 4, o = savedIn(pre), pv = prevOf(pre), q = savedIn(pv), G = repGroups('e', pre), T = S.tx.filter(t => !t.x && flowOf(t) === 'e' && t.d.startsWith(pre)), run = running(pre), out = [], still = yr ? 'год ещё идёт' : 'месяц ещё идёт', P = (h, x) => `<p class="${x || 'sp'}">${h}</p>`, M = v => `<x-n>${mv(v)}</x-n>`, up = (v, f) => `<div class="g sg fit" data-up="${v}" data-f="${f}">${f === '%' ? v + '%' : mv(v)}</div>`;
  const diff = (a, b, w) => { const d = a - b, big = Math.abs(d) >= Math.max(1, Math.abs(b) * .02); return `${w} ${big ? `на ${M(Math.abs(d))} ${d > 0 ? 'больше' : 'меньше'}, чем` : 'почти столько же, сколько'} ${inOf(pv)}`; };
  out.push(o.s >= 0 && o.pc != null ? P('Отложили', 'sl1') + up(Math.round(o.pc), '%') + P(`${M(o.s)} из ${M(o.i)}`) + (run ? P(still) : '') : P('Потратили', 'sl1') + up(Math.round(o.e), 'm') + P(run ? still : 'доходов было меньше, чем расходов'));
  const mx = Math.max(o.i, o.e, 1), col = (v, n) => `<div><b>${mv(v)}</b><i style="height:${Math.max(2, v / mx * 100).toFixed(1)}%"></i><small>${n}</small></div>`;
  out.push(`<div class="s2">${col(o.i, 'доходы')}${col(o.e, 'расходы')}</div>` + (run || !q.i && !q.e ? P(run ? still : '&nbsp;') : P(diff(o.i, q.i, 'Доходов')) + P(diff(o.e, q.e, 'Расходов'))));
  if (yr) { const ms = MONTHS.map((_, k) => savedIn(pre + '-' + pad(k + 1))), hi = Math.max(1, ...ms.map(x => Math.abs(x.s))), b = ms.reduce((a, x, k) => x.s > ms[a].s ? k : a, 0); if (ms[b].s > 0) out.push(P('Лучший месяц', 'sl1') + `<div class="sm1">${MONTHS[b]}</div>` + P(`отложили ${M(ms[b].s)}`) + `<div class="s7">${ms.map((x, k) => `<span class="${k === b ? 'on' : ''}"><i class="${x.s < 0 ? 'ng' : ''}" style="height:${Math.max(2, Math.abs(x.s) / hi * 100).toFixed(1)}%"></i>${MONTHS[k][0]}</span>`).join('')}</div>`); }
  if (G.rows.length > 1) out.push(P('На что ушло больше всего', 'sl2') + `<div class="s3">${G.rows.slice(0, 5).map(([id, x]) => { const c = catMap.get(id); return `<div><span class="ci">${ic(catIcon(c))}</span><b class="cut">${esc(c?.name || 'Без категории')}</b><small>${mv(x.v)}${G.sum > 0 ? ' · ' + Math.round(x.v / G.sum * 100) + '%' : ''}</small></div>`; }).join('')}</div>`);
  const m1 = T.reduce((a, t) => !a || sval(t) > sval(a) ? t : a, null); if (m1) { const c = catMap.get(m1.cat), nm = srvT(m1) || opName(m1); out.push(P('Самая крупная трата', 'sl2') + `<span class="ci s4">${ic(catIcon(c))}</span>` + up(Math.round(sval(m1)), 'm') + P(`<b>${esc((nm || catName(m1.cat)).slice(0, 60))}</b>`) + P(dm(m1.d) + (nm ? ' · ' + esc(topOf(c)?.name || '') : ''))); }
  if (!yr) {
    const [y, m] = pre.split('-').map(Number), n = new Date(y, m, 0).getDate(), last = run ? +today().slice(8) : n, D = Array(n + 1).fill(0); for (const t of T) D[+t.d.slice(8)] += sval(t); const hi = Math.max(1, ...D), top = D.indexOf(hi), free = D.slice(1, last + 1).filter(v => v <= 0).length, lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    if (top > 0) out.push(P('Самый дорогой день', 'sl2') + `<div class="sm1">${top} ${MONTHS_OF[m - 1]}</div>` + P(M(hi)) + `<div class="s5">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<small>${d}</small>`).join('')}${'<span></span>'.repeat(lead)}${D.slice(1).map((v, i) => `<span class="${i + 1 === top ? 'on' : ''}"><i class="${v > 0 ? '' : 'no'}" style="--s:${v > 0 ? Math.max(.2, Math.sqrt(v / hi)).toFixed(2) : .16}"></i></span>`).join('')}</div>` + P(free ? `дней без трат: ${free}` : 'траты были каждый день'));
    const was = month; month = pre; const us = usual('e'); month = was; const w = G.rows.map(([id, x]) => [id, x.v, us.of(id), timesOf(x.v, us.of(id))]).filter(x => x[3]).sort((a, b) => (b[1] - b[2]) - (a[1] - a[2]))[0];
    if (w) out.push(P('Необычно много', 'sl2') + `<div class="g sg fit">${timesTag(w[3])}</div>` + P(`<b>${esc(catMap.get(w[0])?.name || 'Без категории')}</b>`) + P(`${M(w[1])}, а обычно ${M(w[2])} в месяц`));
  } else {
    const D = tripData(), l = trips().filter(x => x.from.startsWith(pre) && x.from <= today() && D.get(x.id)).reverse(); if (l.length) out.push(P(`${l.length} ${plural(l.length, 'поездка', 'поездки', 'поездок')}`, 'sl1') + `<div class="g sg fit">${mv(l.reduce((s, x) => s + D.get(x.id).v, 0))}</div><div class="s6">${l.slice(-6).map(x => `<div class="r"><span class="cut">${ic('plane')} ${esc(x.n)}</span><b>${mv(D.get(x.id).v)}</b></div>`).join('')}</div>`);
  }
  const Y = savedIn(pre.slice(0, 4)); out.push(P('Сейчас всего денег', 'sl2') + up(Math.round(totalAll()), 'm') + (yr || Y.s <= 0 ? '' : P(`с начала ${pre.slice(0, 4)} года отложили ${M(Y.s)}`)) + `<button class="btn" onclick="storyEnd()">Открыть обзор</button>`);
  return out;
}
function storyOpen(p) { reindex(); ST = { p, i: 0, c: storyCards(p) }; if (p === storyLast()) { L.rcp = p; saveL(); } $('#story').classList.add('on'); history.pushState({ story: 1, v: view, s: sub }, ''); storyDraw(1); }
function storyDraw(d) {
  const s = $('#story'), { i, c, p } = ST, still = calm(); s.innerHTML = `<div class="sy k${i % 6}" role="dialog" aria-label="${sumUpOf(p)}"><div class="syb">${c.map((_, k) => `<i class="${k < i ? 'was' : k === i ? 'nw' : ''}"><u></u></i>`).join('')}</div><div class="r"><b>${sumUpOf(p)}</b><button class="ib" onclick="history.back()" aria-label="Закрыть">${ic('x')}</button></div><div class="syc">${c[i]}</div></div>`;
  s.classList.toggle('still', still || i === c.length - 1); fitNames(); document.querySelector('meta[name=theme-color]').content = getComputedStyle(s.firstChild).getPropertyValue('--sbc').trim() || '#000000';
  if (still) return; const pop = (q, k, o) => s.querySelectorAll(q).forEach((e, j) => e.animate(k(e), { easing: EASE, fill: 'backwards', ...o, delay: o.delay + j * o.each }));
  pop('.syc>*', () => [{ opacity: 0, transform: `translate(${d * 18}px,16px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 0, each: 70 }); pop('.s2 i,.s7 i', e => [{ height: '0%' }, { height: e.style.height }], { duration: 700, delay: 120, each: 35 });
  pop('.s5 i', () => [{ transform: 'scale(0)' }, { transform: 'scale(var(--s))' }], { duration: 380, delay: 200, each: 14 }); pop('.s3 .ci,.s4', () => [{ transform: 'scale(.3)' }, { transform: 'scale(1.06)', offset: .7 }, { transform: 'none' }], { duration: 480, delay: 90, each: 80, easing: 'ease-out' });
  const u = s.querySelector('[data-up]'); if (!u || L.hide && u.dataset.f === 'm') return; const to = +u.dataset.up, end = u.textContent, t0 = performance.now(), step = t => { if (!u.isConnected) return; const k = Math.min(1, Math.max(0, t - t0) / 900), v = Math.round(to * (1 - (1 - k) ** 3)); u.textContent = k >= 1 ? end : u.dataset.f === '%' ? v + '%' : mv(v); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function storyGo(d) { if (!ST || ST.i + d >= ST.c.length) return; ST.i = Math.max(0, ST.i + d); storyDraw(d); }
function storyClose() { $('#story').classList.remove('on', 'pz'); $('#story').innerHTML = ''; ST = null; tint(); }
function storyEnd() { const p = ST.p; ST.then = () => { repYear = p.length === 4; if (!repYear) month = p; else if (month.slice(0, 4) !== p) month = p + '-12'; repType = 'e'; if (view === 'rep') { render(); $('#main').scrollTop = 0; } else go('rep'); }; history.back(); }
{ const s = $('#story'); let at = null;
  s.addEventListener('animationend', e => { if (e.animationName === 'syp') storyGo(1); });
  s.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; at = { x: e.clientX, t: e.timeStamp }; s.classList.add('pz'); });
  s.addEventListener('pointerup', e => { s.classList.remove('pz'); const a = at; at = null; if (!a || !ST) return; if (e.target === s) return history.back(); const dx = e.clientX - a.x, r = s.firstChild.getBoundingClientRect(); if (Math.abs(dx) > 45) storyGo(dx < 0 ? 1 : -1); else if (e.timeStamp - a.t < 350) storyGo(e.clientX < r.left + r.width * .33 ? -1 : 1); });
  s.addEventListener('pointercancel', () => { at = null; s.classList.remove('pz'); }); s.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { if (!ST) return; if (e.key === 'ArrowRight') storyGo(1); else if (e.key === 'ArrowLeft') storyGo(-1); else if (e.key === 'Escape') history.back(); });
}
// While an amount is typed: what the category already has this month, what is usual for it and where the new sum brings it.
function catNow(id) {
  const m = F.d.slice(0, 7), k = [id, m, F.id].join(); if (F.cx?.k === k) return F.cx; const was = month; month = m; const u = usual('e').of(id); month = was;
  const old = F.id && S.tx.find(t => t.id === F.id), own = old && flowOf(old) === 'e' && groupOf(old) === id && old.d.startsWith(m) ? sval(old) : 0; return F.cx = { k, u, v: Math.max(0, (monthStats('e', m).tot.get(id) || 0) - own) };
}
function catBarNow(top, amount) {
  if (F.t !== 'e' || !top || shareOf(catMap.get(F.cat))) return ''; const o = catNow(top.id), add = amount > 0 ? conv(amount, F.cur, MAINC()) : 0, mx = Math.max(o.v + add, o.u) * 1.04; if (mx < 1) return ''; const w = v => (v / mx * 100).toFixed(1);
  return `<div class="cx"><div class="r"><span class="cut">${esc(top.name)} ${inOf(F.d.slice(0, 7))}</span><b>${mv(o.v + add)}</b></div><div class="cxb"><i style="width:${w(o.v)}%"></i><u style="width:${w(add)}%"></u>${o.u >= 1 ? `<x-m style="left:${w(o.u)}%"></x-m>` : ''}</div><small>${o.u >= 1 ? 'обычно ' + mv(o.u) + ' в месяц' : '&nbsp;'}</small></div>`;
}

/* ---------- «Вернуть» ---------- */
// What a change touches is copied first; the copies come back as a newer version, so the other devices get them too.
const keep = (k, ids) => ids.map(id => [k, id, structuredClone((S[k] || []).find(x => x.id === id) || null)]);
function undo(K, msg) {
  const now = Date.now(), body = o => JSON.stringify({ ...o, u: 0 });
  for (const [k, id, was] of K) { const l = S[k] || [], i = l.findIndex(x => x.id === id); if (i < 0 || was && body(was) === body(l[i])) continue; const u = Math.max(now, (l[i].u || 0) + 1); l[i] = was ? { ...was, u } : { ...l[i], x: 1, u }; }
  save(); soft(); toast(msg);
}
const opLine = t => { const c = accMap.get(t.acc)?.cur, m = money(t.amt, c).replace(/\s/g, '\u00a0'); return t.t === 'x' ? 'Обмен ' + m : DEBT[t.t] ? t.who + ' ' + m : `${catMap.get(t.cat)?.name || 'Без категории'} ${t.t === 'i' ? '+' : '−'}${m}`; };
// Deleting needs no question: the button brings the record back.
function drop(k, o, line) { const K = keep(k, [o.id]); if (F) F.done = true; o.x = 1; o.u = Date.now(); save(); closeSheet(); render(); toast('Удалено', 'Вернуть', () => undo(K, 'Возвращено'), line); }

/* ---------- a short question from the bottom of the screen ---------- */
let askF = [];
function ask(h, text, btns) {
  askF = btns.map(b => b[1]); if (depth === 2) { depth = 1; popSkip++; history.back(); } const s = $('#sheet'), had = s.classList.contains('on'); s.classList.remove('calc'); s.classList.add('ask'); s.scrollTop = 0;
  $('#sheetBody').innerHTML = `<div class="h">${esc(h)}</div><p class="mut">${esc(text)}</p>${btns.map(([n], i) => `<button class="btn ${i ? 'sec' : ''}" onclick="askDo(${i})">${esc(n)}</button>`).join('')}`;
  sheetOpen(); if (had && !calm()) anim($('#sheetBody'), [{ transform: innerWidth < 900 ? 'translateY(100%)' : 'translateY(9%)', opacity: innerWidth < 900 ? 1 : 0 }, { transform: 'none', opacity: 1 }], 260);
}
function askDo(i) { const f = askF[i]; closeSheet(); f?.(); }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && e.target.classList.contains('ask')) closeSheet(); });

/* ---------- a category corrected once ---------- */
const payKey = s => (s || '').toLowerCase().replace(/^(перевод|от):\s*/, '').replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
// Only payments taken from a bank: there the payee is always written the same way. A note typed by hand is about one operation.
function sameOps(was, t) {
  if (!was?.src || was.t !== t.t || !was.cat || was.cat === t.cat || !/^[ei]$/.test(t.t)) return []; const k = payKey(was.note), sid = was.sid || was.rid; if (k.length < 3 && !sid) return [];
  return S.tx.filter(x => !x.x && x.id !== t.id && x.t === t.t && x.cat === was.cat && x.src && (k.length > 2 && payKey(x.note) === k || sid && (x.sid || x.rid) === sid));
}
// The next statements put this payee into the new category by themselves.
function learn(was, cat, K) {
  if (was.src === 'Upwork' || isUnk(cat)) return; const kw = was.note.toLowerCase().replace(/^(перевод|от):\s*/, '').trim(), r = (S.rules || []).find(r => r.kw === kw && r.lo == null); if (r) K.push(...keep('rules', [r.id])); const n = impRule(kw, cat); if (n && !r) K.push(['rules', n.id, null]);
  const sub = S.rec.find(q => q.id === (was.sid || was.rid) && !q.x && q.cat === was.cat); if (sub) { K.push(...keep('rec', [sub.id])); sub.cat = cat; sub.u = Date.now(); }
  if (IMPS.length) { IMPS.forEach(classify); saveImp(); }
}
function offerSame(was, t, K) {
  const l = sameOps(was, t); if (!l.length) { const s = (was?.note || '').toLowerCase(); if (was?.src && was.cat !== t.cat && was.t === t.t && live(S.rules || []).some(r => r.lo == null && r.cat === was.cat && s.includes(r.kw))) { learn(was, t.cat, K); save(); } return false; }
  const nm = srvOf(was.note) && isSoft(catMap.get(t.cat)) ? srvOf(was.note) : was.note.replace(/^(Перевод|От):\s*/, ''), n = l.length, line = opLine(t);
  ask(`${nm.length > 34 ? nm.slice(0, 32).trim() + '…' : nm} теперь «${catMap.get(t.cat).name}»`, `Есть ещё ${n} ${plural(n, 'такой платёж', 'таких платежа', 'таких платежей')}. Исправить ${n > 1 ? 'их' : 'его'} тоже и запомнить на будущее?`, [
    [n > 1 ? 'Исправить все ' + (n + 1) : 'Исправить оба', () => { const u = Date.now(); for (const x of l) { const o = S.tx.find(q => q.id === x.id); if (!o || o.x) continue; K.push(...keep('tx', [o.id])); o.cat = t.cat; o.u = u; } learn(was, t.cat, K); save(); soft(); toast('Исправлено: ' + (n + 1), 'Отменить', () => undo(K, 'Отменено'), 'и запомнил'); }],
    ['Только этот', () => toast('Сохранено', 'Отменить', () => undo(K, 'Отменено'), line)]]); return true;
}

/* ---------- search: a sum or words ---------- */
const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
const CURW = [[/^(сом.*|kgs|с)$/, 'KGS'], [/^(\$|usd|дол.*)$/, 'USD'], [/^(€|eur|евро)$/, 'EUR'], [/^(₺|try|tl|лир.*)$/, 'TRY'], [/^(฿|thb|бат.*)$/, 'THB'], [/^(₽|rub|р|руб.*)$/, 'RUB'], [/^(₸|kzt|тенге)$/, 'KZT']];
// "920", "12 500 сом", "$45,73": a whole number also finds the same sum with kopecks.
function finder(q) {
  const m = low(q).match(/^[-−+]?\s*([^\d\s.,-]*)\s*(\d[\d\s]*(?:[.,]\d+)*)\s*([^\d\s.,-]*)\.?$/), w = m && (m[1] || m[3]), cur = w ? (CURW.find(([re]) => re.test(w)) || [])[1] : '';
  if (m && (!w || cur)) {
    const v = pn(m[2]), dec = /[.,]\d{1,2}\s*$/.test(m[2]), eq = (a, c) => a != null && (!cur || c === cur) && (dec ? Math.abs(a - v) < .006 : Math.trunc(a) === v || Math.round(a) === v), num = new RegExp('(^|\\D)' + m[2].replace(/\D/g, '') + '(\\D|$)');
    return t => eq(t.amt, accMap.get(t.acc)?.cur) || t.t === 'x' && eq(t.toAmt, accMap.get(t.to)?.cur) || !!t.orig && eq(t.orig.a, t.orig.c) || !cur && !dec && num.test(t.note || '');
  }
  const ws = low(q).split(/\s+/), names = new Map(), nm = id => { if (!names.has(id)) names.set(id, low(catName(id))); return names.get(id); };
  return t => { const s = low(t.note) + ' ' + low(t.who) + ' ' + (t.cat ? nm(t.cat) + ' ' + low(srvT(t)) : ''); return ws.every(w => s.includes(w)); };
}
const findBy = () => search.trim() && !fil ? L.sp || 'a' : ''; // m: this month, y: this year, a: all time

/* ---------- an operation that was not finished ---------- */
// Kept on this device only. It is remembered when the sheet is closed and also when the phone closes the app.
const DKEYS = ['k', 'id', 't', 'acc', 'cur', 'expr', 'debit', 'manual', 'to', 'toAmt', 'manualTo', 'cat', 'trip', 'd', 'note', 'rep', 'was'];
const sig = f => JSON.stringify([f.t, f.acc, f.cur, f.expr, f.t === 'x' ? f.to : '', f.cat, f.d, f.note.trim(), f.trip, f.rep, f.manual && f.debit, f.manualTo && f.t === 'x' && f.toAmt]);
function draftKeep(f) {
  if (sig(f) !== f.was && (calc(f.expr) > 0 || !f.id && f.note.trim())) L.draft = { f: Object.fromEntries(DKEYS.map(k => [k, f[k]])), at: Date.now() }; else if (L.draft?.f.k === f.k) delete L.draft; else return;
  saveL();
}
const draft = () => { const d = L.draft; return d && Date.now() - d.at < 7 * 864e5 && accMap.has(d.f.acc) && !accMap.get(d.f.acc).x && (!d.f.id || S.tx.some(t => t.id === d.f.id && !t.x)) ? d.f : null; };
const draftSum = f => calc(f.expr) > 0 ? money(calc(f.expr), f.cur) : f.note.trim(), draftName = f => f.t === 'x' ? 'Обмен' : catMap.get(f.cat)?.name || (calc(f.expr) > 0 && f.note.trim()) || (f.t === 'i' ? 'Доход' : 'Расход');
function draftCard() { const f = draft(); return !f ? '' : `<div class="card dr"><div><small>Не дописали: ${esc(draftName(f))}</small><b class="cut">${esc(draftSum(f))}</b></div><button class="ib" onclick="delete L.draft;saveL();render()" aria-label="Убрать">${ic('x')}</button><button class="go" onclick="draftOpen()">Продолжить</button></div>`; }
function draftOpen() { const f = draft(); if (!f) return soft(); F = { ...f, pick: false, fresh: false, noteOn: !!f.note }; if (F.cat && (!catMap.has(F.cat) || catMap.get(F.cat).x)) F.cat = ''; if (F.to && !accMap.has(F.to)) F.to = F.acc; drawTx(); }
function draftClosed(f) {
  const had = L.draft?.f.k; draftKeep(f); if (L.draft?.f.k !== f.k) { if (had === f.k) soft(); return; }
  soft(); if (view === 'home' && $('#main').scrollTop < 60 && $('#main .dr')) { if (!calm()) anim($('#main .dr'), [{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260); } else toast('Не сохранено', 'Продолжить', draftOpen, draftName(f) + ' ' + draftSum(f));
}
{ const hold = () => { if (F && !F.done && $('#sheet').classList.contains('on')) draftKeep(F); }; addEventListener('pagehide', hold); document.addEventListener('visibilitychange', () => { if (document.hidden) hold(); }); }

/* ---------- how the app was opened: the menu of its icon, or a statement sent from the bank's app ---------- */
async function arrive() {
  const p = new URLSearchParams(location.search), got = []; if (location.search) history.replaceState(history.state, '', location.pathname);
  try { if (await window.caches?.has('tmoney-in')) { const c = await caches.open('tmoney-in'); for (const k of await c.keys()) got.push(new File([await (await c.match(k)).blob()], decodeURIComponent(new URL(k.url).search.slice(1)) || 'выписка')); await caches.delete('tmoney-in'); } } catch { }
  if (got.length) return stmtFiles(got); if (!live(S.accounts).length) return;
  if (p.has('in')) stmtSheet('Файл не пришёл', 'Банк прислал ссылку или текст, а не файл. Сохраните выписку на телефон и выберите её здесь.'); else if (p.has('new')) openTx(null, 'e'); else if (p.has('stmt')) { if (IMPS.length) go('imp'); else stmtSheet(); }
}
function stmtSheet(h, text) { ask(h || 'Загрузить выписку', text || 'Подходят PDF, XLS, XLSX и XML. Ещё быстрее прямо из банка: нажмите там «Поделиться» и выберите T-Money.', [['Выбрать файл', pickStmt], ['Закрыть']]); }
async function stmtFiles(l) { l = [...l]; if (!live(S.accounts).length) return toast('Сначала загрузите свои данные'); for (const f of l) await onStmtFile(f); if (/^Читаю/.test($('#toast').textContent)) toastHide(); }
// On the computer a statement can be dropped on the window.
{ const D = document.documentElement.classList, free = e => [...(e.dataTransfer?.types || [])].includes('Files') && !$('#lock').classList.contains('on') && !$('#sheet').classList.contains('on');
  addEventListener('dragover', e => { if (free(e)) { e.preventDefault(); D.add('dropf'); } }); addEventListener('dragleave', e => { if (!e.relatedTarget) D.remove('dropf'); }); addEventListener('drop', e => { D.remove('dropf'); if (!free(e)) return; e.preventDefault(); stmtFiles(e.dataTransfer.files); }); }
// Two windows of the app on one computer: what one of them saves, the other takes over, so neither writes over the other.
const BC = window.BroadcastChannel ? new BroadcastChannel('tmoney') : null;
if (BC) BC.onmessage = async () => { try { const d = await dbGet('state'); if (d && merge(d)) soft(); } catch { } };
addEventListener('storage', e => { if (e.key === 'budget.local' && e.newValue) try { const d = L.draft; Object.assign(L, JSON.parse(e.newValue)); if (d && !JSON.parse(e.newValue).draft) delete L.draft; } catch { } });

/* ---------- on the phone a sheet is pulled down to close it ---------- */
{ const s = $('#sheet'); let p = null; const el = () => s.classList.contains('ask') ? $('#sheetBody') : s, end = () => { s.classList.remove('pull'); el().style.transform = ''; };
  s.addEventListener('touchstart', e => { const t = e.touches[0]; p = e.touches.length === 1 && innerWidth < 900 && s.scrollTop <= 0 && !e.target.closest('.kp,input') ? { x: t.clientX, y: t.clientY, t: e.timeStamp, d: 0 } : null; }, { passive: true });
  s.addEventListener('touchmove', e => { if (!p) return; const t = e.touches[0], x = Math.abs(t.clientX - p.x), y = t.clientY - p.y; if (e.touches.length > 1 || s.scrollTop > 0) { p = null; return end(); } if (!p.on) { if (x > 10 && x > y || y < -6) p = null; if (!p || y < 12) return; p.on = true; s.classList.add('pull'); } p.d = Math.max(0, y - 12); el().style.transform = `translateY(${p.d}px)`; }, { passive: true });
  s.addEventListener('touchcancel', () => { if (p?.on) end(); p = null; }, { passive: true });
  s.addEventListener('touchend', e => { const q = p; p = null; if (!q?.on) return; const from = q.d, out = from > 140 || from > 50 && e.timeStamp - q.t < 280, n = el(); end(); if (!out) { if (!calm()) anim(n, [{ transform: `translateY(${from}px)` }, { transform: 'none' }], 220); return; }
    if (calm()) return history.back(); s.classList.add('pull'); n.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(100%)' }], { duration: 170, easing: 'ease-in' }).onfinish = () => { s.classList.remove('pull'); history.back(); }; }, { passive: true }); }

/* ---------- look: four styles, light and dark. Chosen on every device separately ---------- */
const STYLES = { les: ['Лес и лайм', 'тёмно-зелёный и лайм', 1], neon: ['Неон', 'чёрный и светящийся лайм'], stopka: ['Стопка', 'категории яркими картами', 1], karty: ['Карты', 'счета как банковские карты', 1] }; // 1: there is a light version too
const darkQ = matchMedia('(prefers-color-scheme: dark)');
const styleNow = () => STYLES[L.style] ? L.style : 'les', is = s => styleNow() === s;
const themeOf = s => !STYLES[s][2] || L.theme === 'dark' || L.theme !== 'light' && darkQ.matches ? 'dark' : 'light';
function applyLook() { const d = document.documentElement.dataset; d.style = styleNow(); d.theme = themeOf(d.style); }
function setLook(k, v) { L[k] = v; saveL(); applyLook(); render(); }
darkQ.addEventListener('change', () => { applyLook(); tint(); });
// The phone's status bar takes the colour of what is right under it.
function tint() { const h = innerWidth < 900 && !$('#sheet').classList.contains('on') && $('#main .hero'), css = getComputedStyle(h || document.body), c = css.backgroundColor; document.querySelector('meta[name=theme-color]').content = h && /, 0\)$|transparent/.test(c) ? getComputedStyle(document.body).backgroundColor : c; }
function vLook() {
  const st = styleNow(), th = L.theme === 'light' || L.theme === 'dark' ? L.theme : 'auto', n = '282 353 $';
  const art = { les: `<i class="q1"><b>${n}</b></i><i class="q2"></i><i class="q2 s"></i>`, neon: `<b>${n}</b><i class="q3"></i><i class="q3 m"></i><i class="q3 s"></i>`, stopka: `<b>${n}</b>${['#ff8ed0', '#ff7b45', '#ffd447', '#4fdcae'].map(c => `<i class="q4" style="background:${c}"></i>`).join('')}`, karty: `<b>${n}</b>${['#2f5bea', '#d62b3b', '#dfb457', '#0f7a57'].map(c => `<i class="q4" style="background:${c}"></i>`).join('')}` };
  return `<div class="nrw"><div class="r">${bk('more')}<b>Дизайн</b><span class="ib"></span></div>
  <div class="lks">${Object.entries(STYLES).map(([k, [nm, ds]]) => `<button class="lk ${st === k ? 'on' : ''}" aria-pressed="${st === k}" onclick="setLook('style','${k}')"><span class="lp" data-style="${k}" data-theme="${themeOf(k)}">${art[k]}</span><b>${nm}</b><small class="mut">${ds}</small></button>`).join('')}</div>
  <div class="day">Светлая или тёмная</div>
  <div class="seg wide">${[['auto', 'Как в телефоне'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, nm]) => `<button class="${th === k ? 'on' : ''}" aria-pressed="${th === k}" onclick="setLook('theme','${k}')">${WIN && k === 'auto' ? 'Как в Windows' : nm}</button>`).join('')}</div>
  <small class="mut" style="display:block;margin-top:12px">${STYLES[st][2] ? '' : 'Этот стиль бывает только тёмным. '}Выбор запоминается на этом устройстве: на телефоне и на компьютере стили могут быть разными.</small></div>`;
}
// Bright colours for «Стопка»: every category gets the one closest in hue to its own colour, and keeps it from month to month.
const PASS = ['#ff8ed0', '#ff7b45', '#ffd447', '#c4ef4b', '#4fdcae', '#5cc6ff', '#7c9bff', '#b795ff', '#ff6f6f', '#8fe3df', '#ffb27a', '#f3ead9', '#e59bff', '#a6e88f', '#ffc2d1', '#9fd3ff', '#e3c56a', '#cfc9f7', '#c3c8d4', '#ffdcb0', '#d9f2a0', '#ff9fb5'];
let PAS = new Map();
function assignPass() {
  const hue = h => { const [, a, b] = oklab(h); return [Math.atan2(b, a), Math.hypot(a, b)]; }, P = PASS.map(h => [h, hue(h)]), out = new Map();
  for (const ty of ['exp', 'inc']) { let free = P.slice(); for (const c of allTops(ty)) { if (!free.length) free = P.slice(); const [h, ch] = hue(COL.get(c.id) || '#74747c'), d = ([, [x, xc]]) => ch < .03 ? xc : Math.abs(Math.atan2(Math.sin(x - h), Math.cos(x - h))) + (xc < .06 ? 1 : 0), best = free.reduce((a, b) => d(b) < d(a) ? b : a); free = free.filter(x => x !== best); out.set(c.id, best[0]); } }
  return out;
}
const passColor = c => PAS.get(topOf(c)?.id) || '#d9d9e3';
const catVars = c => `--c:${catColor(c)};--p:${passColor(c)}`;
const catBox = c => `<div class="i cc" style="${catVars(c)}">${ic(catIcon(c))}</div>`;

/* ---------- pieces used by all styles ---------- */
// Opens and closes a category in place. (Inside onclick the word «open» means document.open, so the set is reached from here.)
function tog(id) { if (!open.delete(id)) open.add(id); render(); }
const MONTHS_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const monthName = m => MONTHS[+m.slice(5, 7) - 1], whenOf = pre => pre.length === 4 ? pre : monthName(pre) + ' ' + pre.slice(0, 4);
const totalAll = () => { const bal = balances(), M = MAINC(); return live(S.accounts).reduce((s, a) => s + conv(bal.get(a.id) || 0, a.cur, M), 0); };
// Width of the page content, for the charts that are drawn to size.
const pageW = () => innerWidth < 900 ? Math.min(innerWidth, 560) - 36 : is('stopka') || is('karty') ? Math.min(1320, innerWidth - 280) : Math.min(1368, innerWidth - 72);
function headIcons() { const s = syncState(); return `<span class="hi"><button class="ib cl ${s[2]}" onclick="tapCloud()" aria-label="${s[3]}" title="${s[3]}">${ic(s[0])}${s[2] === 'pos' ? '' : `<small>${s[1]}</small>`}</button><button class="ib phb" onclick="go('look')" aria-label="Дизайн">${ic('palette')}</button><button class="ib phb" onclick="go('more')" aria-label="Настройки">${ic('user-circle')}</button></span>`; }
const acts = () => `<div class="acts"><button class="a1" onclick="openTx(null,'e')">Расход</button><button onclick="openTx(null,'i')">Доход</button><button onclick="openTx(null,'x')">Обмен</button></div>`;
function monthLine() { const o = savedIn(month), m = 'в ' + MONTHS_IN[+month.slice(5) - 1]; return !o.i && !o.e ? m + ' записей ещё нет' : o.s >= 0 ? `${m} отложили ${mv(o.s)}` : `${m} потратили ${mv(o.e)}`; }
// Someone else's share: an expense category can carry share = the income category the money came through (stock sites pay everything to the owner, the authors take their part).
// Such a payout leaves the account but is not an expense: it is taken off that income.
const shareOf = c => { const p = c?.type === 'exp' && c.share && catMap.get(c.share); return p && !p.x ? p.id : ''; };
const flowOf = t => t.t === 'e' && shareOf(catMap.get(t.cat)) ? 'i' : t.t, sval = t => t.t === 'e' && flowOf(t) === 'i' ? -val(t) : val(t);
const groupOf = t => { const c = catMap.get(t.cat); return shareOf(c) || topOf(c)?.id || t.cat; }, SHARE = 'share', kidName = q => q === SHARE ? 'Доли авторов' : catMap.get(q)?.name || 'Без категории', kidIcon = q => q === SHARE ? 'users-group' : catIcon(catMap.get(q));
// What is usual for a category (and for all together): the average of the six months before the chosen one.
function usual(type) {
  const [y, m] = month.split('-').map(Number), from = iso(new Date(y, m - 7, 1)).slice(0, 7), tot = new Map(), seen = new Set(); let all = 0;
  for (const t of S.tx) { if (t.x || flowOf(t) !== type) continue; const p = t.d.slice(0, 7); if (p < from || p >= month) continue; seen.add(p); const id = groupOf(t), v = sval(t); tot.set(id, (tot.get(id) || 0) + v); all += v; }
  const n = seen.size, ok = n >= 3; return { of: id => ok ? (tot.get(id) || 0) / n : 0, all: ok ? all / n : 0 };
}
// How many times more than usual; 0 when there is nothing to say.
const timesOf = (v, u) => { const k = u > 0 ? v / u : 0; return k >= 1.45 && conv(v - u, MAINC(), 'USD') >= 30 ? k >= 10 ? Math.round(k) : Math.round(k * 10) / 10 : 0; };
const timesTxt = k => !k ? '' : k > 20 ? 'намного больше обычного' : `в ${String(k).replace('.', ',')} ${Number.isInteger(k) && (k % 10 < 2 || k % 10 > 4 || k > 10 && k < 20) ? 'раз' : 'раза'} больше обычного`;
const timesTag = k => !k ? '' : '×' + (k > 20 ? '20+' : String(k).replace('.', ','));
// Categories of a month or a year, the biggest first. A category with subcategories opens in place, the others show their operations.
function catLines(type, pre, n) {
  const { rows, sum } = repGroups(type, pre), us = type === 'e' && pre.length === 7 ? usual(type) : null, when = whenOf(pre), list = (label, ids) => LISTS.push([label + ' · ' + when, ids]) - 1, share = v => { const p = sum > 0 && v > 0 ? v / sum * 100 : 0; return v < 0 ? '' : (p < 1 ? '<1' : Math.round(p)) + '%'; };
  return rows.slice(0, n || rows.length).map(([id, o]) => {
    const c = catMap.get(id), name = c?.name || 'Без категории', op = open.has(id), many = o.kids.size > 0, u = us ? us.of(id) : 0, k = timesOf(o.v, u), mx = Math.max(us ? Math.max(o.v, u) : rows[0][1].v, 0) * 1.02 || 1, gone = -(o.kids.get(SHARE)?.v || 0), wd = v => Math.max(0, v).toFixed(1);
    return `<div class="rp" data-rp="${id || 'none'}"><button class="tx" ${many ? `aria-expanded="${op}"` : ''} onclick="${many ? `tog('${id}')` : `showList(${list(name, o.ids)})`}">${catBox(c)}<div class="n"><span class="nn">${esc(name)}</span>${many ? `<span class="chv">${ic(op ? 'chevron-up' : 'chevron-down')}</span>` : ''}${k ? `<b class="tb">${timesTag(k)}</b><small class="tw">${timesTxt(k)}</small>` : ''}${gone ? `<small>${nb(['пришло ' + mv(o.v + gone), 'авторам ' + mv(gone)])}</small>` : ''}<div class="bar ${k ? 'hot' : ''}" style="--w:${sum > 0 ? wd(o.v / sum * 100) : 0}%;--v:${wd(o.v / mx * 100)}%;--u:${(u / mx * 100).toFixed(1)}%;${catVars(c)}"><i data-w="b${id}"></i>${u ? '<u></u>' : ''}</div></div><div class="a"><x-n data-n="a${id}">${mv(o.v)}</x-n><small>${share(o.v)}</small></div></button>
    ${op && many ? [...o.kids].sort((a, b) => b[1].v - a[1].v).map(([q, x]) => `<button class="r kid" onclick="showList(${list(q === SHARE ? kidName(q) : catName(q), x.ids)})"><span class="cut">${ic(kidIcon(q))} ${esc(kidName(q))}</span><span>${mv(x.v)}</span></button>`).join('') + `<button class="r kid mut" onclick="showList(${list(name, o.ids)})"><span>Все операции: ${o.ids.length}</span><span>${ic('chevron-right')}</span></button>` : ''}</div>`;
  }).join('');
}
// Income and spending of every month of the year. A tap opens the month.
function yearBars() {
  const y = month.slice(0, 4), v = MONTHS.map((_, k) => savedIn(y + '-' + pad(k + 1))), max = Math.max(1, ...v.flatMap(o => [o.i, o.e])), h = x => x > 0 ? Math.max(1.5, x / max * 100).toFixed(1) : 0;
  return `<div class="yb"><div class="r yh"><b>${y} год</b><span class="lg"><i class="in"></i>доходы<i class="ex"></i>расходы</span></div><small class="mut yh2">${yearLine(y)}</small><div class="ybs">${v.map((o, k) => { const m = y + '-' + pad(k + 1), t = `${MONTHS[k]}: доходы ${mv(o.i)}, расходы ${mv(o.e)}`; return `<button class="${!repYear && m === month ? 'on' : ''}" data-mo="${m}" aria-label="${t}" onclick="pickMonth('${m}')"><span><i class="in" data-w="hi${k}" style="height:${h(o.i)}%"></i><i class="ex" data-w="he${k}" style="height:${h(o.e)}%"></i></span><small>${MONTHS[k].slice(0, 3)}</small></button>`; }).join('')}</div></div>`;
}
// The block on top of «Обзор»: how much of the income is left.
function saveHero(pre, seg) {
  const o = savedIn(pre), neon = is('neon'), run = running(pre), none = !o.i && !o.e, bad = o.s < 0, sv = o.pc == null ? 0 : Math.round(o.pc), money$ = none || bad || neon;
  const [lab, big] = none ? ['Записей нет', mv(0)] : bad ? run ? ['Потратили', mv(o.e)] : ['Перерасход', mv(-o.s)] : neon ? [`Отложили ${sv}% от дохода`, sgn(o.s)] : ['Отложили', sv + '%'];
  const part = (p, t) => p < 12 ? '' : p < (innerWidth >= 900 && innerWidth < 1100 ? 46 : 36) ? p + '%' : t + ' ' + p + '%', word = none ? 'пока пусто' : o.i > 0 ? run ? 'доходов пока меньше' : 'доходов меньше, чем расходов' : o.i < 0 ? 'доход с минусом' : run ? 'доходов пока нет' : 'доходов не было';
  return `<div class="hero lime sh"><div class="r">${seg || ''}${monthNav()}</div><div class="sl"><div class="g ${neon ? '' : 'fit'} sv ${money$ ? 'm' : ''}"><span>${lab}</span> <b data-n="big" class="${neon ? 'fit' : ''}">${big}</b></div>
  <div class="r io"><button onclick="repType='i';go('rep')">Доходы <b data-n="si">${mv(o.i)}</b></button><button onclick="repType='e';go('rep')">Расходы <b data-n="se">${mv(o.e)}</b></button></div>${minusWhy(o)}
  <div class="spl">${none || bad ? `<i style="width:100%">${word}</i>` : `<i data-w="spl" style="width:${100 - sv}%">${part(100 - sv, 'потратили')}</i><u>${part(sv, 'отложили')}</u>`}</div>
  ${neon && !none && !bad ? '' : `<div class="r hf"><span>${bad && run ? 'месяц ещё не закончился' : 'доходы минус расходы'}</span><b data-n="sd">${sgn(o.s)}</b></div>`}</div></div>`;
}
const niceStep = v => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 2.5, 5, 10].find(k => k * p >= v) * p; };
const axis = v => L.hide ? '' : v >= 1e6 ? num(v / 1e6) + ' млн' : v >= 1000 ? num(v / 1000) + ' тыс' : num(v);
// How the month's spending grew day by day, against a usual month.
function climb(type, W, H) {
  const [y, m] = month.split('-').map(Number), n = new Date(y, m, 0).getDate(), day = Array(n + 1).fill(0), us = usual(type).all; let last = running(month) ? +today().slice(8) : month > today().slice(0, 7) ? 1 : n;
  for (const t of S.tx) if (!t.x && flowOf(t) === type && t.d.startsWith(month)) { const k = +t.d.slice(8); day[k] += sval(t); if (k > last) last = k; }
  const run = []; let s = 0; for (let i = 1; i <= last; i++) run.push(s += day[i]);
  const top = Math.max(s, us, 1), st = niceStep(top / 3), l = 52, x = i => l + i * (W - l - 12) / (n - 1), Y = v => H - 26 - Math.max(0, v) / (top * 1.08) * (H - 40), ticks = []; for (let v = 0; v <= top * 1.08; v += st) ticks.push(v);
  let p = `M${x(0).toFixed(1)},${Y(run[0]).toFixed(1)}`; run.forEach((v, i) => { if (i) p += `H${x(i).toFixed(1)}V${Y(v).toFixed(1)}`; }); const e = run.length - 1, over = s > us;
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Как росли ${type === 'i' ? 'доходы' : 'расходы'} за месяц"><defs><linearGradient id="clg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--bar)" stop-opacity=".28"/><stop offset="1" stop-color="var(--bar)" stop-opacity="0"/></linearGradient></defs>${ticks.map(v => `<line x1="${l}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${axis(v)}</text>`).join('')}<path d="${p}V${H - 26}H${x(0)}Z" fill="url(#clg)"/>${us ? `<line x1="${l}" x2="${W}" y1="${Y(us)}" y2="${Y(us)}" class="us"/><text x="${over ? W - 4 : l + 6}" y="${Y(us) + (over ? 17 : -8)}" text-anchor="${over ? 'end' : 'start'}" class="ut">обычный месяц ${mv(us)}</text>` : ''}<path d="${p}" class="ln"/><circle cx="${x(e)}" cy="${Y(run[e])}" r="6" class="dt"/>${[1, 10, 20, n].map((d, i) => `<text x="${x(d - 1)}" y="${H - 7}" text-anchor="${i === 3 ? 'end' : i ? 'middle' : 'start'}">${d}${i ? '' : ' ' + MONTHS_OF[m - 1]}</text>`).join('')}</svg>`;
}
// Savings added up from January to now.
function savedArea(W, H) {
  const y = month.slice(0, 4), now = today().slice(0, 7), d = []; let s = 0; for (let k = 1; k <= 12 && y + '-' + pad(k) <= now; k++) d.push(s += savedIn(y + '-' + pad(k)).s); if (d.length < 2) return ['', 0];
  const lo = Math.min(0, ...d), hi = Math.max(1, ...d), st = niceStep((hi - lo) / 3), l = 58, x = i => l + i * (W - l - 16) / 11, Y = v => H - 26 - (v - lo) / ((hi - lo) * 1.08) * (H - 40), q = d.map((v, i) => [x(i), Y(v)]), ticks = []; for (let v = Math.ceil(lo / st) * st; v <= hi * 1.08; v += st) ticks.push(v);
  let c = `M${q[0]}`; for (let i = 1; i < q.length; i++) { const m = (q[i - 1][0] + q[i][0]) / 2; c += `C${m},${q[i - 1][1]} ${m},${q[i][1]} ${q[i]}`; }
  return [`<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Отложено с начала года"><defs><linearGradient id="arg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pos)" stop-opacity=".4"/><stop offset="1" stop-color="var(--pos)" stop-opacity="0"/></linearGradient></defs>${ticks.map(v => `<line x1="${l}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${v < 0 ? '−' + axis(-v) : axis(v)}</text>`).join('')}<path d="${c}L${x(d.length - 1)},${Y(lo)}L${x(0)},${Y(lo)}Z" fill="url(#arg)"/><path d="${c}" class="ln ps"/><circle cx="${q.at(-1)[0]}" cy="${q.at(-1)[1]}" r="6" class="dt ps"/>${MONTHS.map((m, i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${m.slice(0, 3)}</text>`).join('')}</svg>`, s];
}
// One bar cut into the colours of the categories; what is left of the income is striped.
function segBar(rows, sum, of, cls) {
  const big = rows.filter(([, o]) => o.v / of >= .012).slice(0, 9), rest = sum - big.reduce((s, [, o]) => s + o.v, 0), free = of > sum ? (of - sum) / of * 100 : 0, w = v => (v / of * 100).toFixed(2);
  return `<div class="sgb ${cls || ''}">${big.map(([id, o]) => `<i data-w="g${id}" style="width:${w(o.v)}%;background:${catColor(catMap.get(id))}"></i>`).join('')}${rest / of > .004 ? `<i style="width:${w(rest)}%;background:#74747c"></i>` : ''}${free ? `<u>${free < 12 ? '' : free < 34 ? Math.round(free) + '%' : 'отложили ' + Math.round(free) + '%'}</u>` : ''}</div>`;
}
function flowCard(pre, seg) {
  const o = savedIn(pre), { rows, sum } = repGroups('e', pre), mx = Math.max(o.i, o.e, 1);
  return `<div class="card flt"><div class="r">${seg || ''}${monthNav()}</div><div class="sl"><button class="r" onclick="repType='i';go('rep')"><span>Доходы</span><b data-n="si" class="${o.i > 0 ? 'pos' : 'mut'}">${mv(o.i)}</b></button><div class="inb"><i data-w="inb" style="width:${Math.max(0, o.i) / mx * 100}%"></i></div>${minusWhy(o)}<button class="r" onclick="repType='e';go('rep')"><span>Расходы</span><b data-n="se">${mv(o.e)}</b></button>${segBar(rows, sum, mx)}<div class="r hf"><span class="mut">${o.s < 0 && running(pre) ? 'месяц ещё не закончился' : 'доходы минус расходы'}</span><b data-n="sd" class="${o.s < 0 ? 'neg' : 'pos'}">${sgn(o.s)}</b></div></div></div>`;
}

/* ---------- «Счета» ---------- */
function vAccs() {
  const bal = balances(), accs = shownAccs(), hid = live(S.accounts).filter(a => !accs.includes(a)).sort(byOrder), M = MAINC(), R = realInfo(), D = { bal, accs, M, total: totalAll() };
  const check = setRow('receipt', 'Сверка', R ? R.text : 'сколько денег на самом деле и сколько по учёту', "go('real')", R && !R.ok ? `<b class="${R.diff > 0 ? 'neg' : 'pos'}">${R.diff > 0 ? '−' : '+'}${mv(Math.abs(R.diff))}</b>` : ''), off = R && !R.ok;
  D.diff = off ? `<div class="card adm0">${check}</div>` : '';
  D.admin = `<div class="card adm">${off ? '' : check}${setRow('plus', 'Новый счёт', 'банк, наличные, вклад или крипта', 'editAcc()')}${hid.length ? hidHead(hid.length) + (hidOpen ? hid.map(a => hidRow(box('wallet'), a.name, `unhide('accounts','${a.id}')`)).join('') : '') : ''}</div>`;
  return is('karty') ? accsCards(D) : accsHero(D);
}
const depTo = a => a.dep.to.split('-').reverse().join('.');
const depLine = (a, f) => f ? `<div class="dep"><div><small>за ${monthName(f.next.d).toLowerCase()}</small>+${money(Math.round(f.next.v), a.cur)}</div><div><small>в конце будет</small>${money(Math.round(f.end), a.cur)}</div></div>` : '';
const coin = c => CRYPTO[c] ? ic('currency-bitcoin') : c === 'KGS' ? 'с' : sym(c).length < 3 ? sym(c) : c[0];
const accNote = (a, b, M) => a.dep ? `${num(a.dep.pct)} % в год до ${depTo(a)}` : a.cur !== M ? '≈ ' + mv(conv(b, a.cur, M)) : CRYPTO[a.cur] ? 'крипта' : 'главная валюта';
const ACC_P = { USD: '#4fdcae', KGS: '#ff6f6f', EUR: '#5cc6ff', RUB: '#b795ff' };
function accsHero({ bal, accs, M, total, diff, admin }) {
  const card = a => { const b = bal.get(a.id); return `<button class="card" style="--p:${a.dep ? '#ffd447' : ACC_P[a.cur] || '#f3ead9'}" onclick="editAcc('${a.id}')"><div class="ah"><span class="coin">${coin(a.cur)}</span><b class="cut">${esc(a.name)}</b></div><div class="av"><div class="g fit">${money(b, a.cur)}</div><small>${accNote(a, b, M)}</small></div>${a.dep ? depLine(a, depForecast(a)) : ''}</button>`; };
  const e = repGroups('e', month), inc = monthStats('i', month).sum;
  return `<div class="acg"><div><div class="hero"><div class="r"><span class="hl">Все деньги${eye()}</span>${headIcons()}</div><div class="g fit xl">${mv(total)}</div><div class="hs">${monthLine()}</div>${acts()}</div>
  <div class="ac">${accs.map(card).join('')}</div>${diff}</div>
  <div><div class="deskb">${saveHero(month)}</div><button class="r lh phb" onclick="repType='e';repYear=false;go('rep')"><b>Расходы, ${monthName(month).toLowerCase()}</b><b>${mv(e.sum)}</b></button><button class="r lh2 phb" onclick="repType='i';repYear=false;go('rep')"><span>Доходы</span><b class="${inc > 0 ? 'pos' : ''}">${mv(inc)}</b></button>
  <div class="lines col2 cut6 sl">${catLines('e', month, 12) || '<p class="mut">За этот месяц расходов ещё нет.</p>'}</div>${e.rows.length > 6 ? `<button class="btn sec phb" onclick="repType='e';repYear=false;go('rep')">Все категории: ${e.rows.length}</button>` : ''}</div>${admin}</div>`;
}
// Bank cards: every currency has its own picture, like on real notes and flags.
const ell = (n, c, x, y, rx, ry) => Array.from({ length: n }, (_, k) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${k * 180 / n} ${x} ${y})" fill="none" stroke="${c}" stroke-width=".7"/>`).join('');
const CARD_ART = { sun: () => `<g transform="translate(300,110)" fill="#ffd100" opacity=".26">${Array.from({ length: 40 }, (_, k) => `<path d="M0,-58L4,-92L-4,-92Z" transform="rotate(${k * 9})"/>`).join('')}<circle r="50"/></g>`, stars: () => `<g transform="translate(300,110)" fill="#ffd84a" opacity=".36">${Array.from({ length: 12 }, (_, k) => { const a = k * Math.PI / 6; return `<path d="M0,-10 2.4,-3.1 9.5,-3.1 3.8,1.2 5.9,8.1 0,3.9 -5.9,8.1 -3.8,1.2 -9.5,-3.1 -2.4,-3.1Z" transform="translate(${(Math.sin(a) * 72).toFixed(1)},${(-Math.cos(a) * 72).toFixed(1)})"/>`; }).join('')}</g>` };
const CARD_LOOK = a => a.dep ? ['linear-gradient(120deg,#f7dd93,#c08b2c 48%,#f2d383 78%,#b57f22)', '#2b1c00', ell(22, 'rgba(70,40,0,.16)', 300, 100, 140, 60)] : { USD: ['linear-gradient(125deg,#0f7a57,#07281f 62%,#0e5a43)', '#fff', ell(26, 'rgba(180,255,220,.2)', 285, 108, 150, 52)], KGS: ['linear-gradient(125deg,#ef3340,#8d0f22)', '#fff', CARD_ART.sun()], EUR: ['linear-gradient(125deg,#2f5bea,#0c1f6b)', '#fff', CARD_ART.stars()], RUB: ['linear-gradient(125deg,#6d5bd0,#2a1f63)', '#fff', ell(18, 'rgba(255,255,255,.16)', 300, 110, 120, 70)] }[a.cur] || ['linear-gradient(125deg,#4b5262,#1c1f27)', '#fff', ell(20, 'rgba(255,255,255,.13)', 295, 108, 145, 46)];
const CHIP = '<svg class="chip" viewBox="0 0 40 30"><rect width="40" height="30" rx="7" fill="#e9c778"/><path d="M0 10h13v10H0M40 10H27v10h13M13 0v30M27 0v30" stroke="#94702c" stroke-width="1.2" fill="none"/></svg>';
function accsCards({ bal, accs, M, total, diff, admin }) {
  const o = savedIn(month), mn = monthName(month).toLowerCase(), { rows, sum } = repGroups('e', month), when = whenOf(month), [ar, sv] = innerWidth < 900 ? ['', 0] : savedArea(Math.max(420, innerWidth < 1181 ? innerWidth - 264 : pageW() - 474), 230);
  const card = (a, i) => { const b = bal.get(a.id), [bg, fg, art] = CARD_LOOK(a); return `<button class="bk ${i ? '' : 'f'}" style="background:${bg};color:${fg};z-index:${40 - i}" onclick="editAcc('${a.id}')"><svg class="art" viewBox="0 0 376 216" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${art}</svg><span class="r"><b class="cut">${esc(a.name)}</b><b class="ba">${money(b, a.cur)}</b></span>${CHIP}<span class="bb"><span class="g fit">${money(b, a.cur)}</span><small>${accNote(a, b, M)}</small></span></button>`; };
  const act = (i, n, f, w) => `<button class="${w ? 'w' : ''}" onclick="${f}"><i>${ic(i)}</i>${n}</button>`;
  return `<div class="ck"><div class="r tp"><div><span class="mut">Все деньги${eye()}</span><div class="g fit xl">${mv(total)}</div></div><div class="tr">${headIcons()}${o.i || o.e ? `<span class="gp ${o.s < 0 ? 'n' : ''}">${mn} ${sgn(o.s)}</span>` : ''}</div></div>
  <div class="bks">${accs.map(card).join('')}</div>
  <div class="ra">${act('minus', 'Расход', "openTx(null,'e')", 1)}${act('plus', 'Доход', "openTx(null,'i')")}${act('arrows-exchange', 'Обмен', "openTx(null,'x')")}${act('heart-handshake', 'Долг', "editDebt(null,'l')")}</div>${diff}
  <div class="card phb sl" style="padding:14px 16px"><button class="r" style="width:100%;margin-bottom:10px" onclick="repType='e';repYear=false;go('rep')"><b>Расходы в ${MONTHS_IN[+month.slice(5) - 1]}</b><b>${mv(sum)}</b></button>${rows.length ? segBar(rows, sum, sum || 1, 'th') : ''}<div class="lgd">${rows.slice(0, 8).map(([id, x]) => { const c = catMap.get(id), nm = c?.name || 'Без категории'; return `<button onclick="showList(${LISTS.push([nm + ' · ' + when, x.ids]) - 1})"><i style="background:${catColor(c)}"></i><span class="cut">${esc(nm)}</span> ${mv(x.v)}</button>`; }).join('') || '<small class="mut">Пока пусто.</small>'}</div></div>
  <div class="ckd"><div class="deskb">${ar ? `<div class="card" style="padding:16px 20px"><div class="r"><b>Отложено с начала года</b><b class="g ${sv < 0 ? 'neg' : 'pos'}" style="font-size:22px">${sgn(sv)}</b></div>${ar}</div>` : ''}<div class="card" style="padding:12px 20px"><div class="r"><b>Последние операции</b><button class="mut" onclick="go('ops')">все ${ic('chevron-right')}</button></div>${sortedTx().slice(0, 6).map(txRow).join('')}</div></div>
  <div class="deskb">${flowCard(month)}<div class="card sl" style="padding:4px 18px">${catLines('e', month, 8) || '<p class="mut">За этот месяц расходов ещё нет.</p>'}</div></div></div>${admin}</div>`;
}

/* ---------- «Категории» ---------- */
let showAll = false;
function monthStats(type, pre) {
  const tot = new Map(); let sum = 0;
  for (const t of S.tx) { if (t.x || flowOf(t) !== type || !t.d.startsWith(pre)) continue; const p = groupOf(t), v = sval(t); tot.set(p, (tot.get(p) || 0) + v); sum += v; }
  return { tot, sum };
}
const homeType = () => repType === 'i' ? 'i' : 'e';
const flip = "repType=repType==='i'?'e':'i';";
// A circle of a category: tap it to enter an amount, hold it to see its operations.
const catCell = (c, v) => `<button data-lp="${c.id}" onclick="openTx(null,null,'${c.id}')"><div class="nm">${esc(c.name)}</div><div class="ci cc ${v ? 'fl' : ''}" style="${catVars(c)}">${ic(catIcon(c))}</div><small data-n="a${c.id}" class="${v ? '' : 'mut'}">${v ? mv(v) : '0'}</small></button>`;
const moreCell = n => `<button onclick="showAll=!showAll;render()"><div class="nm">${showAll ? 'Свернуть' : 'Ещё ' + n}</div><div class="ci">${ic(showAll ? 'chevron-up' : 'chevron-down')}</div><small>&nbsp;</small></button>`;
function homeTail() {
  const soon = iso(new Date(Date.now() + 3 * 864e5)), due = live(S.rec).filter(r => r.active && r.next <= soon).sort((a, b) => a.next < b.next ? -1 : 1), qn = IMPS.reduce((s, p) => s + impCount(p), 0), ds = debtSummary();
  return { stmt: `<button class="pill st ${qn ? 'q' : ''}" onclick="${IMPS.length ? "go('imp')" : 'pickStmt()'}">${ic('building-bank')} ${!IMPS.length ? 'Загрузить выписку' : qn ? `Выписка: ${qn} ${plural(qn, 'вопрос', 'вопроса', 'вопросов')}` : 'Выписка: проверить и добавить'}</button>`,
    due: storyDue() + [[due.filter(r => r.man), due.some(r => r.man && r.next <= today()) ? 'Пора оплатить' : 'Скоро оплатить'], [due.filter(r => !r.man), 'Скоро спишется']].filter(([l]) => l.length).map(([l, h]) => `<div class="card due"><div class="r"><b>${ic('bell')} ${h}</b><button class="mut" onclick="go('subs')">все ${ic('chevron-right')}</button></div>${l.map(r => recRow(r, r.man)).join('')}</div>`).join(''),
    debts: ds ? `<button class="card ln" onclick="go('debts')"><b>${ic('heart-handshake')} Долги</b><small class="mut" style="display:block">${esc(ds)}</small></button>` : '' };
}
const FAB = `<button class="fab plus" onclick="openTx()" aria-label="Добавить">${ic('plus')}</button>`;
function vHome() { return is('neon') ? homeNeon() : is('stopka') ? homeStack() : homeGrid(); }
// The sites the stocks are sold on: logo and sum of the month, a tap writes a payment. The line above says what came and what the authors got.
function siteCells() {
  const G = new Map(repGroups('i', month).rows); return topCats('inc').map(p => { const kids = kidCats(p.id).filter(k => isLogo(catIcon(k))), o = G.get(p.id), v = k => o?.kids.get(k.id)?.v || 0, gone = -(o?.kids.get(SHARE)?.v || 0); if (!kids.length) return '';
    return `<div class="sth"><b>${esc(p.name)} по сайтам</b><small class="mut">${nb(gone ? ['пришло ' + mv(o.v + gone), 'авторам ' + mv(gone)] : ['пришло ' + mv(o?.v || 0)])}</small></div><div class="cg">${kids.map(k => catCell(k, v(k))).join('')}</div>`; }).join('');
}
// Every category as a circle around the month's donut.
function homeGrid() {
  const type = homeType(), { tot, sum } = monthStats(type, month), other = monthStats(type === 'e' ? 'i' : 'e', month).sum;
  const since = iso(new Date(Date.now() - 200 * 864e5)), used = new Set();
  for (const t of S.tx) if (!t.x && t.d >= since && t.cat) used.add(topOf(catMap.get(t.cat))?.id);
  // 11 categories and «Ещё» fill the grid around the circle. What has spending this month is never hidden; then come the ones in use.
  const ty = type === 'e' ? 'exp' : 'inc', tops = [...topCats(ty), ...allTops(ty).filter(c => c.h && tot.has(c.id))], N = 11, rank = c => tot.has(c.id) ? 0 : used.has(c.id) ? 1 : 2;
  const pick = new Set(tops.slice().sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(N, tops.filter(c => tot.has(c.id)).length)).map(c => c.id));
  const shown = showAll || tops.length <= Math.max(N, pick.size) + 1 ? tops : tops.filter(c => pick.has(c.id)), more = tops.length - shown.length, big = mv(sum), T = homeTail();
  const cells = shown.map(c => catCell(c, tot.get(c.id) || 0)).join('') + (more > 0 || showAll && tops.length > Math.max(N, pick.size) + 1 ? moreCell(more) : '');
  const donut = `<button class="dn ${shown.length < 8 ? 'top' : ''}" onclick="${flip}turn(0)" aria-label="Показать ${type === 'e' ? 'доходы' : 'расходы'}">${ring([...tot].filter(([, v]) => v > 0), [...tot.values()].reduce((s, v) => s + Math.max(0, v), 0), 3.6)}<div><div><small class="mut">${type === 'e' ? 'Расходы' : 'Доходы'}</small><div class="g" data-n="sum" style="font-size:${big.length > 10 ? 15 : 20}px">${big}</div><small data-n="oth" class="${type === 'e' && other >= 0 ? 'pos' : 'mut'}">${sgn(type === 'e' ? other : -other)}</small></div></div></button>`;
  return `<div class="home"><div><div class="hero sm"><div class="r hd"><button class="tt" onclick="go('accs')"><span class="hl">Все счета</span><span class="g fit">${mv(totalAll())}</span></button>${headIcons()}</div>${monthNav()}</div>${draftCard()}
  <div class="sl"><div class="cg ${shown.length < 4 ? 'few' : ''}" ${shown.length < 4 ? `style="--n:${shown.length || 1}"` : ''}>${donut}${cells}</div>${type === 'i' ? siteCells() : ''}</div>
  ${L.lastAcc ? '' : `<small class="mut" style="display:block;text-align:center;margin-top:14px">Нажмите на категорию, чтобы записать ${type === 'e' ? 'расход' : 'доход'}, подержите палец, чтобы увидеть её операции. Круг в центре переключает расходы и доходы.</small>`}
  ${T.stmt}</div>
  <div>${T.due}${T.debts}<div class="card deskb" style="padding:12px 18px"><div class="r"><b>Последние операции</b><button class="mut" onclick="go('ops')">все ${ic('chevron-right')}</button></div>${sortedTx().slice(0, 9).map(txRow).join('')}</div></div></div>${FAB}`;
}
// Header of «Категории» in «Неон» and «Стопка»: the sum of the month, income and savings beside it.
function sumHead(type, sum) {
  const o = savedIn(month), pc = o.s >= 0 && o.pc != null ? ' ' + pct(o.pc) : '', e = type === 'e';
  return `<div class="r mh shd0">${monthNav()}<button class="mut deskb" onclick="go('accs')">всего <b>${mv(totalAll())}</b></button><span class="phb">${headIcons()}</span></div>
  <div class="shd sl"><button class="sb1" onclick="${flip}turn(0)"><span class="mut">${e ? 'Расходы' : 'Доходы'}</span><span class="g fit xl" data-n="sum">${mv(sum)}</span></button><div class="sts"><button onclick="${flip}turn(0)"><span>${e ? 'Доходы' : 'Расходы'}</span><b data-n="oth">${mv(e ? o.i : o.e)}</b></button><button onclick="repType='s';repYear=false;go('rep')"><span>${o.s < 0 ? 'Разница' : 'Отложили' + pc}</span><b data-n="sd" class="${o.s < 0 ? 'neg' : 'pos'}">${sgn(o.s)}</b></button></div></div>`;
}
// Categories without operations this month, to write into them with one tap.
function otherCats(type, tot) {
  const l = topCats(type === 'e' ? 'exp' : 'inc').filter(c => !tot.has(c.id)), n = 8; if (!l.length) return '';
  const cut = l.length > n && !showAll ? l.slice(0, n - 1) : l; return `<div class="day">Записать в другую категорию</div><div class="cg oth">${cut.map(c => catCell(c, 0)).join('')}${l.length > n ? moreCell(l.length - cut.length) : ''}</div>`;
}
// What is inside a category: its biggest operations, everything, and a button to add one more.
function inside(id, o, name, n) {
  const T = o ? o.ids.map(i => S.tx.find(t => t.id === i)).sort((a, b) => sval(b) - sval(a)) : [], rest = T.slice(n), li = LISTS.push([name + ' · ' + whenOf(month), o ? o.ids : []]) - 1;
  return `${T.slice(0, n).map(t => { const c = catMap.get(t.cat), sub1 = c && c.id !== id ? c.name : ''; return `<button class="r it" onclick="openTx('${t.id}')"><span class="cut"><b>${isLogo(catIcon(c)) ? ic(catIcon(c)) + ' ' : ''}${esc(opName(t) || sub1 || name)}</b><small>${[dl(t.d), t.note && sub1].filter(Boolean).map(esc).join(' · ')}</small></span><b>${mv(sval(t))}</b></button>`; }).join('')}${rest.length ? `<button class="r it" onclick="showList(${li})"><b>Ещё ${rest.length} ${plural(rest.length, 'операция', 'операции', 'операций')}</b><b>${mv(rest.reduce((s, t) => s + sval(t), 0))}</b></button>` : ''}`;
}
function homeNeon() {
  const type = homeType(), G = repGroups(type, month), W = pageW(), desk = innerWidth >= 900, T = homeTail(), mx = Math.max(0, G.rows[0]?.[1].v || 0) || 1;
  const pills = G.rows.map(([id, o], k) => { const c = catMap.get(id), nm = c?.name || 'Без категории', op = open.has(id); return `<div class="np ${k ? '' : 'f'} ${op ? 'op' : ''}"><button class="r" ${c ? `data-lp="${id}"` : ''} aria-expanded="${op}" onclick="tog('${id}')"><i data-w="p${id}" style="width:${Math.max(desk ? 11 : 12, o.v / mx * 100).toFixed(1)}%;--a:${Math.max(.12, .36 - k * .022).toFixed(3)}"></i><span class="cut">${ic(catIcon(c))} ${esc(nm)}</span><b data-n="a${id}">${mv(o.v)}</b></button>${op ? `<div class="ins">${inside(id, o, nm, 6)}<button class="btn" onclick="openTx(null,null,'${id}')">${ic('plus')} Записать в «${esc(nm)}»</button></div>` : ''}</div>`; }).join('');
  return `<div class="hn">${sumHead(type, G.sum)}${draftCard()}<div class="hng"><div><div class="sl">${climb(type, desk ? Math.max(420, W - 476) : W, desk ? 330 : 176)}</div><div class="deskb">${yearBars()}</div></div><div class="sl">${pills || '<p class="mut">За этот месяц записей ещё нет.</p>'}<button class="btn deskb" onclick="openTx(null,'${type}')">${ic('plus')} Записать ${type === 'e' ? 'расход' : 'доход'}</button></div></div>${otherCats(type, new Map(G.rows))}${T.stmt}${T.due}${T.debts}</div>${FAB}`;
}
// A category as a bright pass in a stack; the open one shows its year and its operations.
function homeStack() {
  const type = homeType(), G = repGroups(type, month), us = usual(type), y = month.slice(0, 4), grid = new Map(), T = homeTail(), cur = +month.slice(5) - 1;
  for (const t of S.tx) if (!t.x && flowOf(t) === type && t.d.startsWith(y)) { const id = groupOf(t); if (!grid.has(id)) grid.set(id, Array(12).fill(0)); grid.get(id)[+t.d.slice(5, 7) - 1] += sval(t); }
  const mini = id => { const g = grid.get(id) || Array(12).fill(0), mx = Math.max(1, ...g); return `<span class="mi">${g.map((v, k) => `<i class="${k === cur ? 'on' : ''}" title="${MONTHS[k]}: ${mv(v)}"><u style="height:${Math.max(4, v / mx * 100).toFixed(1)}%"></u>${MONTHS[k][0]}</i>`).join('')}</span>`; };
  const pass = ([id, o]) => { const c = catMap.get(id), nm = c?.name || 'Без категории', u = us.of(id), k = timesOf(o.v, u); return `<button class="ps" ${c ? `data-lp="${id}"` : ''} style="--p:${passColor(c)}" onclick="go('home','${id}')"><span class="r"><span class="pn"><i>${ic(catIcon(c))}</i><b class="cut">${esc(nm)}</b></span>${k ? `<b class="pt deskb">${timesTag(k)}</b>` : ''}<b class="pa phb" data-n="a${id}">${mv(o.v)}</b></span><span class="deskb"><span class="g fit" data-n="d${id}">${mv(o.v)}</span><small>${u >= 1 ? 'обычно ' + mv(u) : '&nbsp;'}</small>${mini(id)}</span></button>`; };
  if (sub && catMap.has(sub)) {
    const c = catMap.get(sub), o = (G.rows.find(([id]) => id === sub) || [])[1], v = o?.v || 0, u = us.of(sub), k = timesOf(v, u);
    return `<div class="hs1"><div class="r mh"><button class="bk0" onclick="back('home')">${ic('chevron-left')} <b>Категории</b></button>${monthNav()}</div><div class="po"><div class="ps opn sl" style="--p:${passColor(c)}"><span class="r"><span class="pn"><i>${ic(catIcon(c))}</i><b class="cut">${esc(c.name)}</b></span>${k ? `<b class="pt">${timesTag(k)}</b>` : ''}</span><span class="g fit xl" data-n="opn">${mv(v)}</span><b class="po1">${u >= 1 ? 'обычно ' + mv(u) + ' в месяц' : 'в этом месяце'}</b>${mini(sub)}<div class="cutl"></div>${inside(sub, o, c.name, 8) || '<p>В этом месяце операций нет.</p>'}<button class="btn" onclick="openTx(null,null,'${sub}')">${ic('plus')} Добавить в «${esc(c.name)}»</button></div>
    <div class="stk">${G.rows.filter(([id]) => id !== sub).map(pass).join('')}</div></div></div>`;
  }
  return `<div class="hs1">${sumHead(type, G.sum)}${draftCard()}<div class="stk sl">${G.rows.map(pass).join('') || '<p class="mut">За этот месяц записей ещё нет.</p>'}</div>${otherCats(type, new Map(G.rows))}${T.stmt}${T.due}${T.debts}</div>${FAB}`;
}

/* ---------- «Обзор» ---------- */
function vRep() {
  const pre = repYear ? month.slice(0, 4) : month, type = repType, when = whenOf(pre), t = (on, n, js) => `<button class="${on ? 'on' : ''}" aria-pressed="${on}" onclick="${js};turn(0)">${n}</button>`;
  const seg = `<span class="seg">${t(!repYear, 'Месяц', 'repYear=false')}${t(repYear, 'Год', 'repYear=true')}</span>`, what = `<div class="seg wide tys">${t(type === 'e', 'Расходы', "repType='e'")}${t(type === 'i', 'Доходы', "repType='i'")}${t(type === 's', 'По месяцам', "repType='s'")}</div>`;
  let body = ''; if (type === 's') body = vSave(); else {
    const { rows, sum } = repGroups(type, pre), g = type === 'e' ? repGroups('i', pre) : null, list = (label, ids) => LISTS.push([label + ' · ' + when, ids]) - 1;
    body = `<div class="r lh"><b>${type === 'e' ? 'Расходы' : 'Доходы'}, ${when.toLowerCase()}</b><b>${mv(sum)}</b></div>${is('neon') && type === 'e' && !repYear ? '<small class="mut">белая метка: обычный месяц</small>' : ''}<div class="lines ${is('karty') ? 'card' : ''}">${catLines(type, pre) || '<p class="mut">За этот период данных нет.</p>'}</div>
    ${g ? `<div class="card inc"><button class="r" onclick="repType='i';render()"><b>Доходы</b><b class="${g.sum > 0 ? 'pos' : 'mut'}">${g.sum > 0 ? '+' : ''}${mv(g.sum)} ${ic('chevron-right')}</b></button>${g.rows.map(([id, o]) => { const c = catMap.get(id), nm = c?.name || 'Без категории', p = g.sum > 0 && o.v > 0 ? o.v / g.sum * 100 : 0; return `<button class="r kid" onclick="showList(${list(nm, o.ids)})"><span class="cut">${ic(c ? catIcon(c) : 'dots')} ${esc(nm)}</span><span>${mv(o.v)} <small class="mut">${p < 1 ? '<1' : Math.round(p)}%</small></span></button>`; }).join('') || '<small class="mut" style="display:block;margin-top:6px">За этот период доходов ещё нет.</small>'}</div>` : ''}
    <small class="mut" style="display:block;margin-top:10px">Нажмите на строку, чтобы увидеть операции. Суммы в других валютах пересчитаны по курсу на день записи.</small>`;
  }
  return `<div class="cols rev"><div>${is('karty') ? flowCard(pre, seg) : saveHero(pre, seg)}${yearBars()}${storyBtn(pre)}</div><div>${what}<div class="sl">${body}</div><div class="card" style="padding:2px 18px;margin-top:12px">${setRow('plane', 'Поездки', 'сколько стоила каждая', "go('trips')")}<div class="phb" style="border-top:1px solid var(--line)">${setRow('users-group', 'Команда и выплаты', 'кому и сколько заплачено', "go('team')")}</div></div></div></div>`;
}
/* ---------- savings: income minus expenses, and their share of the income ---------- */
const minusWhy = o => o.i < 0 ? '<small style="display:block;margin:6px 0 10px">Авторам стоков отдали больше, чем пришло за этот период.</small>' : '';
function savedIn(pre) { const i = monthStats('i', pre).sum, e = monthStats('e', pre).sum; return { i, e, s: i - e, pc: i > 0 ? (i - e) / i * 100 : null }; }
const sgn = v => (v < 0 ? '−' : '+') + mv(Math.abs(v)), pct = v => v == null || v < -100 ? '—' : (v < 0 ? '−' : '') + Math.abs(Math.round(v)) + '%';
const running = pre => today().startsWith(pre); // this month or this year: not everything is written yet
function vSave() {
  const y = month.slice(0, 4), now = today().slice(0, 7), yr = savedIn(y);
  const ms = Array.from({ length: 12 }, (_, k) => y + '-' + pad(k + 1)).filter(m => m <= now).map(m => [m, savedIn(m)]).filter(([, v]) => v.i || v.e), max = Math.max(1, ...ms.map(([, v]) => Math.abs(v.s)));
  const rows = ms.reverse().map(([m, v]) => `<button class="tx" onclick="month='${m}';repYear=false;repType='e';render();$('#main').scrollTop=0"><div class="n">${monthName(m)}${running(m) ? '<span class="mut" style="font-weight:400"> · ещё идёт</span>' : ''}<small>доход ${mv(v.i)} · расход ${mv(v.e)}</small><div class="bar sb0"><i style="width:${Math.abs(v.s) / max * 100}%;background:var(${v.s < 0 ? '--neg' : '--pos'})"></i></div></div><div class="a ${v.s < 0 ? 'neg' : 'pos'}">${sgn(v.s)}<small>${pct(v.pc)}</small></div></button>`).join('');
  return `<div class="card" style="padding:12px 18px;margin-top:12px"><div class="r" style="margin-bottom:2px"><b>По месяцам, ${y}</b><small class="mut">отложили · % от дохода</small></div>${rows || '<p class="mut">В этом году записей нет.</p>'}
  ${ms.length > 1 ? `<div class="tx"><div class="n">Всего за ${y}<small>доход ${mv(yr.i)} · расход ${mv(yr.e)}</small></div><div class="a ${yr.s < 0 ? 'neg' : 'pos'}">${sgn(yr.s)}<small>${pct(yr.pc)}</small></div></div>` : ''}</div>
  <small class="mut" style="display:block;margin-top:10px">Отложили = доходы минус расходы. Долги, обмен и переводы между своими счетами сюда не входят, доли авторов вычтены из доходов. Нажмите на месяц, чтобы увидеть его расходы.</small>`;
}

/* ---------- views ---------- */
function vWelcome() {
  return `<div style="text-align:center;margin:60px auto 0;max-width:420px"><img src="icon.svg" width="84" height="84" alt="" style="border-radius:22px"><div class="h" style="margin:10px 0">T-Money</div><p class="mut">Загрузите файл с данными из 1Money или начните с нуля.</p>
  <button class="btn" onclick="pickFile()">Загрузить файл с данными</button><button class="btn sec" onclick="go('sync')">Уже есть данные в Google Drive</button>
  <button class="btn sec" onclick="seed()">Начать с нуля</button></div>`;
}
function seed() {
  const u = Date.now(), c = (name, type, order) => ({ id: uid(), name, type, icon: '', parent: null, order, u });
  S.accounts = [{ id: uid(), name: 'Сомы', cur: 'KGS', initial: 0, order: 0, u }, { id: uid(), name: 'Доллары', cur: 'USD', initial: 0, order: 1, u }];
  S.cats = [...['Продукты', 'Кафе', 'Транспорт', 'Дом', 'Дети', 'Здоровье', 'Другое'].map((n, i) => c(n, 'exp', i)), c('Доход', 'inc', 0)];
  save(); render();
}
// Donut: one arc per category in the colour of its circle, with gaps. Slices too thin to see are joined into one grey arc.
function ring(list, sum, w) {
  const big = [], small = []; for (const [id, v] of list.sort((a, b) => b[1] - a[1])) (sum && v / sum >= .015 ? big : small).push([id, v]);
  const rest = small.reduce((s, [, v]) => s + v, 0), arcs = [...big.map(([id, v]) => [is('stopka') ? passColor(catMap.get(id)) : catColor(catMap.get(id)), v, catMap.get(id)?.name || 'Без категории', id]), ...(rest > 0 ? [['var(--trk2)', rest, 'Остальное', 'rest']] : [])]; let off = 0;
  return `<svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="15.9" fill="none" style="stroke:var(--card)" stroke-width="${w}"/>${arcs.map(([col, v, n, id]) => { const p = v / sum * 100, g = arcs.length > 1 ? .9 : 0, s = `<circle data-c="${id}" cx="21" cy="21" r="15.9" fill="none" style="stroke:${col}" stroke-width="${w}" stroke-dasharray="${Math.max(.4, p - g).toFixed(2)} ${(100 - Math.max(.4, p - g)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(n)}: ${mv(v)}</title></circle>`; off += p; return s; }).join('')}</svg>`;
}
function recRow(r, pay) { const a = accMap.get(r.acc), p = pay === true || pay === 1; return `<button class="tx" onclick="${p ? 'payRec' : 'editRec'}('${r.id}')">${catBox(catMap.get(r.cat))}<div class="n">${esc(r.name)}<small>${dl(r.next)} · ${esc(a?.name)}${r.active ? '' : ' · пауза'}</small>${p ? '<small>оплатили? нажмите, чтобы записать</small>' : ''}</div><div class="a">${money(r.amt, a?.cur)}</div></button>`; }
// Operations under their dates.
function dayRows(list) { let html = '', day = ''; for (const t of list) { if (t.d !== day) { day = t.d; html += `<div class="day">${dl(day)}</div>`; } html += txRow(t); } return html; }
// Operations of one category in the month: opened by holding its circle, a swipe turns the months. The sum is the one under the circle.
function vCatOps() {
  const c = catMap.get(sub); if (!c || c.x) { view = 'home'; sub = ''; return vHome(); }
  const ty = c.type === 'inc' ? 'i' : 'e', part = !!c.parent || !!shareOf(c), all = sortedTx().filter(t => t.cat && (part ? t.cat === c.id || topOf(catMap.get(t.cat))?.id === c.id : flowOf(t) === ty && groupOf(t) === c.id));
  const l = all.filter(t => t.d.startsWith(month)), v = l.reduce((s, t) => s + (part ? val(t) : sval(t)), 0), u = part ? 0 : usual(ty).of(c.id), near = l.length ? null : all.find(t => t.d < month) || all.at(-1);
  return `<div class="nrw"><div class="hero sm co"><div class="r hd">${bk('home')}<div class="ci cc fl" style="${catVars(c)}">${ic(catIcon(c))}</div><div class="tt"><span class="hl cut">${esc(c.name)}</span><span class="g fit" data-n="co">${mv(v)}</span></div></div>${monthNav()}</div>
  <div class="sl"><small class="mut con">${nb([l.length ? l.length + ' ' + plural(l.length, 'операция', 'операции', 'операций') : 'В этом месяце операций нет', ...(u >= 1 ? ['обычно ' + mv(u) + ' в месяц'] : [])])}</small>
  ${near ? `<button class="btn sec" onclick="month='${near.d.slice(0, 7)}';turn(${near.d < month ? -1 : 1})">${near.d < month ? 'Последняя' : 'Первая'} операция: ${dm(near.d)}</button>` : ''}
  ${l.length ? `<div class="lines ${is('les') ? '' : 'pl'}">${dayRows(l)}</div>` : ''}</div>
  <button class="btn deskb" onclick="openTx(null,null,'${c.id}')">${ic('plus')} Записать в «${esc(c.name)}»</button></div>
  <button class="fab plus" onclick="openTx(null,null,'${c.id}')" aria-label="Записать в «${att(c.name)}»">${ic('plus')}</button>`;
}
function vOps() {
  const accs = shownAccs(), q = search.trim(), per = findBy(), ok = q && finder(q), y = month.slice(0, 4);
  let list = sortedTx().filter(t => (!fil || fil.ids.has(t.id)) && (!fAcc || t.acc === fAcc || t.to === fAcc) && (!ok || ok(t))), cnt = { m: 0, y: 0, a: list.length };
  if (per) for (const t of list) if (t.d.startsWith(y)) { cnt.y++; if (t.d.startsWith(month)) cnt.m++; }
  if (per ? per !== 'a' : !fil) list = list.filter(t => t.d.startsWith(per === 'y' ? y : month));
  const one = fil && sub, srv = fil && !one && !q && !fAcc ? srvCard(list) : ''; if (one) list = list.filter(t => (srvOf(t.note) || OTHER) === one);
  const all = list.length, sum = list.reduce((s, t) => s + (flowOf(t) === 'e' ? sval(t) : 0), 0), inc = list.reduce((s, t) => s + (flowOf(t) === 'i' ? sval(t) : 0), 0); list = list.slice(0, 300);
  let html = '';
  html = dayRows(list);
  return `<div class="nrw"><div class="hero sm"><div class="r"><span class="h">Операции</span>${per === 'a' || fil ? '' : monthNav()}</div><div class="r io"><span>Расходы <b data-n="se">${mv(sum)}</b></span><span>Доходы <b data-n="si">${mv(inc)}</b></span></div></div><div class="sb">${ic('search')}<input class="search" enterkeyhint="search" autocomplete="off" placeholder="Название или сумма" value="${att(search)}" oninput="search=this.value;clearTimeout(window._s);window._s=setTimeout(()=>{render();const e=document.querySelector('.search');e.focus();e.setSelectionRange(e.value.length,e.value.length)},350)">${search ? `<button class="ib" onclick="search='';render()" aria-label="Очистить">${ic('x')}</button>` : ''}</div>
  ${per ? `<div class="seg wide per">${[['m', MONTHS[+month.slice(5) - 1]], ['y', y + ' год'], ['a', 'Всё время']].map(([k, n]) => `<button class="${per === k ? 'on' : ''}" aria-pressed="${per === k}" onclick="L.sp='${k}';saveL();turn(0)">${n} <small>${cnt[k]}</small></button>`).join('')}</div>` : ''}
  ${per && !fAcc ? '' : `<div class="chips" style="margin-bottom:12px"><button class="pill ${fAcc ? '' : 'on'}" onclick="fAcc='';render()">Все счета</button>${accs.map(a => `<button class="pill ${fAcc === a.id ? 'on' : ''}" onclick="fAcc='${a.id}';render()">${esc(a.name)}</button>`).join('')}</div>`}
  ${fil ? `<button class="pill on" style="margin-bottom:8px" onclick="${one ? "back('ops')" : 'fil=null;render()'}">${esc(fil.label)}${one ? ' · ' + one : ''} ${ic('x')}</button>` : ''}
  ${fil || q && all > 300 ? `<small class="mut" style="display:block">Найдено: ${all}${all > 300 ? ' · показаны последние 300' : ''}</small>` : ''}${srv}<div class="lines ${is('les') ? '' : 'pl'} sl">${html || `<p class="mut" style="margin-top:20px">${q ? cnt.a ? 'За это время ничего не нашлось.' : 'Ничего не нашлось.' : 'Операций нет.'}</p>`}</div></div>
  <button class="fab plus" onclick="openTx()" aria-label="Добавить">${ic('plus')}</button>`;
}
// «Обзор»: spending, income and savings are always on the screen together; a tap on a figure opens its details.
function repGroups(type, pre) {
  const tot = new Map(); let sum = 0;
  for (const t of S.tx) {
    if (t.x || flowOf(t) !== type || !t.d.startsWith(pre)) continue;
    const p = groupOf(t), v = sval(t), q = t.t === 'e' && type === 'i' ? SHARE : t.cat;
    if (!tot.has(p)) tot.set(p, { v: 0, ids: [], kids: new Map() });
    const o = tot.get(p); o.v += v; o.ids.push(t.id); sum += v; if (p !== q) { const k = o.kids.get(q) || o.kids.set(q, { v: 0, ids: [] }).get(q); k.v += v; k.ids.push(t.id); }
  }
  return { rows: [...tot].sort((a, b) => b[1].v - a[1].v), sum };
}
const perMonth = r => r.amt * (r.every === 'week' ? 52 / 12 : r.every === 'year' ? 1 / 12 : r.every === 'half' ? 1 / 6 : 1);
function subGroups(list) {
  const G = new Map(), M = MAINC(); for (const r of list) { const k = !r.active ? '' : r.man ? 'man' : r.cat; if (!G.has(k)) G.set(k, { v: 0, l: [] }); const g = G.get(k); g.l.push(r); g.v += conv(perMonth(r), accMap.get(r.acc)?.cur || BASE, M); }
  return [...G].sort((a, b) => !a[0] - !b[0] || (b[0] === 'man') - (a[0] === 'man') || b[1].v - a[1].v).map(([k, g]) => `<div class="day r"><span>${k === 'man' ? 'Плачу сам, приложение напомнит' : k ? esc(catMap.get(k)?.name || 'Без категории') : 'На паузе'}</span>${k ? `<span>${mv(g.v)} в месяц</span>` : ''}</div><div class="card" style="padding:4px 18px">${g.l.map(r => recRow(r)).join('')}</div>`).join('') || '<div class="card" style="padding:4px 18px"><p class="mut">Подписок нет.</p></div>';
}
function vSubs() {
  const list = live(S.rec).sort((a, b) => (b.active - a.active) || (a.next < b.next ? -1 : 1)), per = {}, M = MAINC();
  for (const r of list) if (r.active) { const c = accMap.get(r.acc)?.cur || '?'; per[c] = (per[c] || 0) + perMonth(r); }
  const e = Object.entries(per), tot = e.reduce((s, [c, v]) => s + conv(v, c, M), 0), n = list.filter(r => r.active).length, mine = list.filter(r => r.active && r.man).reduce((s, r) => s + conv(perMonth(r), accMap.get(r.acc)?.cur || BASE, M), 0);
  return `<div class="nrw"><div class="hero"><div class="r">${innerWidth < 900 ? bk('more') : ''}<span class="h">Подписки и платежи</span><button class="pill" onclick="editRec()" aria-label="Новый платёж">${ic('plus')}</button></div>
  <div class="hl" style="margin-top:10px">В месяц</div><div class="g fit xl">${mv(tot)}</div><div class="hs">${mine ? `подписки ${mv(tot - mine)} · плачу сам ${mv(mine)}` : n + ' ' + plural(n, 'активная', 'активные', 'активных')}</div></div>
  ${subGroups(list)}</div>`;
}
/* ---------- deposits ---------- */
// Interest: every day's balance × percent / 365, added to the deposit on the last day of the month and on the closing day.
const addDay = d => iso(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + 1)), monthEnd = d => iso(new Date(+d.slice(0, 4), +d.slice(5, 7), 0));
function depRun(a, until) {
  const mv = new Map(), ids = new Set(), out = [], { from, to, pct } = a.dep; let b = a.initial || 0, sum = 0;
  for (const t of S.tx) { if (t.acc !== a.id && t.to !== a.id) continue; ids.add(t.id); if (t.x) continue; const v = (t.acc === a.id ? t.t === 'i' || DEBT[t.t]?.[1] > 0 ? t.amt : -t.amt : 0) + (t.t === 'x' && t.to === a.id ? t.toAmt : 0); if (t.d < from) b += v; else mv.set(t.d, (mv.get(t.d) || 0) + v); }
  for (let d = from, n = 0; d <= until && d <= to && n < 12000; d = addDay(d), n++) {
    if (d > from && (d === monthEnd(d) || d === to)) { const id = 'dep:' + a.id + ':' + d, v = r2(sum), have = ids.has(id); sum = 0; out.push({ id, d, v, have }); if (!have) b += v; }
    b += mv.get(d) || 0; sum += Math.max(0, b) * pct / 36500;
  }
  return { out, b };
}
function depForecast(a) { if (today() >= a.dep.to) return null; const r = depRun(a, a.dep.to); return { end: r.b, next: r.out.find(o => o.d > today()) || r.out.at(-1) }; }
function runDep() {
  let n = 0;
  for (const a of S.accounts) if (!a.x && a.dep) for (const o of depRun(a, today()).out) if (!o.have && o.v > 0) { S.tx.push({ id: o.id, t: 'i', d: o.d, ts: Date.parse(o.d), acc: a.id, amt: o.v, k: r2(conv(o.v, a.cur, BASE)), cat: a.dep.cat, note: 'Проценты по вкладу', u: Date.parse(o.d) }); n++; } // the same record on every device, like a subscription
  if (n) { save(); toast('Начислены проценты по вкладу'); }
}
/* ---------- the check: real money against the books ---------- */
// S.settings.real.list: { n: place, c: currency, v: amount, d: date, a: 'bank:account' when a statement can update it }
function realInfo() {
  const l = S.settings.real?.list; if (!l?.length) return null; const M = MAINC(), bal = balances(), app = live(S.accounts).filter(a => !a.dep).reduce((s, a) => s + conv(bal.get(a.id) || 0, a.cur, M), 0), real = l.reduce((s, x) => s + conv(x.v, x.c, M), 0), diff = app - real, ok = Math.abs(conv(diff, M, 'USD')) < 1;
  return { app, real, diff, ok, text: ok ? 'сходится' : diff > 0 ? 'денег меньше, чем по учёту' : 'денег больше, чем по учёту' };
}
function vReal() {
  const l = S.settings.real?.list || [], R = realInfo();
  return `<div class="nrw"><div class="hero"><div class="r">${bk('accs')}<b>Сверка</b><button class="ib" onclick="editReal()" aria-label="Добавить место">${ic('plus')}</button></div>${R ? '' : '</div>'}
  ${R ? `<div style="text-align:center;margin:8px 0 0"><span class="hl">Расхождение</span><div class="g fit xl ${R.ok ? 'pos' : R.diff > 0 ? 'neg' : 'pos'}">${R.ok ? 'Сходится' : (R.diff > 0 ? '−' : '+') + mv(Math.abs(R.diff))}</div>${R.ok ? '' : `<small class="mut">${R.diff > 0 ? 'Денег меньше, чем по учёту: какие-то расходы не записаны.' : 'Денег больше, чем по учёту: какой-то доход не записан или расход записан дважды.'}</small>`}</div></div>
  <div class="two" style="margin-bottom:12px"><div class="card"><small class="mut">На самом деле</small><div class="g fit" style="font-size:22px">${mv(R.real)}</div></div><div class="card"><small class="mut">По учёту</small><div class="g fit" style="font-size:22px">${mv(R.app)}</div></div></div>
  ${R.ok ? '' : `<button class="btn" style="margin:0 0 14px" onclick="realFix()">Записать разницу</button>`}` : '<p class="mut" style="margin:14px 0">Добавьте банки и наличные с остатками. Приложение сравнит их с учётом и покажет разницу.</p>'}
  <div class="card" style="padding:4px 18px">${l.map((x, i) => `<button class="set" onclick="editReal(${i})">${box(/налич/i.test(x.n) ? 'cash' : 'building-bank')}<div class="n">${esc(x.n)}<small>${dl(x.d)}${x.a ? ' · обновится из выписки' : ''}</small></div><div class="a">${money(x.v, x.c)}</div></button>`).join('')}</div>
  <small class="mut" style="display:block;margin-top:10px">Нажмите на строку, чтобы вписать новый остаток. Банки обновляются сами, когда вы загружаете выписку. Вклад сюда не входит.</small></div>`;
}
function editReal(i) {
  const l = S.settings.real?.list || [], x = l[i], put = n => { setS('real', { list: n }); closeSheet(); render(); };
  form(x ? 'Остаток' : 'Новое место', [{ k: 'n', label: 'Где деньги', value: x?.n || '', ph: 'банк или наличные' }, { k: 'c', label: 'Валюта', value: x?.c || BASE, options: curOpts() }, { k: 'v', label: 'Сейчас там', value: x ? String(x.v).replace('.', ',') : '', mode: 'decimal' }], v => {
    const n = pn(v.v); if (!v.n.trim()) return toast('Укажите, где деньги'); if (!Number.isFinite(n) || !v.v.trim()) return toast('Введите сумму');
    const o = { ...x, n: v.n.trim(), c: v.c, v: n, d: today() }; delete o.s; put(x ? l.map(q => q === x ? o : q) : [...l, o]);
  }, x && (() => { if (confirm('Убрать «' + x.n + '» из сверки?')) put(l.filter(q => q !== x)); }), 'Убрать');
}
// The difference becomes an ordinary operation, or, when the user only wants the balance right, a correction of the balance.
function realFix() {
  const R = realInfo(); if (!R || R.ok) return; const out = R.diff > 0, accs = shownAccs().filter(a => !a.dep), a = accs.find(x => x.cur === BASE) || accs[0], v = r2(conv(Math.abs(R.diff), MAINC(), a.cur));
  form(out ? 'Расходы, которые не записаны' : 'Деньги, которых нет в учёте', [{ k: 'amt', label: 'Сумма, ' + sym(a.cur), value: String(v).replace('.', ','), mode: 'decimal' }, { k: 'cat', label: 'Куда записать', value: out && catMap.get(S.settings.small?.cat) ? S.settings.small.cat : '', options: [['', 'никуда, поправить остаток'], ...catOpts(out ? 'exp' : 'inc')] }], q => {
    const n = pn(q.amt); if (!(n > 0)) return toast('Введите сумму');
    if (q.cat) S.tx.push({ id: uid(), t: out ? 'e' : 'i', d: today(), ts: Date.now(), acc: a.id, amt: n, k: r2(conv(n, a.cur, BASE)), cat: q.cat, note: 'Сверка', u: Date.now() }); else Object.assign(a, { initial: r2((a.initial || 0) + (out ? -n : n)), u: Date.now() });
    save(); closeSheet(); render(); toast('Готово');
  }, null, '', 'Счёт: ' + a.name + '.', 'Записать');
}
function cycleMain() { const l = ['USD', 'KGS', 'EUR', 'RUB'], i = l.indexOf(MAINC()); setS('main', l[(i + 1) % l.length]); render(); }
function remind() {
  const lim = iso(new Date(Date.now() + 864e5));
  if (!L.remind || !('Notification' in window) || Notification.permission !== 'granted' || L.reminded === today()) return;
  const old = iso(new Date(Date.now() - 3 * 864e5)), due = live(S.rec).filter(r => r.active && r.next <= lim && r.next >= old); if (!due.length) return;
  L.reminded = today(); saveL();
  const body = due.map(r => r.name + ' — ' + num(r.amt) + ' ' + sym(accMap.get(r.acc)?.cur)).join('\n');
  navigator.serviceWorker?.ready.then(g => g.showNotification(due.some(r => r.man) ? 'Регулярные платежи' : 'Завтра спишется', { body, icon: 'icon-192.png', tag: 'subs' })).catch(() => { });
}
async function toggleRemind() {
  if (L.remind) L.remind = false;
  else { if (!('Notification' in window)) return toast('Здесь уведомления не поддерживаются'); if (await Notification.requestPermission() !== 'granted') return toast('Уведомления запрещены в настройках'); L.remind = true; L.reminded = ''; }
  saveL(); render(); remind();
}
/* ---------- trips ---------- */
// S.settings.trips: { id, n: name, from, to ('' while the end is not known) }. A spending names its trip itself (t.trip, '-' for none); without it travel spending belongs to the trip of those days or to the next one.
const TRAVEL = /отпуск|командировк|путешеств|поездк/i, travelCat = id => { const c = catMap.get(id); return c?.type === 'exp' && TRAVEL.test(c.name); };
const trips = () => (S.settings.trips || []).slice().sort((a, b) => a.from < b.from ? 1 : -1);
function tripAuto(t) {
  if (t.t !== 'e' || !travelCat(t.cat)) return ''; const l = trips(), on = l.find(p => t.d >= p.from && (!p.to || t.d <= p.to));
  return (on || l.filter(p => p.from > t.d && dayN(p.from) - dayN(t.d) <= 75).at(-1))?.id || '';
}
const tripOf = t => t.t !== 'e' || t.trip === '-' ? '' : t.trip || tripAuto(t);
// What the money went to, by the first word of the note that says it.
const KINDS = [['Билеты', 'plane', /билет|pegasus|wingie|kiwi\.com|airline|airways|авиа|havayolu|багаж|за вес/i],
  ['Жильё', 'home', /отел|hotel|resort|booking|airbnb|hostel|\bnights?\b|ноч(ь|и|ей)(?![а-яё])|прожива|sheraton|вилл|villa|апарт/i],
  ['Еда', 'tools-kitchen-2', /еда(?![а-яё])|еду(?![а-яё])|ресторан|restoran|завтрак|ужин|обед|кафе|kafe|cafe|coffee|restaurant|\bmcd|mc ?donald|burger|бургер|\bsbx|starbucks|\bcfm_|7 ?eleven|market|migros|mart\b|\bgida|lezzet|doner|chefs|food|\btops\b|\btop-|spice|продукт/i],
  ['Такси и дорога', 'car', /такс|taxi|uber|grab|bolt|бензин|istanbulkart|трансфер|метро|автобус|прокат/i],
  ['Покупки', 'shopping-bag', /zara|uniqlo|юникло|adidas|\bgap\b|\balo\b|sephora|манго|mango|penti|одежд|вещи|игрушк|кроссовк|сумк|очки|подар|трус|лифчик|ожерель|lazada|central|sports?\b|pop mart|toys|store|магазин|покупк|сувенир|souvenir|hediye/i],
  ['Развлечения', 'confetti', /aquarium|аквариум|carnival|safari|elephant|butterfly|farm|\btours?\b|viator|getyourguide|шар(ах|ы|ик)|kidszania|legend|\bpark\b|парк|island|корабл|круиз|криуз|храм|музей|museum|yer ?alti|экскурс/i],
  ['Визы и страховка', 'id', /виз[аыу](?![а-яё])|visa|страхов|insur|нотариус|паспорт/i], ['Здоровье и уход', 'massage', /аптек|pharmacy|ecza|капельниц|стрижк|прич[её]ск|массаж|врач|клиник/i], ['Связь', 'device-mobile', /airalo|ais services|\bsim\b|phone/i]], REST = ['Другое', 'dots'];
function kindOf(t) {
  let best = t.tk && KINDS.find(k => k[0] === t.tk); if (best) return best; let at = 1e9; for (const k of KINDS) { const p = (t.note || '').search(k[2]); if (p >= 0 && p < at) { at = p; best = k; } } if (best) return best;
  const c = catMap.get(t.cat), n = travelCat(t.cat) ? '' : ((topOf(c)?.name || '') + ' ' + (c?.name || '')).toLowerCase(), f = k => KINDS.find(x => x[0] === k);
  return /кафе|продукт/.test(n) ? f('Еда') : /одежд|покупк|вещ/.test(n) ? f('Покупки') : /такси|транспорт|машин/.test(n) ? f('Такси и дорога') : REST;
}
function tripData() {
  const D = new Map(); for (const t of S.tx) { if (t.x || t.t !== 'e') continue; const id = tripOf(t); if (!id) continue; const o = D.get(id) || D.set(id, { v: 0, ids: [], k: new Map() }).get(id), [n, icn] = kindOf(t), v = val(t), k = o.k.get(n) || o.k.set(n, { v: 0, ids: [], ic: icn }).get(n); o.v += v; o.ids.push(t.id); k.v += v; k.ids.push(t.id); }
  return D;
}
const tripKinds = o => [...(o?.k || [])].sort((a, b) => (a[0] === REST[0]) - (b[0] === REST[0]) || b[1].v - a[1].v), daysN = n => n + ' ' + plural(n, 'день', 'дня', 'дней');
const tripSpan = p => p.to ? dm(p.from) + ' – ' + dm(p.to) : 'с ' + dm(p.from);
function tripWhen(p, v) { // how long it was and what a day cost, or how soon it starts
  const now = today(); if (p.from > now) return ['через ' + daysN(dayN(p.from) - dayN(now)), '']; const n = dayN(p.to && p.to < now ? p.to : now) - dayN(p.from) + 1; return [daysN(n), v ? mv(v / n) + ' в день' : ''];
}
function vTrips() {
  const l = trips(), D = tripData(), p = sub && l.find(x => x.id === sub); if (p) return vTrip(p, D.get(p.id)); const mx = Math.max(1, ...l.map(x => D.get(x.id)?.v || 0)), c = live(S.cats).find(x => travelCat(x.id));
  return `<div class="nrw"><div class="hero sm"><div class="r">${bk('rep')}<span class="h">Поездки</span><button class="pill" onclick="editTrip()">${ic('plus')} Новая</button></div></div>
  ${l.length ? `<div class="card" style="padding:4px 18px">${l.map(x => { const o = D.get(x.id), v = o?.v || 0, [len, day] = tripWhen(x, v); return `<button class="tx" onclick="go('trips','${x.id}')">${box('plane')}<div class="n">${esc(x.n)}<small>${nb([tripSpan(x), len])}</small><small>${nb(tripKinds(o).filter(k => k[0] !== REST[0]).slice(0, 3).map(([k, q]) => k.toLowerCase() + ' ' + mv(q.v)))}</small><div class="bar" style="--w:${(v / mx * 100).toFixed(1)}%;--v:${(v / mx * 100).toFixed(1)}%;${catVars(c)}"><i></i></div></div><div class="a">${mv(v)}<small>${day}</small></div></button>`; }).join('')}</div>` : '<p class="mut">Поездок пока нет. Нажмите «Новая», впишите название и даты, и расходы соберутся сами.</p>'}
  <small class="mut" style="display:block;margin-top:10px">Сами попадают расходы из «Отпуск» и «Командировки» в дни поездки и до её начала: билеты, жильё, визы. Любой другой расход можно отнести к поездке: откройте его и нажмите на самолётик.</small></div>`;
}
function vTrip(p, o) {
  const v = o?.v || 0, [len, day] = tripWhen(p, v), c = live(S.cats).find(x => travelCat(x.id)), li = (n, ids) => LISTS.push([p.n + (n ? ' · ' + n : ''), ids]) - 1;
  return `<div class="nrw"><div class="hero"><div class="r">${bk('trips')}<b>${esc(p.n)}</b><button class="ib" onclick="editTrip('${p.id}')" aria-label="Изменить поездку">${ic('pencil')}</button></div>
  <div class="hl" style="margin-top:10px">${tripSpan(p)}</div><div class="g fit xl">${mv(v)}</div><div class="hs">${[len, day].filter(Boolean).join(' · ')}</div></div>
  ${o ? `<div class="card" style="padding:4px 18px">${tripKinds(o).map(([k, q]) => { const pc = v ? q.v / v * 100 : 0; return `<button class="tx" onclick="showList(${li(k, q.ids)})">${box(q.ic)}<div class="n">${k}<small>${q.ids.length} ${plural(q.ids.length, 'расход', 'расхода', 'расходов')}</small><div class="bar" style="--w:${pc.toFixed(1)}%;--v:${pc.toFixed(1)}%;${catVars(c)}"><i></i></div></div><div class="a">${mv(q.v)}<small>${pc < 1 ? '&lt;1' : Math.round(pc)}%</small></div></button>`; }).join('')}<button class="r kid mut" style="padding:12px 0" onclick="showList(${li('', o.ids)})"><span>Все расходы поездки: ${o.ids.length}</span><span>${ic('chevron-right')}</span></button></div>` : '<p class="mut">Расходов пока нет.</p>'}</div>`;
}
function editTrip(id) {
  const l = S.settings.trips || [], p = id && l.find(x => x.id === id);
  form(p ? 'Поездка' : 'Новая поездка', [{ k: 'n', label: 'Название', value: p?.n || '', ph: 'например, Пхукет' }, { k: 'from', label: 'Начало', type: 'date', value: p?.from || today() }, { k: 'to', label: 'Конец', type: 'date', value: p?.to || '', none: 'пока неизвестно' }], v => {
    if (!v.n.trim() || !v.from) return toast('Впишите название и начало'); if (v.to && v.to < v.from) return toast('Конец раньше начала');
    const o = { id: p?.id || uid(), n: v.n.trim(), from: v.from, to: v.to }; setS('trips', p ? l.map(x => x === p ? o : x) : [...l, o]); closeSheet(); render(); if (!p) toast('Поездка добавлена');
  }, p && (() => { if (!confirm('Убрать поездку «' + p.n + '»? Расходы останутся.')) return; setS('trips', l.filter(x => x !== p)); closeSheet(); sub = ''; render(); }), 'Убрать поездку', p ? '' : 'Конец можно не ставить, пока не вернулись.');
}
/* ---------- team: who was paid how much ---------- */
const NOISE = new Set(['video', 'videos', 'видео', 'оплата', 'предоплата', 'payment', 'за', 'for', 'и', 'editing', 'dubbing', 'shorts', 'short', 'with', 'english', 'монтаж', 'the', 'and', 'aid', 'btw', 'bonus', 'additional', 'months', 'upwork', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', ...MONTHS.map(m => m.toLowerCase())]);
// "3 videos Ivan" -> "Ivan": the person is what is left of the note without numbers and filler words.
const noteWords = note => (note || '').split(/[\s,.;:+/()\-]+/).filter(w => w.length >= 3 && !/\d/.test(w) && !NOISE.has(w.toLowerCase()));
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const SERVICES = new RegExp(SERVICE_RE.source + '|gemini|credits?\\b|epidemic|software|subscription|программы', 'i'), SVC = 'Программы и сервисы';
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const lat = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c]); // the same name in Cyrillic and Latin letters is one person
const WORK = /монтаж|дубляж|перевод|озвуч|smm|editing/i; // kinds of work, not people
function addPerson() { const v = (prompt('Имя человека, как вы пишете его в заметках') || '').trim(); if (!v) return; setS('people', [...new Set([...(S.settings.people || []), v])]); render(); }
function teamCats() { const tops = live(S.cats).filter(c => c.type === 'exp' && (!c.parent || !catMap.has(c.parent))).sort(byOrder); return { tops, ids: S.settings.team || tops.filter(c => /stock photo|video editing|^(стоки|youtube)$/i.test(c.name)).map(c => c.id) }; }
function keepTeam() { if (S.settings.team || !S.accounts.length) return; const { ids } = teamCats(); if (ids.length) setS('team', ids); }
function teamToggle(id) { const { ids } = teamCats(); setS('team', ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]); render(); }
function vTeam() {
  const pre = teamYear ? month.slice(0, 4) : month, { tops, ids } = teamCats(), G = new Map(), when = teamYear ? pre : MONTHS[+month.slice(5) - 1] + ' ' + month.slice(0, 4); let sum = 0;
  const own = (S.settings.people || []).slice().sort((a, b) => b.length - a.length), names = new Map(), freq = new Map();
  for (const c of live(S.cats)) if (c.parent && ids.includes(c.parent) && !SERVICES.test(c.name) && !WORK.test(c.name) && !/выкуп/i.test(c.name)) { const w = noteWords(c.name)[0]; if (w) names.set(lat(w), w); }
  for (const t of S.tx) { const tc = catMap.get(t.cat); if (t.x || t.t !== 'e' || !(ids.includes(t.cat) || tc && ids.includes(tc.parent) && WORK.test(tc.name)) || SERVICES.test(t.note || '')) continue; for (const w of new Set(noteWords(t.note))) if (/^[A-ZА-ЯЁ]/.test(w)) { const f = freq.get(lat(w)) || freq.set(lat(w), { n: 0, by: {} }).get(lat(w)); f.n++; f.by[w] = (f.by[w] || 0) + 1; } }
  for (const [k, f] of freq) if (f.n >= 2 && !names.has(k)) names.set(k, Object.entries(f.by).sort((a, b) => b[1] - a[1])[0][0]);
  const personOf = note => { const n = ' ' + lat(note || ''); for (const p of own) if (n.includes(' ' + lat(p))) return p; for (const w of noteWords(note)) if (names.has(lat(w))) return names.get(lat(w)); return SERVICES.test(note || '') ? SVC : 'Без имени'; };
  for (const t of S.tx) {
    if (t.x || t.t !== 'e' || !t.d.startsWith(pre)) continue; const c = catMap.get(t.cat); if (!c) continue;
    const top = topOf(c).id; if (!ids.includes(top)) continue;
    const known = ' ' + lat(t.note || ''), job = top !== c.id && WORK.test(c.name), buy = top !== c.id && /выкуп/i.test(c.name), name = buy ? noteWords(t.note).map(x => names.get(lat(x))).find(Boolean) || c.name : top !== c.id && !job ? SERVICES.test(c.name) ? SVC : own.find(p => known.includes(' ' + lat(p))) || c.name : personOf(t.note), g = G.get(top) || G.set(top, { v: 0, sh: 0, p: new Map() }).get(top), p = g.p.get(name) || g.p.set(name, { v: 0, ids: [], vid: 0, vv: 0, last: '', w: new Map() }).get(name), v = val(t); if (job) p.w.set(c.name, (p.w.get(c.name) || 0) + v);
    g.v += v; if (shareOf(c)) g.sh += v; if (buy) p.buy = (p.buy || 0) + v; p.v += v; p.ids.push(t.id); sum += v; if (t.d > p.last) p.last = t.d; const m = /(\d+)\s*(videos?|видео)/i.exec(t.note || ''); if (m) { p.vid += +m[1]; p.vv += v; }
  }
  const end = n => n === SVC ? 1 : n === 'Без имени' ? 2 : 0; // people first
  const blocks = [...G].sort((a, b) => b[1].v - a[1].v).map(([id, g]) => { const c = catMap.get(id);
    return `<div class="card" style="padding:12px 18px;margin-bottom:10px"><div class="r" style="margin-bottom:4px"><b>${ic(catIcon(c))} ${esc(c.name)}</b><b>${mv(g.v)}</b></div>${g.sh ? `<small class="mut" style="display:block;margin:-2px 0 6px">из них ${mv(g.sh)} это доли авторов, в расходы не входят</small>` : ''}${[...g.p].sort((a, b) => end(a[0]) - end(b[0]) || b[1].v - a[1].v).map(([name, p]) => { const pc = g.v ? Math.round(p.v / g.v * 100) : 0, n = p.ids.length, i = LISTS.push([name + ' · ' + when, p.ids]) - 1;
      return `<button class="tx" onclick="showList(${i})">${box(name === SVC ? 'apps' : 'user')}<div class="n">${esc(name)}<small>${nb([n + ' ' + plural(n, 'выплата', 'выплаты', 'выплат'), 'последняя ' + dm(p.last)])}</small>${p.buy && !/^выкуп/i.test(name) ? `<small>из них выкуп файлов ${mv(p.buy)}</small>` : ''}${p.w.size > 1 ? `<small>${nb([...p.w].sort((a, b) => b[1] - a[1]).map(([k, x]) => esc(k) + ' ' + mv(x)))}</small>` : ''}${p.vid ? `<small>${p.vid} видео, ${mv(p.vv / p.vid)} за видео</small>` : ''}<div class="bar" style="--w:${pc}%;--v:${pc}%;${catVars(c)}"><i></i></div></div><div class="a">${mv(p.v)}<small>${pc || `<1`}%</small></div></button>`; }).join('')}</div>`; }).join('');
  return `<div class="nrw"><div class="hero"><div class="r"><span class="phb">${bk('rep')}</span><b class="h">Команда</b><span class="ib phb"></span></div><div class="r" style="margin-top:8px"><span class="seg"><button class="${teamYear ? '' : 'on'}" onclick="teamYear=false;render()">Месяц</button><button class="${teamYear ? 'on' : ''}" onclick="teamYear=true;render()">Год</button></span>${monthNav()}</div>
  <div class="hl" style="margin-top:12px">Всего выплачено</div><div class="g fit xl">${mv(sum)}</div></div>
  ${blocks || '<p class="mut" style="text-align:center">За этот период выплат нет.</p>'}
  <small class="mut" style="display:block;margin:14px 0 8px">Какие категории считать командой:</small>
  <div class="chips">${tops.map(c => `<button class="pill ${ids.includes(c.id) ? 'on' : ''}" onclick="teamToggle('${c.id}')">${esc(c.name)}</button>`).join('')}</div>
  <div class="card" style="margin-top:14px"><b>Как приложение узнаёт человека</b><small class="mut" style="display:block;margin:6px 0 10px">По подкатегории, а если её нет — по имени в заметке. Если кто-то попал в «Без имени», добавьте его имя. Напишите в заметке «3 видео Иван», и посчитается цена одного видео.</small><button class="pill" onclick="addPerson()">${ic('plus')} Добавить имя</button></div></div>`;
}
function setRow(icn, n, s, fn, right) { return `<button class="set" onclick="${fn}">${box(icn)}<div class="n">${n}<small>${s}</small></div><span class="mut">${right || ic('chevron-right')}</span></button>`; }
function vMore() {
  const on = '<span class="pos">вкл</span>', rates = S.ratesAt ? 'обновлены ' + when(S.ratesAt) : 'курсы примерные — нет связи', sec = (h, rows) => `<div class="day">${h}</div><div class="card" style="padding:2px 18px;margin-bottom:6px">${rows.join('')}</div>`;
  return `<div class="r">${innerWidth < 900 ? bk('home') : ''}<span class="h">Ещё</span><span class="ib"></span></div><div class="cols" style="margin-top:6px"><div>
  ${sec('Разделы', [setRow('palette', 'Дизайн', STYLES[styleNow()][0] + ', ' + (themeOf(styleNow()) === 'dark' ? 'тёмная' : 'светлая') + ' версия', "go('look')"), setRow('users-group', 'Команда и выплаты', 'кому и сколько заплачено', "go('team')"), setRow('plane', 'Поездки', 'сколько стоила каждая', "go('trips')"), setRow('repeat', 'Подписки и платежи', live(S.rec).filter(r => r.active).length + ' активных', "go('subs')"), setRow('category', 'Категории', 'названия, значки, цвета, подкатегории', "go('cats')")])}
  ${sec('Данные', [setRow(syncState()[0], 'Google Drive', syncState()[3], "go('sync')"), setRow('building-bank', 'Выписка банка', IMPS.length ? 'есть неразобранная' : 'MBank, Demir, KICB, Payoneer, Wise', IMPS.length ? "go('imp')" : 'pickStmt()'), setRow('device-floppy', 'Сохранить резервную копию', 'файл со всеми данными', 'exportFile()'), setRow('file-import', 'Загрузить файл с данными', '1Money или резервная копия', 'pickFile()')])}</div><div>
  ${sec('Настройки', [setRow('coins', 'Главная валюта', 'в ней показаны все итоги', 'cycleMain()', '<b class="fgc">' + MAINC() + '</b>'), setRow('cash', 'Валюты и курсы', rates, "go('curs')"), setRow('id', 'Мои имена в выписках', (S.settings.own || []).length ? 'переводы от этих имён — это я себе' : 'не заданы', 'editOwn()'), setRow('coins', 'Мелкие переводы', S.settings.small ? 'до ' + money(S.settings.small.max, BASE) + ' записываются без вопроса' : 'спрашивать о каждом', 'editSmall()'), setRow('bell', 'Напоминать о подписках', 'за день, когда открываете приложение', 'toggleRemind()', L.remind ? on : 'выкл'), setRow('lock', 'Защита', L.pin ? 'код включён' : 'выключена', "go('sec')"), setRow('refresh', 'Версия ' + APPV, 'нажмите, чтобы проверить обновление', 'checkUpdate()')])}</div></div>`;
}
function vCats() {
  const type = sub || 'exp';
  return `<div class="nrw"><div class="r">${bk('more')}<b>Категории</b><button class="ib" onclick="editCat(null,'${type}')" aria-label="Новая категория">${ic('plus')}</button></div>
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${type === 'exp' ? 'on' : ''}" onclick="sub='exp';render()">Расходы</button><button class="pill ${type === 'inc' ? 'on' : ''}" onclick="sub='inc';render()">Доходы</button></div>
  <div class="card" style="padding:4px 18px">${topCats(type).map(p => `<button class="set" onclick="go('cat','${p.id}')">${catBox(p)}<div class="n">${esc(p.name)}<small class="cut">${kidCats(p.id).map(c => esc(c.name)).join(', ')}</small></div><span class="mut">${ic('chevron-right')}</span></button>`).join('')}</div>${hiddenCats(type)}</div>`;
}
let hidOpen = false;
const hidHead = n => `<button class="set" onclick="hidOpen=!hidOpen;render()">${box('dots')}<div class="n">Скрытые: ${n}<small>не показываются и не мешают, операции в них сохранены</small></div><span class="mut">${ic(hidOpen ? 'chevron-up' : 'chevron-down')}</span></button>`;
const hidRow = (i, name, fn) => `<div class="set">${i}<div class="n">${esc(name)}</div><button class="pill" onclick="${fn}">Вернуть</button></div>`;
function hiddenCats(type) { const l = live(S.cats).filter(c => c.type === type && c.h).sort(byOrder); return l.length ? `<div class="card" style="padding:2px 18px;margin-top:14px">${hidHead(l.length)}${hidOpen ? l.map(c => hidRow(catBox(c), catName(c.id), `unhide('cats','${c.id}')`)).join('') : ''}</div>` : ''; }
function unhide(k, id) { const o = S[k].find(x => x.id === id), p = k === 'cats' && o.parent && catMap.get(o.parent), u = Date.now(); for (const x of [o, p]) if (x?.h) { x.h = 0; x.u = u; } save(); render(); toast('Снова показывается'); }
function vCat() {
  const c = catMap.get(sub); if (!c || c.x) { view = 'cats'; sub = c?.type || 'exp'; return vCats(); }
  const cnt = new Map(); for (const t of S.tx) if (!t.x && t.cat) cnt.set(t.cat, (cnt.get(t.cat) || 0) + 1); const kids = kidCats(c.id), n = x => (cnt.get(x.id) || 0) + ' ' + plural(cnt.get(x.id) || 0, 'операция', 'операции', 'операций');
  return `<div class="nrw"><div class="r">${bk('cats')}<b>Категория</b><span class="ib"></span></div>
  <div style="text-align:center;margin:14px 0 18px"><div class="ci cc fl" style="width:72px;height:72px;font-size:36px;${catVars(c)}">${ic(catIcon(c))}</div><div class="h" style="margin:8px 0 2px">${esc(c.name)}</div><small class="mut">${n(c)}${kids.length ? ' без подкатегории' : ''}</small></div>
  <button class="btn sec" onclick="editCat('${c.id}')">${ic('pencil')} Название, значок, цвет</button>
  <div class="day">Подкатегории</div><div class="card" style="padding:4px 18px">${kids.map(k => `<button class="set" onclick="editCat('${k.id}')">${catBox(k)}<div class="n">${esc(k.name)}<small>${n(k)}</small></div><span class="mut">${ic('pencil')}</span></button>`).join('')}<button class="set" onclick="editCat(null,'${c.type}','${c.id}')">${box('plus')}<div class="n">Добавить подкатегорию</div></button></div></div>`;
}
function vCurs() {
  const used = [...new Set([BASE, 'USD', ...S.settings.curs, ...S.accounts.map(a => a.cur)])];
  return `<div class="nrw"><div class="r">${bk('more')}<b>Валюты и курсы</b><button class="ib" onclick="fetchRates(1)" aria-label="Обновить">${ic('refresh')}</button></div>
  <div class="card" style="margin:12px 0;padding:4px 18px">${used.map(c => `<div class="set"><div class="n"><b>${c}</b> ${sym(c) !== c ? '· ' + sym(c) : ''}<small>1 ${c} = ${num(conv(1, c, BASE), 'KGS')} сом</small></div>${S.settings.curs.includes(c) && !S.accounts.some(a => a.cur === c && !a.x) && c !== BASE ? `<button class="mut" onclick="setS('curs',S.settings.curs.filter(x=>x!=='${c}'));render()">убрать</button>` : ''}</div>`).join('')}</div>
  <button class="btn sec" onclick="addCur()">${ic('plus')} Добавить валюту</button>
  <small class="mut" style="display:block;margin-top:10px">${S.ratesAt ? 'Курсы обновлены ' + when(S.ratesAt) : 'Курсы примерные: ещё ни разу не обновлялись.'}</small></div>`;
}
function addCur() { form('Новая валюта', [{ k: 'c', label: 'Код (например TRY, AED, BTC)', value: '' }], v => { const c = v.c.trim().toUpperCase(); if (!/^[A-Z]{3,5}$/.test(c)) return toast('Введите код из 3–5 букв'); if (!S.settings.curs.includes(c)) setS('curs', [...S.settings.curs, c]); closeSheet(); render(); fetchRates(); }); }

/* ---------- generic form sheet ---------- */
let formCb = null, formDel = null;
function form(title, fields, onSave, onDelete, delLabel, note, saveLabel) {
  formCb = onSave; formDel = onDelete; $('#sheet').classList.remove('calc', 'ask');
  const grid = (f, list, draw) => `<div class="fld col"><label>${esc(f.label)}</label><input type="hidden" data-k="${f.k}" value="${att(f.value)}"><div class="pg">${list.map(v => `<button type="button" class="${v === f.value ? 'on' : ''}" onclick="pickOpt(this,'${v}')" ${draw(v)}</button>`).join('')}</div></div>`;
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="closeSheet()" aria-label="Закрыть">${ic('x')}</button><b class="cut">${esc(title)}</b><span class="ib"></span></div><div class="card" style="margin-top:12px;padding:2px 18px">${fields.map(f => f.icons ? grid(f, f.icons, v => `>${ic(v)}`) : f.colors ? grid(f, f.colors, v => `style="background:${v}">`) : `<div class="fld"><label>${esc(f.label)}</label>${f.options
    ? `<select data-k="${f.k}">${f.options.map(([v, n]) => `<option value="${att(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
    : f.type === 'date' ? dateBox(f.value, f.none ? `this.previousElementSibling.textContent=this.value?dl(this.value):'${f.none}'` : 'this.previousElementSibling.textContent=dl(this.value||today())', f.k, f.none)
    : `<input data-k="${f.k}" type="${f.type || 'text'}" ${f.mode ? `inputmode="${f.mode}"` : ''} value="${att(f.value ?? '')}" placeholder="${esc(f.ph || '')}">`}</div>`).join('')}</div>
  ${note ? `<small class="mut" style="display:block;margin-top:12px">${esc(note)}</small>` : ''}
  <button class="btn" onclick="formSave()">${esc(saveLabel || 'Сохранить')}</button>${onDelete ? `<button class="btn dng" onclick="formDel()">${esc(delLabel || 'Удалить')}</button>` : ''}`;
  sheetOpen();
}
function pickOpt(el, v) { el.closest('.fld').querySelector('input').value = v; for (const b of el.parentNode.children) b.classList.toggle('on', b === el); }
// A date in words ("22 декабря") over the system date picker, whose own text depends on the computer's language.
const dateBox = (v, js, k, none = 'с самого начала') => `<span class="dbox">${ic('calendar')}<span>${v ? dl(v) : none}</span><input type="date" ${k ? `data-k="${k}"` : ''} value="${v || ''}" onchange="${js}" onclick="try{this.showPicker()}catch(e){}"></span>`;
function formSave() { const v = {}; document.querySelectorAll('#sheetBody [data-k]').forEach(e => v[e.dataset.k] = e.value); formCb(v); }
function closeSheet(pop) { const n = depth, was = $('#sheet').classList.contains('on'), f = F; F = null; depth = 0; $('#sheet').classList.remove('on', 'calc', 'ask'); $('#sheetBody').innerHTML = ''; tint(); if (was && !pop && history.state?.sheet) { popSkip++; history.go(-n); } if (was && f && !f.done) draftClosed(f); }
const curOpts = () => [...new Set([BASE, 'USD', ...S.settings.curs, ...S.accounts.map(a => a.cur), 'ETH', 'BTC', 'USDT'])].map(c => [c, c]);
const accOpts = keep => live(S.accounts).filter(a => !a.h || a.id === keep).sort(byOrder).map(a => [a.id, a.name]);
function catOpts(type, keep) { const all = live(S.cats).filter(c => c.type === type && (!c.h || c.id === keep || catMap.get(keep)?.parent === c.id)), out = []; for (const p of all.filter(c => !c.parent || !catMap.has(c.parent)).sort(byOrder)) { out.push([p.id, p.name]); for (const c of all.filter(c => c.parent === p.id).sort(byOrder)) out.push([c.id, '   ' + p.name + ' / ' + c.name]); } return out; }

function editAcc(id) {
  const a = id && accMap.get(id), bal = a ? balances().get(id) : 0, shown = r2(bal * 1e4) / 1e4, used = a && S.tx.some(t => !t.x && (t.acc === id || t.to === id));
  form(a ? 'Счёт' : 'Новый счёт', [{ k: 'name', label: 'Название', value: a?.name || '' }, { k: 'cur', label: 'Валюта', value: a?.cur || BASE, options: used ? [[a.cur, a.cur]] : curOpts() }, { k: 'bal', label: 'Остаток сейчас', value: a ? String(shown).replace('.', ',') : '0', mode: 'decimal' },
  { k: 'pct', label: 'Вклад, % в год', value: a?.dep ? String(a.dep.pct).replace('.', ',') : '', mode: 'decimal', ph: 'если это вклад' }, ...(a?.dep ? [{ k: 'to', label: 'Закроется', type: 'date', value: a.dep.to }] : []), ...(a ? [{ k: 'h', label: 'Показывать', value: a.h ? '1' : '', options: [['', 'Да'], ['1', 'Нет, скрыть']] }] : [])], v => {
    if (!v.name.trim()) return toast('Введите название'); const nb = v.bal.trim() ? pn(v.bal) : a ? shown : 0; if (!Number.isFinite(nb)) return toast('Остаток должен быть числом');
    const pct = v.pct.trim() ? pn(v.pct) : 0; if (!(pct >= 0 && pct < 100)) return toast('Процент должен быть числом');
    const o = { name: v.name.trim(), cur: v.cur, u: Date.now() }, y = today(); if (a) o.initial = nb === shown ? a.initial || 0 : (a.initial || 0) + (nb - bal); else Object.assign(o, { initial: nb, order: S.accounts.length });
    if (pct) o.dep = { from: y, to: +y.slice(0, 4) + 1 + y.slice(4), cat: (live(S.cats).filter(c => c.type === 'inc').sort((p, q) => /депозит|вклад|процент|deposit/i.test(q.name) - /депозит|вклад|процент|deposit/i.test(p.name))[0] || {}).id || '', ...a?.dep, pct, ...(v.to ? { to: v.to } : {}) }; else if (a) delete a.dep;
    if (a && !!v.h !== !!a.h) o.h = v.h ? 1 : 0;
    if (a) Object.assign(a, o); else S.accounts.push({ id: uid(), ...o });
    save(); closeSheet(); runDep(); render(); if (CRYPTO[v.cur]) fetchRates();
  }, a && (() => { if (used) return toast('На счёте есть операции — удалить нельзя, но можно скрыть'); drop('accounts', a, a.name); }), '', (a?.dep ? 'Проценты начисляются сами в последний день месяца. ' + (f => f ? `За ${monthName(f.next.d).toLowerCase()} будет +${money(Math.round(f.next.v), a.cur)}, в конце вклада ${money(Math.round(f.end), a.cur)}. ` : '')(depForecast(a)) : '') + (used ? 'Валюту этого счёта сменить нельзя: на нём уже есть операции в ' + a.cur + '. Для другой валюты создайте новый счёт.' : ''));
}
function editCat(id, type, parent) {
  const c = id && catMap.get(id); type = c?.type || type || 'exp'; const kids = c && S.cats.some(x => !x.x && x.parent === id), top = !(c ? c.parent : parent);
  const parents = [['', '— нет, это главная —'], ...live(S.cats).filter(x => x.type === type && !x.parent && x.id !== id).sort(byOrder).map(x => [x.id, x.name])];
  form(c ? 'Категория' : top ? 'Новая категория' : 'Новая подкатегория', [{ k: 'name', label: 'Название', value: c?.name || '' }, ...(kids ? [] : [{ k: 'parent', label: 'Входит в', value: c?.parent || parent || '', options: parents }]), { k: 'ic', label: 'Значок', value: c?.ic || (c ? catIcon(c) : ''), icons: ICON_PICK }, ...(type === 'exp' && !kids ? [{ k: 'share', label: 'Считать', value: shareOf(c), options: [['', 'Мой расход'], ...allTops('inc').filter(x => !x.x).map(x => [x.id, 'Чужая доля из «' + x.name + '»'])] }] : []), ...(top ? [{ k: 'col', label: 'Цвет', value: c?.col || '', colors: HUES }] : []), ...(c ? [{ k: 'h', label: 'Показывать', value: c.h ? '1' : '', options: [['', 'Да'], ['1', 'Нет, скрыть']] }] : [])], v => {
    if (!v.name.trim()) return toast('Введите название');
    const o = { name: v.name.trim(), u: Date.now() }; if (!kids) o.parent = v.parent || null; if (v.ic && (!c || v.ic !== catIcon(c))) o.ic = v.ic; if (v.col) o.col = v.col; if (c && !!v.h !== !!c.h) o.h = v.h ? 1 : 0; if (v.share !== undefined && v.share !== shareOf(c)) o.share = v.share;
    if (c) Object.assign(c, o); else S.cats.push({ id: uid(), type, icon: '', order: 999, ...o });
    save(); closeSheet(); render();
  }, c && (() => delCat(id)));
}
// Deleting a category that has operations moves them to another one first; nothing is left without a category.
function delCat(id) {
  const c = catMap.get(id), kids = live(S.cats).filter(x => x.parent === id).length, txs = S.tx.filter(t => !t.x && t.cat === id), recs = live(S.rec).filter(r => r.cat === id);
  if (kids) return toast('Сначала удалите или перенесите подкатегории: ' + kids);
  const done = to => { const u = Date.now(), K = [...keep('tx', txs.map(t => t.id)), ...keep('rec', recs.map(r => r.id)), ...keep('rules', (S.rules || []).filter(r => r.cat === id).map(r => r.id)), ...keep('cats', [id])]; for (const o of [...txs, ...recs]) { o.cat = to; o.u = u; } for (const r of S.rules || []) if (r.cat === id) { if (to) r.cat = to; else r.x = 1; r.u = u; } c.x = 1; c.u = u; save(); closeSheet(); render(); toast('Удалено', 'Вернуть', () => undo(K, 'Возвращено'), txs.length ? 'операций перенесено: ' + txs.length : c.name); };
  if (!txs.length && !recs.length) return done('');
  form('Удалить «' + c.name + '»', [{ k: 'to', label: 'Операции перенести в', value: c.parent || '', options: [['', 'выберите'], ...catOpts(c.type).filter(([v]) => v !== id)] }], v => v.to ? done(v.to) : toast('Выберите, куда перенести'), null, '', 'В этой категории операций: ' + txs.length + (recs.length ? ', подписок: ' + recs.length : '') + '. Они не пропадут, а перейдут в выбранную категорию.', 'Перенести и удалить');
}
function editRec(id) {
  const r = id && S.rec.find(x => x.id === id);
  form(r ? r.man ? 'Регулярный платёж' : 'Подписка' : 'Новая подписка или платёж', [{ k: 'name', label: 'Название', value: r?.name || '' }, { k: 'amt', label: 'Сумма', value: r?.amt ?? '', mode: 'decimal' }, { k: 'acc', label: 'Со счёта', value: r?.acc || L.lastAcc, options: accOpts(r?.acc) }, { k: 'cat', label: 'Категория', value: r?.cat || '', options: catOpts('exp', r?.cat) },
  { k: 'man', label: 'Как платите', value: r?.man ? '1' : '', options: [['', 'Списывается само'], ['1', 'Плачу сам, напомнить']] }, { k: 'every', label: 'Повторять', value: r?.every || 'month', options: Object.entries(EVERY) }, { k: 'next', label: 'Следующий раз', type: 'date', value: r?.next || today() }, { k: 'active', label: 'Состояние', value: r && !r.active ? '0' : '1', options: [['1', 'Активна'], ['0', 'На паузе']] }], v => {
    const amt = pn(v.amt); if (!v.name.trim() || !(amt > 0) || !v.next) return toast('Заполните название, сумму и дату');
    const o = { name: v.name.trim(), amt, acc: v.acc, cat: v.cat, every: v.every, next: v.next, day: +v.next.slice(8), active: v.active === '1', u: Date.now() }; if (v.man) o.man = 1; else if (r) delete r.man;
    if (r) Object.assign(r, o); else S.rec.push({ id: uid(), ...o });
    save(); closeSheet(); runRec(); render();
  }, r && (() => drop('rec', r, r.name)), 'Удалить');
}

/* ---------- transaction sheet: calculator ---------- */
let F = null;
const OPS = /[+\-×÷]/;
// "1200+350×2" -> 1900. × and ÷ bind tighter than + and −.
function calc(expr) {
  const tok = String(expr).replace(/,/g, '.').match(/\d+\.?\d*|\.\d+|[+\-×÷]/g) || [], st = []; let op = '+';
  for (const k of tok) { if (OPS.test(k) && k.length === 1) { op = k; continue; } const n = parseFloat(k); if (op === '+') st.push(n); else if (op === '-') st.push(-n); else if (op === '×') st.push((st.pop() ?? 0) * n); else st.push(n ? (st.pop() ?? 0) / n : 0); op = '+'; }
  return Math.round(st.reduce((a, b) => a + b, 0) * 1e6) / 1e6;
}
function openTx(id, type, cat) {
  reindex(); const accs = shownAccs(); if (!accs.length) return toast('Сначала добавьте счёт');
  const t = id && S.tx.find(x => x.id === id);
  if (t && DEBT[t.t]) return editDebt(id);
  if (t) F = { id, t: t.t, acc: t.acc, cur: t.orig ? t.orig.c : accMap.get(t.acc).cur, expr: String(t.orig ? t.orig.a : t.amt).replace('.', ','), debit: t.amt, manual: !!t.orig, to: t.to || '', toAmt: t.toAmt ?? '', manualTo: true, cat: t.cat || '', trip: t.trip ? tripOf(t) : undefined, d: t.d, note: t.note || '', rep: '', pick: false, fresh: true };
  else {
    const c = cat && catMap.get(cat), tt = type || (c?.type === 'inc' ? 'i' : 'e');
    // the account this category was last paid from, else the last used one
    let a = null; if (c) { const fam = new Set([cat, ...S.cats.filter(x => x.parent === cat).map(x => x.id)]), last = sortedTx().find(x => fam.has(x.cat) && accMap.has(x.acc) && !accMap.get(x.acc).x); a = last && accMap.get(last.acc); }
    a = a || accs.find(x => x.id === L.lastAcc) || accs[0];
    F = { id: null, t: tt, acc: a.id, cur: a.cur, expr: '', debit: '', manual: false, to: (accs.find(x => x.id !== a.id) || a).id, toAmt: '', manualTo: false, cat: cat || '', d: today(), note: '', rep: '', pick: false };
  }
  F.k = uid(); F.was = sig(F); drawTx();
}
function drawPick() {
  const type = F.t === 'i' ? 'inc' : 'exp';
  $('#sheet').classList.remove('calc');
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="F.pick=F.then=false;drawTx()" aria-label="Назад">${ic('chevron-left')}</button><b>${type === 'exp' ? 'Куда потратили' : 'Откуда доход'}</b><span class="ib"></span></div>
  <div class="cg" style="margin-top:14px">${topCats(type).map(c => `<button onclick="pickCat('${c.id}')"><div class="ci cc fl" style="${catVars(c)}">${ic(catIcon(c))}</div><div class="nm">${esc(c.name)}</div></button>`).join('')}</div>`;
  sheetOpen(); fitNames(); if (depth === 1) { depth = 2; history.pushState({ sheet: 1, v: view, s: sub }, ''); }
}
function pickCat(id) { F.cat = id; F.pick = false; const kids = S.cats.some(c => !c.x && c.parent === id), then = F.then; F.then = false; if (then && !kids && saveCalc()) return; if (then && kids) toast('Выберите подкатегорию или нажмите ✓'); drawTx(); }
function drawTx() {
  if (F.pick) return drawPick();
  if (depth === 2) { depth = 1; popSkip++; history.back(); }
  const a = accMap.get(F.acc), isX = F.t === 'x', b = accMap.get(F.to), c = catMap.get(F.cat), top = topOf(c), kids = top ? kidCats(top.id) : [];
  const amount = calc(F.expr), foreign = !isX && F.cur !== a.cur, hasOp = OPS.test(F.expr.slice(1)), cs = sym(isX ? a.cur : F.cur);
  if (isX) { if (!F.manualTo) F.toAmt = amount > 0 ? r2(conv(amount, a.cur, b.cur) * (CRYPTO[b.cur] ? 1e4 : 1)) / (CRYPTO[b.cur] ? 1e4 : 1) : ''; }
  else if (foreign && !F.manual) F.debit = amount > 0 ? r2(conv(amount, F.cur, a.cur)) : '';
  const over = (js, opts, v) => `<select class="over" onchange="${js}">${opts.map(([id, n]) => `<option value="${att(id)}" ${id === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const accBox = (k, v, label) => { const x = accMap.get(v); return `<div class="fb">${ic(CRYPTO[x?.cur] ? 'currency-bitcoin' : 'wallet')}<div><small>${label}</small><b>${esc(x?.name)}</b></div>${over(`fset('${k}',this.value)`, accOpts(v), v)}</div>`; };
  const K = (k, label, cls) => `<button class="${cls || ''}" onclick="key('${k}')">${label ?? k}</button>`, pretty = F.expr.replace(/\d+(,\d*)?/g, m => { const [i, d] = m.split(','); return i.replace(/\B(?=(\d{3})+$)/g, ' ') + (d === undefined ? '' : ',' + d); });
  const curs = [...new Set([a.cur, F.cur, ...S.settings.curs])], sx = document.querySelector('#sheetBody .subs')?.scrollLeft || 0;
  const near = !isX && amount > 0 ? F.cur !== MAINC() ? MAINC() : F.cur !== BASE ? BASE : '' : '', side = foreign ? ['debit', F.t === 'i' ? 'Зачислится' : 'Спишется', F.debit, a.cur] : isX ? ['toAmt', 'Поступит', F.toAmt, b.cur] : null;
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="closeSheet()" aria-label="Закрыть">${ic('x')}</button><div class="seg">${[['e', 'Расход'], ['i', 'Доход'], ['x', 'Обмен']].map(([k, n]) => `<button class="${F.t === k ? 'on' : ''}" onclick="fset('t','${k}')">${n}</button>`).join('')}</div>${F.id ? `<button class="ib" onclick="delTx()" aria-label="Удалить">${ic('trash')}</button>` : '<span class="ib"></span>'}</div>
  <div class="ft">${accBox('acc', F.acc, F.t === 'i' ? 'На счёт' : 'Со счёта')}
  ${isX ? accBox('to', F.to, 'На счёт') : `<button class="fb ${top ? 'cc fl' : ''}" style="${top ? catVars(top) : ''}" onclick="F.pick=true;drawTx()">${ic(top ? catIcon(top) : 'category')}<div><small>${F.t === 'i' ? 'Источник' : shareOf(c) ? 'Доля, не расход' : 'Категория'}</small><b>${top ? esc(top.name) : 'Выбрать'}</b></div></button>`}</div>
  ${kids.length ? `<div class="scroll subs">${kids.map(k => `<button class="pill ln2 ${F.cat === k.id ? 'on' : ''}" onclick="F.cat=F.cat==='${k.id}'?'${top.id}':'${k.id}';drawTx()">${isLogo(catIcon(k)) ? ic(catIcon(k)) + ' ' : ''}${esc(k.name)}</button>`).join('')}</div>` : ''}
  <div class="am"><div class="g" style="font-size:${F.expr.length > 12 ? 30 : 52}px">${esc(pretty.slice(0, -1))}<x-l>${esc(pretty.slice(-1) || '0')}</x-l> <span class="mut" style="font-size:24px">${cs}</span></div>
  <div class="eq">${hasOp ? `= ${num(amount, F.cur)} ${cs}` : ''}</div>
  <div class="eq">${side ? `<button class="pill" onclick="editSide('${side[0]}')">${side[1]} ${side[2] === '' ? '—' : num(side[2], side[3])} ${sym(side[3])} ${ic('pencil')}</button>` : near ? '≈ ' + num(Math.round(conv(amount, F.cur, near)), near) + ' ' + sym(near) : ''}</div>${catBarNow(top, amount)}</div>
  ${F.noteOn || F.note ? `<input class="search" id="fNote" value="${att(F.note)}" placeholder="Что, где, для кого" oninput="F.note=this.value" onkeydown="if(event.key==='Enter')this.blur()">` : ''}
  <div class="chips fx">${dateBox(F.d, 'if(this.value)F.d=this.value;drawTx()')}${F.noteOn || F.note ? '' : `<button class="pill ln2" onclick="F.noteOn=true;drawTx();document.querySelector('#fNote').focus()">${ic('pencil')} Заметка</button>`}${!F.id && F.t === 'e' ? `<span class="pill ln2" style="position:relative">${ic('repeat')} ${F.rep ? EVERY[F.rep] : 'Повтор'}${over('F.rep=this.value;drawTx()', [['', 'Не повторять'], ...Object.entries(EVERY)], F.rep)}</span>` : ''}${tripChip(over)}</div>
  <div class="kp">${K('÷', null, 'op')}${K('7')}${K('8')}${K('9')}${K('bs', ic('backspace'), 'op')}
  ${K('×', null, 'op')}${K('4')}${K('5')}${K('6')}${isX ? '<span></span>' : `<span class="cu">${cs}${ic('chevron-down')}${over('setCur(this.value)', curs.map(x => [x, sym(x) === x ? x : x + ' · ' + sym(x)]), F.cur)}</span>`}
  ${K('-', '−', 'op')}${K('1')}${K('2')}${K('3')}${K('ok', ic('check'), 'ok')}
  ${K('+', null, 'op')}${K('0', null, 'zero')}${K(',')}</div>`;
  $('#sheet').classList.remove('ask'); $('#sheet').classList.add('calc'); sheetOpen(); if (F.pop && !calm()) anim($('#sheetBody x-l'), [{ transform: 'translateY(45%) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], 170); F.pop = false; const s = $('#sheetBody .subs'); if (s) { s.scrollLeft = sx; const on = s.querySelector('.on'); if (on) { const p = s.getBoundingClientRect(), q = on.getBoundingClientRect(); if (q.left < p.left || q.right > p.right) s.scrollLeft += q.left - p.left - 24; } }
}
// The chip with the plane: the trip chosen by hand, or the one the app finds by the category and the date.
const tripNow = () => F.trip ?? tripAuto({ t: 'e', cat: F.cat, d: F.d });
function tripChip(over) {
  const l = trips(); if (F.t !== 'e' || !l.length) return ''; const id = tripNow(), p = l.find(x => x.id === id);
  return `<span class="pill ln2 trc" style="position:relative" aria-label="Поездка">${ic('plane')}${p ? ' ' + esc(p.n) : ''}${over('F.trip=this.value;drawTx()', [['', 'Не из поездки'], ...l.map(x => [x.id, x.n])], p ? id : '')}</span>`;
}
function key(k) {
  let e = F.expr; if (k === 'ok') return saveCalc(); if (k !== 'bs' && !/^[0-9,+\-×÷]$/.test(k)) return;
  if (F.fresh && /^[0-9,]$/.test(k)) e = ''; // an existing amount is replaced by the first digit, not continued
  F.fresh = false;
  if (k === 'bs') e = e.slice(0, -1);
  else if (OPS.test(k)) { if (!e) return; e = OPS.test(e.slice(-1)) ? e.slice(0, -1) + k : e + k; }
  else if (k === ',') { const last = e.split(OPS).pop(); if (last.includes(',')) return; e += last ? ',' : '0,'; }
  else if (e.length < 24) e = /(^|[+\-×÷])0$/.test(e) ? e.slice(0, -1) + k : e + k;
  F.expr = e; F.manual = F.manualTo = false; F.pop = /^[0-9,]$/.test(k); drawTx();
}
function setCur(c) { F.cur = c; F.manual = false; drawTx(); }
function editSide(k) { const v = prompt(k === 'toAmt' ? 'Сколько поступит на счёт' : 'Сколько спишется со счёта', String(F[k]).replace('.', ',')); if (v == null) return; const n = pn(v); if (!(n > 0)) return toast('Введите сумму'); F[k] = n; if (k === 'toAmt') F.manualTo = true; else F.manual = true; drawTx(); }
function saveCalc() { // true when the operation is saved
  const n = calc(F.expr); if (!(n > 0)) { toast('Введите сумму'); return false; }
  if (F.t !== 'x' && !F.cat) { F.pick = F.then = true; drawTx(); return false; }
  F.amount = n; return saveTx();
}
function fset(k, v) {
  if (k === 'acc') { const was = accMap.get(F.acc).cur; F.acc = v; if (F.cur === was || F.t === 'x') F.cur = accMap.get(v).cur; F.manual = F.manualTo = false; }
  else if (k === 't') { F.t = v; F.cat = ''; if (v === 'x') F.cur = accMap.get(F.acc).cur; F.manual = F.manualTo = false; }
  else { F[k] = v; if (k === 'to') F.manualTo = false; }
  drawTx();
}
addEventListener('keydown', e => { // desktop: type the amount on the keyboard
  if (!F || !$('#sheet').classList.contains('on') || !document.querySelector('.kp') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const m = { '*': '×', '/': '÷', '.': ',', Enter: 'ok', Backspace: 'bs' }, k = m[e.key] || e.key;
  if (/^[0-9,+\-×÷]$/.test(k) || k === 'ok' || k === 'bs') { e.preventDefault(); key(k); }
});
function saveTx() {
  const no = m => { toast(m); return false; }, a = accMap.get(F.acc), amount = pn(F.amount); if (!(amount > 0)) return no('Введите сумму'); if (!F.d) return no('Укажите дату');
  const old = F.id && S.tx.find(x => x.id === F.id), t = old || { id: uid(), ts: Date.now() }; // looked up again: a sync may have replaced the record meanwhile
  const K = [...keep('tx', [t.id]), ...keep('rec', S.rec.filter(r => r.man && !r.x).map(r => r.id))], was = K[0][2];
  if (F.t === 'x') {
    const ta = pn(F.toAmt); if (F.to === F.acc) return no('Выберите другой счёт'); if (!(ta > 0)) return no('Введите сумму поступления');
    Object.assign(t, { t: 'x', acc: F.acc, amt: amount, to: F.to, toAmt: ta }); delete t.cat; delete t.k; delete t.orig;
  } else {
    if (!F.cat) return no('Выберите категорию');
    const foreign = F.cur !== a.cur, amt = foreign ? pn(F.debit) : amount; if (!(amt > 0)) return no('Введите сумму списания');
    const same = old && old.amt === amt && old.acc === F.acc && old.k != null;
    Object.assign(t, { t: F.t, acc: F.acc, amt, cat: F.cat, k: same ? old.k : r2(conv(amt, a.cur, BASE)) }); delete t.to; delete t.toAmt;
    if (foreign) t.orig = { a: amount, c: F.cur }; else delete t.orig;
  }
  t.d = F.d; t.note = F.note.trim(); if (F.t !== 'e') delete t.trip; else if (F.trip !== undefined) { if (F.trip === tripAuto(t)) delete t.trip; else t.trip = F.trip || '-'; } t.u = Date.now(); if (!old) { S.tx.push(t); month = t.d.slice(0, 7); }
  if (F.rep && !old && F.t === 'e') K.push(['rec', S.rec[S.rec.push({ id: uid(), name: t.note || catName(t.cat), acc: t.acc, amt: t.amt, cat: t.cat, every: F.rep, day: +t.d.slice(8), next: nextDate(t.d, F.rep, +t.d.slice(8)), active: true, u: Date.now() }) - 1].id, null]);
  L.lastAcc = F.acc; F.done = true; if (L.draft?.f.k === F.k) delete L.draft; saveL(); save(); const rep = F.rep; render(); if (was && offerSame(was, t, K)) { F = null; return true; }
  closeSheet(); toast(rep ? 'Записано с повтором' : old ? 'Сохранено' : 'Записано', 'Отменить', () => undo(K, 'Отменено'), opLine(t)); return true;
}
function delTx() { const t = S.tx.find(x => x.id === F.id); if (t) drop('tx', t, opLine(t)); }

/* ---------- file import / export ---------- */
function pickFile() { $('#file').value = ''; $('#file').click(); }
$('#file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (d.format !== 'budget-v1') throw new Error('это не файл приложения'); const n = merge(d); runRec(); save(); view = 'home'; render(); toast('Загружено записей: ' + n); fetchRates(); }
  catch (err) { toast('Не удалось прочитать файл: ' + err.message); }
};
function exportFile() {
  const blob = new Blob([JSON.stringify({ format: 'budget-v1', exported: Date.now(), accounts: S.accounts, cats: S.cats, tx: S.tx, rec: S.rec, rules: S.rules || [], settings: S.settings })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'budget-backup-' + today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- security: code + fingerprint ---------- */
const b64 = u8 => btoa(String.fromCharCode(...u8)), b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function hashPin(pin, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64d(salt), iterations: 150000, hash: 'SHA-256' }, k, 256))); }
function vSec() {
  const on = '<span class="pos">вкл</span>';
  return `<div class="nrw"><div class="r">${bk('more')}<b>Защита</b><span class="ib"></span></div>
  <div class="card" style="margin:14px 0;padding:4px 18px">
  ${setRow('hash', 'Код для входа', 'цифры или пароль, от 4 символов', 'togglePin()', L.pin ? on : 'выкл')}
  ${setRow('fingerprint', 'Отпечаток / Windows Hello', 'быстрый вход вместо кода', 'toggleBio()', L.bio ? on : 'выкл')}
  ${setRow('clock', 'Блокировать', 'когда приложение свёрнуто', 'cycleLock()', L.lockMin ? 'через ' + L.lockMin + ' мин' : 'сразу')}
  ${setRow('eye-off', 'Скрывать суммы', 'показывать ••• вместо цифр', "L.hide=!L.hide;saveL();render()", L.hide ? on : 'выкл')}</div>
  <small class="mut">Настройки защиты действуют только на этом устройстве.</small></div>`;
}
function togglePin() {
  if (L.pin) return form('Отключить код', [{ k: 'p', label: 'Текущий код', type: 'password' }], async v => { if (await hashPin(v.p, L.pin.s) !== L.pin.h) return toast('Неверный код'); L.pin = null; L.bio = null; saveL(); closeSheet(); render(); });
  form('Новый код', [{ k: 'p', label: 'Код', type: 'password' }, { k: 'q', label: 'Ещё раз', type: 'password' }], async v => { if (v.p.length < 4) return toast('Минимум 4 символа'); if (v.p !== v.q) return toast('Коды не совпадают'); const s = b64(rnd(16)); L.pin = { s, h: await hashPin(v.p, s) }; saveL(); closeSheet(); render(); toast('Код включён'); });
}
async function toggleBio() {
  if (L.bio) { L.bio = null; saveL(); return render(); }
  if (!L.pin) return toast('Сначала включите код');
  if (!window.PublicKeyCredential) return toast('На этом устройстве недоступно');
  try { const c = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'T-Money' }, user: { id: rnd(16), name: 'owner', displayName: 'Владелец' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } }); L.bio = b64(new Uint8Array(c.rawId)); saveL(); render(); toast('Быстрый вход включён'); }
  catch (e) { toast('Не получилось: ' + (e.message || e.name)); }
}
function cycleLock() { const o = [0, 1, 5, 15]; L.lockMin = o[(o.indexOf(L.lockMin) + 1) % o.length]; saveL(); render(); }
function lock() {
  if (!L.pin) return;
  $('#lock').innerHTML = `<div style="max-width:320px;margin:90px auto 0;text-align:center"><div style="font-size:44px">${ic('lock')}</div><div class="h" style="margin:10px 0 4px">T-Money</div><div class="mut">Введите код</div>
  <input id="pinIn" type="password" class="amt" style="font-size:30px;letter-spacing:.3em" autocomplete="off" onkeydown="if(event.key==='Enter')tryPin()"><button class="btn" onclick="tryPin()">Войти</button>${L.bio ? `<button class="btn sec" onclick="bioUnlock()">${ic('fingerprint')} Войти по отпечатку</button>` : ''}</div>`;
  $('#lock').classList.add('on'); if (L.bio) setTimeout(() => { if (!document.hidden) bioUnlock(true); }, 300); else setTimeout(() => $('#pinIn')?.focus(), 50);
}
async function tryPin() {
  const wait = Math.ceil(((L.badTill || 0) - Date.now()) / 1000); if (wait > 0) return toast('Слишком много попыток. Подождите ' + wait + ' с');
  const v = $('#pinIn').value; if (await hashPin(v, L.pin.s) === L.pin.h) { L.bad = L.badTill = 0; saveL(); return unlock(); }
  L.bad = (L.bad || 0) + 1; if (L.bad >= 5) L.badTill = Date.now() + Math.min(900, 30 * 2 ** (L.bad - 5)) * 1000; saveL(); if ($('#pinIn')) $('#pinIn').value = ''; toast('Неверный код');
}
let bioBusy = false;
async function bioUnlock(quiet) { if (bioBusy) return; bioBusy = true; try { await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: b64d(L.bio) }], userVerification: 'required', timeout: 60000 } }); unlock(); } catch (e) { if (!quiet) toast('Не получилось — введите код'); } bioBusy = false; }
function unlock() { $('#lock').classList.remove('on'); $('#lock').innerHTML = ''; }
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = bioBusy || syncing ? 0 : Date.now(); flush(); if (L.dirty && tokOk()) syncNow(false); } // the fingerprint and Google windows hide the app too; that is not leaving it
  else { if (L.pin && hiddenAt && Date.now() - hiddenAt >= L.lockMin * 60000) lock(); runRec(); remind(); if (tokOk()) syncNow(false); swReg?.update().catch(() => { }); }
});

/* ---------- Google Drive sync ---------- */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata', GFILE = 'budget-data.json', G_CLIENT = '161836127475-o47627ber83m7ut06g9q6ur2rp63v9s4.apps.googleusercontent.com';
let gTok = null, gExp = 0, syncing = false, syncT = 0, syncMsg = '';
function vSync() {
  return `<div class="r">${bk('more')}<b>Google Drive</b><span class="ib"></span></div>
  <div class="card" style="margin-top:14px;padding:16px 14px"><div class="r" style="justify-content:flex-start;gap:12px"><span class="${syncState()[2]}" style="font-size:28px">${ic(syncState()[0])}</span><div><b>${syncState()[3]}</b><small class="mut" style="display:block">${L.lastSync ? 'Последний раз: ' + when(L.lastSync) + (L.gHint ? '<br>Аккаунт: ' + esc(L.gHint) : '') : 'Данные есть только на этом устройстве'}</small></div></div></div>
  <button class="btn" onclick="syncNow(true)">${L.lastSync ? 'Синхронизировать сейчас' : 'Войти в Google и синхронизировать'}</button>
  ${syncMsg ? `<p class="mut">${esc(syncMsg)}</p>` : ''}
  ${L.lastSync ? `<div class="card" style="margin:14px 0;padding:2px 18px">${setRow('refresh', 'Синхронизировать при открытии', 'с первого нажатия, раз в час', 'L.noAuto=!L.noAuto;saveL();render()', L.noAuto ? 'выкл' : '<span class="pos">вкл</span>')}</div>` : ''}
  <small class="mut" style="display:block;margin-top:12px">Google даёт приложению доступ на один час, потом его надо обновить нажатием. Поэтому при первом нажатии после открытия на секунду появляется окно Google и само закрывается. Дальше в течение часа всё уходит само.<br><br>Данные лежат в скрытой папке этого приложения на вашем Google Drive. На телефоне и на компьютере входите в один и тот же аккаунт.</small>`;
}
// [icon, short text, colour class, full text]
function syncState() {
  if (syncing) return ['refresh', 'отправляю', 'mut', 'Идёт синхронизация'];
  if (!L.lastSync) return ['cloud-off', 'нет копии', 'warn', 'Google Drive не подключён'];
  if (L.dirty) return ['cloud-up', 'не отправлено', 'warn', 'Есть записи, которых ещё нет в Google Drive'];
  if (Date.now() - L.lastSync > 864e5) return ['cloud', 'давно', 'warn', 'Давно не синхронизировалось'];
  return ['cloud-check', 'сохранено', 'pos', 'Всё сохранено в Google Drive'];
}
function when(ts) { const d = new Date(ts); return dl(iso(d)).toLowerCase() + ' в ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function tapCloud() { if (L.lastSync) syncNow(true); else go('sync'); }
let gisP = null;
function loadGis() { if (window.google?.accounts?.oauth2) return Promise.resolve(); return gisP = gisP || new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => { gisP = null; s.remove(); rej(new Error('нет связи с Google')); }; document.head.appendChild(s); }); }
const tokOk = () => !!gTok && Date.now() < gExp - 60000;
async function gToken(interactive) {
  if (tokOk()) return gTok;
  if (!interactive) throw new Error('нужен вход в Google');
  await loadGis();
  return new Promise((res, rej) => {
    setTimeout(() => rej(new Error('Google не ответил')), 120000);
    google.accounts.oauth2.initTokenClient({ client_id: L.gClientId || G_CLIENT, scope: SCOPE, login_hint: L.gHint || undefined, callback: r => { if (r.access_token) { gTok = r.access_token; gExp = Date.now() + (r.expires_in || 3600) * 1000; L.tok = { t: gTok, e: gExp }; saveL(); res(gTok); } else rej(new Error(r.error || 'вход отменён')); }, error_callback: e => rej(new Error(e.type === 'popup_failed_to_open' ? 'браузер не дал открыть окно Google' : e.type === 'popup_closed' ? 'окно Google закрыто' : e.message || 'вход отменён')) }).requestAccessToken({ prompt: '' });
  });
}
async function gFetch(url, opt = {}) { const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + gTok, ...(opt.headers || {}) } }); if (r.status === 401) { gTok = null; L.tok = null; saveL(); throw new Error('вход в Google устарел, нажмите ещё раз'); } if (!r.ok) throw new Error('Google Drive ответил ' + r.status); return r; }
async function syncNow(interactive, quiet) {
  if (syncing) return; syncing = true; syncMsg = ''; soft();
  try {
    await gToken(interactive);
    if (!L.gHint) try { L.gHint = (await (await gFetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).json()).user?.emailAddress || ''; } catch (e) { if (!gTok) throw e; }
    const list = await (await gFetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id)&q=${encodeURIComponent(`name='${GFILE}'`)}`)).json();
    const id = list.files?.[0]?.id; let got = 0;
    if (id) { got = merge(await (await gFetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).json()); runRec(); }
    const mark = L.dirty || 0, body = JSON.stringify({ format: 'budget-v1', accounts: S.accounts, cats: S.cats, tx: S.tx, rec: S.rec, rules: S.rules || [], settings: S.settings });
    if (id) await gFetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    else { const fd = new FormData(); fd.append('metadata', new Blob([JSON.stringify({ name: GFILE, parents: ['appDataFolder'] })], { type: 'application/json' })); fd.append('file', new Blob([body], { type: 'application/json' })); await gFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: fd }); }
    L.lastSync = Date.now(); if ((L.dirty || 0) === mark) L.dirty = 0; saveL(); save(true); syncMsg = got ? 'Получено изменений: ' + got : ''; if (interactive && !quiet) toast('Синхронизировано' + (got ? ', изменений: ' + got : ''));
  } catch (e) { syncMsg = 'Не получилось: ' + e.message; if (interactive && !quiet) toast(syncMsg); }
  syncing = false; soft(); if (L.dirty) scheduleSync(syncMsg.startsWith('Не') ? 60000 : 4000);
}
// Redraw after a sync without moving the page or taking the focus from a field that is being filled in.
function soft() { if ($('#main').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; const y = $('#main').scrollTop; render(); $('#main').scrollTop = y; }
function scheduleSync(ms) { clearTimeout(syncT); if (tokOk()) syncT = setTimeout(() => syncNow(false), ms || 4000); }
addEventListener('online', () => { if (L.dirty) scheduleSync(); });
// Google opens its window only after a tap. The first tap after opening the app (or an hour later) renews the access and syncs.
// After a refusal the next automatic try is in 10 minutes, so the window never keeps popping up.
document.addEventListener('click', e => {
  if (!L.lastSync || L.noAuto || tokOk() || syncing || !navigator.onLine || Date.now() - (L.autoTry || 0) < 6e5 || $('#lock').classList.contains('on')) return;
  if (e.target.closest?.('input,select,[onclick*="pick"],[onclick*="toggle"],[onclick*="export"]')) return; // these open windows of their own
  if (!window.google?.accounts?.oauth2) return void loadGis().catch(() => { });
  L.autoTry = Date.now(); saveL(); syncNow(true, true);
});

/* ---------- start ---------- */
const APPV = 26;
let swReg = null, newVer = 0;
// A new version is in place: reopen as soon as nothing is being typed or sent. (It used to wait for "the next start", which on a phone may not come for days.)
function takeUpdate() { if (!newVer || syncing || $('#sheet').classList.contains('on')) return; clearInterval(newVer); newVer = 0; flush().then(() => location.reload()); }
async function checkUpdate() {
  if (!swReg) return toast('Проверить сейчас нельзя, откройте приложение заново'); toast('Проверяю обновление…');
  try { await swReg.update(); } catch (e) { return toast('Нет связи, попробуйте позже'); }
  toast(swReg.installing || swReg.waiting || newVer ? 'Есть новая версия, ставлю…' : 'У вас последняя версия: ' + APPV);
}
(async function start() {
  try { Object.assign(L, JSON.parse(localStorage.getItem('budget.local') || '{}')); } catch (e) { }
  applyLook();
  try { const d = await dbGet('state'); if (d) S = Object.assign(S, d); } catch (e) { toast('Хранилище недоступно: ' + e.message); }
  if (L.tok && L.tok.e > Date.now() + 60000) { gTok = L.tok.t; gExp = L.tok.e; }
  reindex(); lock(); runRec(); await loadImp(); keepTeam(); render(); remind(); await arrive();
  $('#stmt').onchange = e => stmtFiles(e.target.files);
  if (Date.now() - (S.ratesAt || 0) > 6 * 3600e3) fetchRates();
  if (tokOk()) syncNow(false); else if (L.lastSync && !L.noAuto) loadGis().catch(() => { });
  if (S.accounts.length) navigator.storage?.persist?.().catch(() => { }); // ask the browser not to clear the data when space is low
  addEventListener('resize', () => { clearTimeout(window._r); window._r = setTimeout(() => $('#sheet').classList.contains('on') ? drawNav() : soft(), 200); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; clearInterval(newVer); newVer = setInterval(takeUpdate, 1000); takeUpdate(); });
    navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'new') e.source?.postMessage('self'); }); // this page takes the new version by itself
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => swReg = r).catch(() => { });
  }
})();

// Names under which the owner appears in bank statements: transfers to/from them are not expenses.
function editSmall() {
  const s = S.settings.small; form('Мелкие переводы', [{ k: 'max', label: 'Не спрашивать до, ' + sym(BASE), value: s ? s.max : '', mode: 'decimal', ph: 'пусто — всегда спрашивать' }, { k: 'cat', label: 'Категория', value: s?.cat || '', options: [['', 'выберите'], ...catOpts('exp', s?.cat)] }], v => {
    const n = v.max.trim() ? pn(v.max) : 0; if (!(n >= 0)) return toast('Введите сумму'); if (n && !v.cat) return toast('Выберите категорию'); setS('small', n ? { max: n, cat: v.cat } : null); closeSheet(); render();
  }, null, '', 'Если приложение не знает, что это за платёж в выписке, и он меньше этой суммы, он сразу попадёт в эту категорию.');
}
function editOwn() { form('Мои имена в выписках', [{ k: 'n', label: 'Через запятую, как пишет банк', value: (S.settings.own || []).join(', ') }], v => { setS('own', v.n.split(',').map(x => x.trim().toLowerCase()).filter(x => x.length >= 3)); closeSheet(); render(); }); }
/* ---------- debts ---------- */
// One entry per person: net[cur] > 0 means they owe me, < 0 means I owe them.
function debts() {
  const m = new Map();
  for (const t of S.tx) {
    if (t.x || !DEBT[t.t]) continue;
    const k = (t.who || '').trim().toLowerCase(), c = accMap.get(t.acc)?.cur || '?', p = m.get(k) || m.set(k, { k, name: (t.who || '').trim(), net: {}, first: t.d, last: t.d }).get(k);
    p.net[c] = r2((p.net[c] || 0) + DEBT[t.t][2] * t.amt); if (t.d > p.last) p.last = t.d; if (t.d < p.first) p.first = t.d;
  }
  return [...m.values()];
}
function debtTotals() { const mine = {}, theirs = {}; for (const p of debts()) for (const [c, v] of Object.entries(p.net)) { if (v > 0.004) mine[c] = (mine[c] || 0) + v; if (v < -0.004) theirs[c] = (theirs[c] || 0) - v; } return { mine, theirs }; }
const sums = o => Object.entries(o).map(([c, v]) => money(v, c)).join(' · ');
function debtSummary() { const { mine, theirs } = debtTotals(); return [sums(mine) && 'мне должны ' + sums(mine), sums(theirs) && 'я должен ' + sums(theirs)].filter(Boolean).join(', '); }
const netHtml = p => { const e = Object.entries(p.net).filter(([, v]) => Math.abs(v) > 0.004); return e.length ? e.map(([c, v]) => `<div class="${v > 0 ? 'pos' : 'neg'}">${v > 0 ? '' : '−'}${money(Math.abs(v), c)}</div>`).join('') : '<span class="mut">закрыт</span>'; };
const dm = d => { const [y, m, dd] = d.split('-'); return +dd + ' ' + MONTHS_OF[+m - 1] + (y === today().slice(0, 4) ? '' : ' ' + y); };
const dl = d => d === today() ? 'Сегодня' : d === iso(new Date(Date.now() - 864e5)) ? 'Вчера' : dm(d);
function vDebts() {
  const all = debts();
  if (sub) {
    const p = all.find(x => x.k === sub); if (!p) { sub = ''; return vDebts(); }
    const owes = Object.values(p.net).some(v => v > 0.004), iowe = Object.values(p.net).some(v => v < -0.004), k = att(p.k);
    const btn = (t, n, cls) => `<button class="${cls}" data-k="${k}" onclick="editDebt(null,'${t}',this.dataset.k)">${n}</button>`;
    const list = sortedTx().filter(t => DEBT[t.t] && (t.who || '').trim().toLowerCase() === p.k);
    return `<div class="nrw"><div class="hero"><div class="r">${bk('debts')}<b class="cut">${esc(p.name)}</b><span class="ib"></span></div>
    <div style="text-align:center;margin:8px 0 14px"><div class="hl">${owes ? 'Должен мне' : iowe ? 'Я должен' : 'Долгов нет'}</div><div class="g md">${netHtml(p)}</div></div>
    <div class="acts">${iowe && !owes ? btn('p', 'Вернул', 'a1') + btn('b', 'Взял ещё', '') : btn('r', 'Вернули', 'a1') + btn('l', 'Дал ещё', '')}</div></div>
    ${owes ? `<button class="btn sec" style="margin:0 0 14px" data-k="${k}" onclick="writeOff(this.dataset.k)">Списать в расходы</button>` : ''}
    <div class="card" style="padding:4px 18px">${list.map(txRow).join('')}</div></div>`;
  }
  const { mine, theirs } = debtTotals(), open = all.filter(p => Object.values(p.net).some(v => Math.abs(v) > 0.004)).sort((a, b) => a.first < b.first ? -1 : 1), closed = all.filter(p => !open.includes(p)).sort((a, b) => a.last < b.last ? 1 : -1);
  const row = p => `<button class="tx" data-k="${att(p.k)}" onclick="go('debts',this.dataset.k)">${box('user')}<div class="n">${esc(p.name)}<small>с ${dm(p.first)}${p.last !== p.first ? ' · последняя операция ' + dm(p.last) : ''}</small></div><div class="a">${netHtml(p)}</div></button>`;
  const each = o => Object.entries(o).map(([c, v]) => `<div class="g fit md">${money(v, c)}</div>`).join('') || '<div class="g md">—</div>';
  return `<div class="nrw"><div class="hero"><div class="h">Долги</div>
  <div class="two dd"><div><span class="hl">Мне должны</span><div class="pos">${each(mine)}</div></div><div><span class="hl">Я должен</span><div class="${sums(theirs) ? 'neg' : ''}">${each(theirs)}</div></div></div>
  <div class="acts"><button class="a1" onclick="editDebt(null,'l')">Дал в долг</button><button onclick="editDebt(null,'b')">Взял в долг</button></div></div>
  <div class="card" style="padding:4px 18px">${open.map(row).join('') || '<p class="mut">Открытых долгов нет.</p>'}</div>
  ${closed.length ? `<div class="day">Закрытые</div><div class="card" style="padding:4px 18px">${closed.map(row).join('')}</div>` : ''}
  <small class="mut" style="display:block;margin-top:10px">Долги меняют остаток на счёте, но не попадают ни в расходы, ни в доходы.</small></div>`;
}
// A debt that will not come back, or is paid off with a service: it becomes an expense, all at once or in parts. The balance stays as it is.
function writeOff(k) {
  const p = debts().find(x => x.k === k), e = p && Object.entries(p.net).find(([, v]) => v > 0.004); if (!e) return;
  const accs = shownAccs().filter(a => !a.dep), a = accs.find(x => x.cur === e[0]) || live(S.accounts).find(x => x.cur === e[0]) || accs[0], was = sortedTx().find(t => t.off === k && t.t === 'e');
  form('Списать: ' + p.name, [{ k: 'amt', label: 'Сколько, ' + sym(e[0]), value: String(was ? Math.min(was.amt, e[1]) : e[1]).replace('.', ','), mode: 'decimal' }, { k: 'cat', label: 'Категория', value: was?.cat || '', options: [['', 'выберите'], ...catOpts('exp', was?.cat)] }, { k: 'd', label: 'Дата', type: 'date', value: today() }, { k: 'note', label: 'Заметка', value: was ? was.note : p.name, ph: 'за что' }], v => {
    const n = pn(v.amt), u = Date.now(); if (!(n > 0)) return toast('Введите сумму'); if (n > e[1] + 0.004) return toast('Это больше, чем осталось: ' + money(e[1], e[0])); if (!v.cat) return toast('Выберите категорию'); if (!v.d) return toast('Укажите дату');
    const o = { d: v.d, ts: u, acc: a.id, amt: n, k: r2(conv(n, a.cur, BASE)), off: k, u };
    S.tx.push({ id: uid(), t: 'r', who: p.name, note: 'Списано в расходы', ...o }, { id: uid(), t: 'e', cat: v.cat, note: v.note.trim(), ...o }); save(); closeSheet(); render(); toast('Списано');
  }, null, '', 'Долг станет меньше на эту сумму, а она запишется как расход. Деньги на счёте не изменятся.', 'Списать');
}
function editDebt(id, type, who) {
  reindex(); const t = id && S.tx.find(x => x.id === id), accs = shownAccs(); if (!accs.length) return toast('Сначала добавьте счёт');
  let acc = t?.acc || (accs.find(a => a.id === L.lastAcc) || accs[0]).id, amt = t?.amt ?? '';
  if (!t && who && (type === 'r' || type === 'p')) { // settling: offer the whole remaining amount
    const p = debts().find(x => x.k === who), e = p && Object.entries(p.net).find(([, v]) => type === 'r' ? v > 0.004 : v < -0.004);
    if (e) { amt = Math.abs(e[1]); acc = (accs.find(a => a.cur === e[0]) || accs[0]).id; }
  }
  const name = t?.who || (who && debts().find(x => x.k === who)?.name) || '';
  form(t ? 'Долг' : DEBT[type || 'l'][0], [{ k: 't', label: 'Что произошло', value: t?.t || type || 'l', options: Object.entries(DEBT).map(([k, v]) => [k, v[0]]) }, { k: 'who', label: 'Кто', value: name, ph: 'имя человека' }, { k: 'amt', label: 'Сумма', value: amt, mode: 'decimal' },
  { k: 'acc', label: 'Счёт', value: acc, options: accOpts(acc) }, { k: 'd', label: 'Дата', type: 'date', value: t?.d || today() }, { k: 'note', label: 'Заметка', value: t?.note || '', ph: 'на что, до какого числа' }], v => {
    const a = accMap.get(v.acc), n = pn(v.amt); if (!v.who.trim()) return toast('Укажите, кто'); if (!(n > 0)) return toast('Введите сумму'); if (!v.d) return toast('Укажите дату');
    const o = { t: v.t, who: v.who.trim(), acc: v.acc, amt: n, k: r2(conv(n, a.cur, BASE)), d: v.d, note: v.note.trim(), u: Date.now() };
    if (t) { Object.assign(t, o); delete t.cat; } else S.tx.push({ id: uid(), ts: Date.now(), ...o });
    L.lastAcc = v.acc; saveL(); save(); closeSheet(); if (view !== 'debts') view = 'debts'; sub = o.who.toLowerCase(); render(); toast('Сохранено');
  }, t && (() => drop('tx', t, opLine(t))));
}
