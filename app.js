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
function flush() { if (!savePend) return Promise.resolve(); clearTimeout(saveT); savePend = false; return dbSet('state', S).catch(e => toast('Не удалось сохранить: ' + e.message)); }
// L.dirty = time of the last change that Google Drive does not have yet.
function save(noSync) { savePend = true; clearTimeout(saveT); saveT = setTimeout(flush, 30); if (!noSync) { L.dirty = Date.now(); saveL(); scheduleSync(); } }
addEventListener('pagehide', flush);
function saveL() { localStorage.setItem('budget.local', JSON.stringify(L)); }
let COL = new Map();
function reindex() { accMap = new Map(S.accounts.map(a => [a.id, a])); catMap = new Map(S.cats.map(c => [c.id, c])); COL = new Map(['exp', 'inc'].flatMap(ty => [...assignColors(allTops(ty), catIcon)])); countUse(); }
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
  if (!c) return 'dots'; if (c.ic && ICON[c.ic]) return c.ic;
  const w = ICON_WORDS.find(([re]) => re.test(c.name)); if (w) return w[1];
  const p = c.parent && catMap.get(c.parent); return p ? catIcon(p) : ICON_EMOJI[c.icon] || 'dots';
}
const catColor = c => COL.get(topOf(c)?.id) || '#74747c';
const dim = col => `background:color-mix(in srgb,${col} 24%,#000);color:color-mix(in srgb,${col} 55%,#fff)`;
const catBox = c => `<div class="i" style="${dim(catColor(c))}">${ic(catIcon(c))}</div>`;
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
const mv = v => money(Math.round(v), MAINC());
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
    if (r.x || !r.active) continue;
    for (let i = 0; i < 80 && r.next <= now; i++) {
      const id = r.id + ':' + r.next, a = accMap.get(r.acc);
      // Every device writes the same record by itself. Its time is the charge date, not "now", so that a later edit, deletion or price change made on another device always wins.
      if (!ids.has(id) && a) { S.tx.push({ id, t: 'e', d: r.next, ts: Date.parse(r.next), acc: r.acc, amt: r.amt, cat: r.cat, k: r2(conv(r.amt, a.cur, BASE)), note: r.name, rid: r.id, u: Date.parse(r.next) }); n++; }
      r.next = nextDate(r.next, r.every, r.day); moved = true;
    }
  }
  if (n) { save(); toast('Записано подписок: ' + n); } else if (moved) save(true);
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
let toastT = 0;
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 2600); }
// Screens and sheets are history entries, so the phone's Back button steps back instead of leaving the app.
let popSkip = 0, depth = 0; // depth: history entries of the open sheet (1 = the sheet, 2 = the category picker inside it)
function clearFilters() { search = ''; fAcc = ''; fil = null; }
function go(v, s, keep) { if (v === 'ops' && !keep) clearFilters(); const ch = v !== view || (s || '') !== sub; view = v; sub = s || ''; if (ch) history.pushState({ v: view, s: sub }, ''); render(); $('#main').scrollTop = 0; }
function back(v) { if (history.state?.v) history.back(); else go(v); }
const bk = v => `<button class="ib" onclick="back('${v}')" aria-label="Назад">${ic('chevron-left')}</button>`;
// Opens «Операции» with exactly these records (from «Команда» and «Обзор»).
function showList(i) { const [label, ids] = LISTS[i]; clearFilters(); fil = { label, ids: new Set(ids) }; go('ops', '', true); }
function sheetOpen() { const el = $('#sheet'); if (!el.classList.contains('on')) { el.classList.add('on'); depth = 1; history.pushState({ sheet: 1, v: view, s: sub }, ''); } }
addEventListener('popstate', e => {
  if (popSkip > 0) { popSkip--; return; }
  if ($('#sheet').classList.contains('on')) {
    if (depth === 2) { depth = 1; F.pick = F.then = false; return drawTx(); } // Back in the category picker returns to the amount
    return closeSheet(true);
  }
  const st = e.state || {}; view = st.v || 'home'; sub = st.s || ''; if (view === 'imp' && !IMP) view = 'home'; render();
});
function drawNav() {
  const items = [['accs', 'wallet', 'Счета'], ['home', 'chart-donut', 'Категории'], ['ops', 'receipt', 'Операции'], ['debts', 'heart-handshake', 'Долги'], ['rep', 'chart-bar', 'Обзор'], ['team', 'users-group', 'Команда', 1], ['subs', 'repeat', 'Подписки', 1], ['more', 'dots', 'Ещё', 1]];
  const phone = innerWidth < 900, cur = { cats: 'more', cat: 'more', curs: 'more', sec: 'more', sync: 'more', imp: 'home', real: 'accs', team: phone ? 'rep' : 'team' }[view] || view;
  $('#nav').innerHTML = '<div class="brand"><img src="icon.svg" width="26" height="26" alt="">T-Money</div><button class="fabb desk" onclick="openTx()">' + ic('plus') + 'Добавить</button>' + items.map(([v, i, n, desk]) =>
    `<button class="${desk ? 'desk ' : ''}${cur === v ? 'on' : ''}" onclick="go('${v}')"><b>${ic(i)}</b>${n}</button>`).join('');
}
function render() {
  reindex(); drawNav(); LISTS = [];
  const empty = !live(S.accounts).length;
  $('#main').innerHTML = empty && view !== 'sync' ? vWelcome() : ({ home: vHome, ops: vOps, rep: vRep, subs: vSubs, accs: vAccs, more: vMore, cats: vCats, cat: vCat, curs: vCurs, sec: vSec, sync: vSync, imp: vImp, debts: vDebts, team: vTeam, real: vReal })[view]();
  fitNames();
}
// A name in the grid of circles takes up to two lines. A word that is still too wide for its column gets smaller letters.
function fitNames() { for (const e of document.querySelectorAll('.cg .nm')) { e.classList.remove('s', 'xs'); if (e.scrollWidth > e.clientWidth + 1) { e.classList.add('s'); if (e.scrollWidth > e.clientWidth + 1) e.classList.add('xs'); } } }
function txRow(t) {
  const a = accMap.get(t.acc), c = catMap.get(t.cat);
  if (DEBT[t.t]) return `<button class="tx" onclick="editDebt('${t.id}')">${box('heart-handshake')}<div class="n">${DEBT[t.t][0]}: ${esc(t.who)}<small>${esc([t.note, a?.name].filter(Boolean).join(' · '))}</small></div><div class="a ${DEBT[t.t][1] > 0 ? 'pos' : ''}">${DEBT[t.t][1] > 0 ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
  if (t.t === 'x') { const b = accMap.get(t.to); return `<button class="tx" onclick="openTx('${t.id}')">${box('arrows-exchange')}<div class="n">${esc(a?.name)} → ${esc(b?.name)}<small>${esc(t.note || 'Обмен')}</small></div><div class="a">${money(t.amt, a?.cur)}<small>${money(t.toAmt, b?.cur)}</small></div></button>`; }
  const subl = [t.orig ? num(t.orig.a, t.orig.c) + ' ' + sym(t.orig.c) : '', t.note, a?.name, t.rid || t.sid ? 'подписка' : ''].filter(Boolean).join(' · ');
  return `<button class="tx" onclick="openTx('${t.id}')">${catBox(c)}<div class="n">${esc(catName(t.cat))}<small>${esc(subl)}</small></div><div class="a ${t.t === 'i' ? 'pos' : ''}">${t.t === 'i' ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
}
let teamYear = true;
const yearMode = () => (repYear && view === 'rep') || (teamYear && view === 'team');
function monthNav() { const [y, m] = month.split('-').map(Number); return `<div class="r mn"><button class="ib" onclick="shiftMonth(-1)" aria-label="Назад">${ic('chevron-left')}</button><b>${yearMode() ? y : MONTHS[m - 1] + ' ' + y}</b><button class="ib" onclick="shiftMonth(1)" aria-label="Вперёд">${ic('chevron-right')}</button></div>`; }
function shiftMonth(n) { const [y, m] = month.split('-').map(Number); const d = yearMode() ? new Date(y + n, m - 1, 1) : new Date(y, m - 1 + n, 1); month = iso(d).slice(0, 7); render(); slideIn(n); }
// The new month slides in from the side it came from.
function slideIn(n) {
  const mn = $('#main .mn'); if (!mn || !mn.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = []; for (let e = mn.nextElementSibling; e; e = e.nextElementSibling) els.push(e);
  if (mn.parentElement !== $('#main')) for (let e = mn.parentElement.nextElementSibling; e; e = e.nextElementSibling) if (!e.classList.contains('fab')) els.push(e);
  for (const e of els) e.animate([{ transform: `translateX(${n > 0 ? 36 : -36}px)`, opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'ease-out' });
}
// A swipe left opens the next month, a swipe right the previous one, on every screen that has the month switch.
// It must be quick and clearly horizontal, and start away from the screen edges: those belong to the phone's own Back gesture.
let swipeAt = null;
const sideScroll = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 8 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true; return false; };
addEventListener('touchstart', e => {
  const t = e.touches[0], el = e.target;
  swipeAt = e.touches.length === 1 && $('#main').contains(el) && $('#main .mn') && !$('#sheet').classList.contains('on') && !$('#lock').classList.contains('on')
    && t.clientX > 24 && t.clientX < innerWidth - 24 && !el.closest('input,select,textarea') && !sideScroll(el) ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
}, { passive: true });
addEventListener('touchmove', e => { if (e.touches.length > 1) swipeAt = null; }, { passive: true });
addEventListener('touchcancel', () => { swipeAt = null; }, { passive: true });
addEventListener('touchend', e => {
  const s = swipeAt; swipeAt = null; if (!s) return;
  const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
  if (Math.abs(dx) >= 60 && Math.abs(dx) > 1.8 * Math.abs(dy) && Date.now() - s.t < 800 && $('#main .mn')) shiftMonth(dx < 0 ? 1 : -1);
}, { passive: true });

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
// Main screen: every category as a circle around the month's donut. Tap a circle to enter an amount.
let showAll = false;
function monthStats(type, pre) {
  const tot = new Map(); let sum = 0;
  for (const t of S.tx) { if (t.x || t.t !== type || !t.d.startsWith(pre)) continue; const c = catMap.get(t.cat), p = c?.parent && catMap.has(c.parent) ? c.parent : t.cat, v = val(t); tot.set(p, (tot.get(p) || 0) + v); sum += v; }
  return { tot, sum };
}
//@ line const catColor = c => c?.color
function vHome() {
  const bal = balances(), M = MAINC(), total = live(S.accounts).reduce((s, a) => s + conv(bal.get(a.id) || 0, a.cur, M), 0);
  const type = repType === 'i' ? 'i' : 'e', { tot, sum } = monthStats(type, month), other = monthStats(type === 'e' ? 'i' : 'e', month).sum;
  const since = iso(new Date(Date.now() - 200 * 864e5)), used = new Set();
  for (const t of S.tx) if (!t.x && t.d >= since && t.cat) used.add(topOf(catMap.get(t.cat))?.id);
  // 11 categories and «Ещё» fill the grid around the circle. What has spending this month is never hidden; then come the ones in use.
  const ty = type === 'e' ? 'exp' : 'inc', tops = [...topCats(ty), ...allTops(ty).filter(c => c.h && tot.has(c.id))], N = 11, rank = c => tot.has(c.id) ? 0 : used.has(c.id) ? 1 : 2;
  const pick = new Set(tops.slice().sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(N, tops.filter(c => tot.has(c.id)).length)).map(c => c.id));
  const shown = showAll || tops.length <= N + 1 ? tops : tops.filter(c => pick.has(c.id)), more = tops.length - shown.length;
  const cell = c => { const v = tot.get(c.id) || 0, col = catColor(c); return `<button onclick="openTx(null,null,'${c.id}')"><div class="nm">${esc(c.name)}</div><div class="ci" style="${v ? 'background:' + col : dim(col)}">${ic(catIcon(c))}</div><small class="${v ? '' : 'mut'}">${v ? mv(v) : '0'}</small></button>`; };
  const cells = shown.map(cell).join('') + (more > 0 || showAll && tops.length > N + 1 ? `<button onclick="showAll=!showAll;render()"><div class="nm">${showAll ? 'Свернуть' : 'Ещё ' + more}</div><div class="ci">${ic(showAll ? 'chevron-up' : 'chevron-down')}</div><small>&nbsp;</small></button>` : '');
  const big = mv(sum), donut = `<button class="dn ${shown.length < 8 ? 'top' : ''}" onclick="repType=repType==='i'?'e':'i';render()" aria-label="Показать ${type === 'e' ? 'доходы' : 'расходы'}">${ring([...tot], sum, 3.6)}<div><div><small class="mut">${type === 'e' ? 'Расходы' : 'Доходы'}</small><div style="font-size:${big.length > 10 ? 14 : 18}px;font-weight:700">${big}</div><small class="${type === 'e' ? 'pos' : 'mut'}">${type === 'e' ? '+' : '−'}${mv(other)}</small></div></div></button>`;
  const soon = iso(new Date(Date.now() + 3 * 864e5)), due = live(S.rec).filter(r => r.active && r.next <= soon).sort((a, b) => a.next < b.next ? -1 : 1);
  const qn = IMPS.reduce((s, p) => s + impCount(p), 0), ds = debtSummary(), st = syncState();
  return `<div class="home"><div><div class="r hd"><button class="ib" onclick="go('more')" aria-label="Настройки">${ic('user-circle')}</button><button onclick="go('accs')" style="text-align:center"><small class="mut">Все счета</small><div style="font-size:21px;font-weight:700">${mv(total)}</div></button><button class="ib cl ${st[2]}" onclick="tapCloud()" aria-label="${st[3]}">${ic(st[0])}<small>${st[1]}</small></button></div>
  ${monthNav()}
  <div class="cg">${donut}${cells}</div>
  ${L.lastAcc ? '' : `<small class="mut" style="display:block;text-align:center;margin-top:14px">Нажмите на категорию, чтобы записать ${type === 'e' ? 'расход' : 'доход'}. Круг в центре переключает расходы и доходы.</small>`}
  <button class="pill st ${qn ? 'q' : ''}" onclick="${IMPS.length ? "go('imp')" : 'pickStmt()'}">${ic('building-bank')} ${!IMPS.length ? 'Загрузить выписку' : qn ? `Выписка: ${qn} ${plural(qn, 'вопрос', 'вопроса', 'вопросов')}` : 'Выписка: проверить и добавить'}</button></div>
  <div>${due.length ? `<div class="card" style="padding:10px 14px;margin-bottom:10px"><div class="r"><b>${ic('bell')} Скоро спишется</b><button class="mut" onclick="go('subs')">все ${ic('chevron-right')}</button></div>${due.map(recRow).join('')}</div>` : ''}
  ${ds ? `<button class="card ln" onclick="go('debts')"><b>${ic('heart-handshake')} Долги</b><small class="mut" style="display:block">${esc(ds)}</small></button>` : ''}
  <div class="card deskb" style="padding:10px 14px"><div class="r"><b>Последние операции</b><button class="mut" onclick="go('ops')">все ${ic('chevron-right')}</button></div>${sortedTx().slice(0, 9).map(txRow).join('')}</div></div></div>
  <button class="fab plus" onclick="openTx()" aria-label="Добавить">${ic('plus')}</button>`;
}
// Donut: one arc per category in the colour of its circle, with gaps. Slices too thin to see are joined into one grey arc.
function ring(list, sum, w) {
  const big = [], small = []; for (const [id, v] of list.sort((a, b) => b[1] - a[1])) (sum && v / sum >= .015 ? big : small).push([id, v]);
  const rest = small.reduce((s, [, v]) => s + v, 0), arcs = [...big.map(([id, v]) => [catColor(catMap.get(id)), v, catMap.get(id)?.name || 'Без категории']), ...(rest > 0 ? [['#55555d', rest, 'Остальное']] : [])]; let off = 0;
  return `<svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="15.9" fill="none" stroke="#1c1c20" stroke-width="${w}"/>${arcs.map(([col, v, n]) => { const p = v / sum * 100, g = arcs.length > 1 ? .9 : 0, s = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${col}" stroke-width="${w}" stroke-dasharray="${Math.max(.4, p - g).toFixed(2)} ${(100 - Math.max(.4, p - g)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(n)}: ${mv(v)}</title></circle>`; off += p; return s; }).join('')}</svg>`;
}
function recRow(r) { const a = accMap.get(r.acc); return `<button class="tx" onclick="editRec('${r.id}')">${catBox(catMap.get(r.cat))}<div class="n">${esc(r.name)}<small>${dl(r.next)} · ${esc(a?.name)}${r.active ? '' : ' · пауза'}</small></div><div class="a">${money(r.amt, a?.cur)}</div></button>`; }
function vOps() {
  const accs = shownAccs(), q = search.trim().toLowerCase();
  let list = sortedTx().filter(t => (!fil || fil.ids.has(t.id)) && (!fAcc || t.acc === fAcc || t.to === fAcc));
  if (q) list = list.filter(t => (t.note || '').toLowerCase().includes(q) || (t.who || '').toLowerCase().includes(q) || catName(t.cat).toLowerCase().includes(q)); else if (!fil) list = list.filter(t => t.d.startsWith(month));
  const all = list.length, sum = list.reduce((s, t) => s + (t.t === 'e' ? val(t) : 0), 0); list = list.slice(0, 300);
  let html = '', day = '';
  for (const t of list) { if (t.d !== day) { day = t.d; html += `<div class="day">${dl(day)}</div>`; } html += txRow(t); }
  return `<div class="nrw"><div class="h">Операции</div><div class="sb">${ic('search')}<input class="search" placeholder="Поиск по заметкам и категориям" value="${att(search)}" oninput="search=this.value;clearTimeout(window._s);window._s=setTimeout(()=>{render();const e=document.querySelector('.search');e.focus();e.setSelectionRange(e.value.length,e.value.length)},350)">${search ? `<button class="ib" onclick="search='';render()" aria-label="Очистить">${ic('x')}</button>` : ''}</div>
  <div class="chips" style="margin-bottom:12px"><button class="pill ${fAcc ? '' : 'on'}" onclick="fAcc='';render()">Все счета</button>${accs.map(a => `<button class="pill ${fAcc === a.id ? 'on' : ''}" onclick="fAcc='${a.id}';render()">${esc(a.name)}</button>`).join('')}</div>
  ${fil ? `<button class="pill on" style="margin-bottom:8px" onclick="fil=null;render()">${esc(fil.label)} ${ic('x')}</button>` : q ? '' : monthNav()}
  ${q || fil ? `<small class="mut" style="display:block">Найдено: ${all}${sum ? ' · расходы ' + mv(sum) : ''}${all > 300 ? ' · показаны последние 300' : ''}</small>` : ''}${html || '<p class="mut" style="margin-top:20px">Операций нет.</p>'}</div>
  <button class="fab plus" onclick="openTx()" aria-label="Добавить">${ic('plus')}</button>`;
}
// «Обзор»: spending, income and savings are always on the screen together; a tap on a figure opens its details.
function repGroups(type, pre) {
  const tot = new Map(); let sum = 0;
  for (const t of S.tx) {
    if (t.x || t.t !== type || !t.d.startsWith(pre)) continue;
    const p = topOf(catMap.get(t.cat))?.id || t.cat, v = val(t);
    if (!tot.has(p)) tot.set(p, { v: 0, ids: [], kids: new Map() });
    const o = tot.get(p); o.v += v; o.ids.push(t.id); sum += v; if (p !== t.cat) { const k = o.kids.get(t.cat) || o.kids.set(t.cat, { v: 0, ids: [] }).get(t.cat); k.v += v; k.ids.push(t.id); }
  }
  return { rows: [...tot].sort((a, b) => b[1].v - a[1].v), sum };
}
function repTiles(pre) {
  const o = savedIn(pre), tile = (k, label, v, cls) => `<button class="tl ${repType === k ? 'on' : ''}" aria-pressed="${repType === k}" onclick="repType='${k}';render()"><small>${label}</small><b class="${cls}${v.length > 11 ? ' s' : ''}">${v}</b></button>`;
  return `<div class="tls">${tile('e', 'Расходы', mv(o.e), '')}${tile('i', 'Доходы', mv(o.i), o.i ? 'pos' : '')}${tile('s', 'Отложили' + (o.pc != null && o.s >= 0 ? ' ' + pct(o.pc) : ''), sgn(o.s), o.s < 0 ? 'neg' : 'pos')}</div>`;
}
function vRep() {
  const pre = repYear ? month.slice(0, 4) : month, type = repType, when = repYear ? pre : MONTHS[+month.slice(5) - 1] + ' ' + month.slice(0, 4);
  const head = `<div class="r" style="margin-bottom:10px"><span class="h">Обзор</span><span class="chips"><button class="pill ${repYear ? 'on' : ''}" onclick="repYear=!repYear;render()">За год</button><button class="pill" onclick="go('team')">${ic('users-group')} Команда</button></span></div>${monthNav()}${repTiles(pre)}`;
  if (type === 's') return head + vSave(pre, when);
  const { rows, sum } = repGroups(type, pre), list = (label, ids) => LISTS.push([label + ' · ' + when, ids]) - 1, big = mv(sum), share = (v, all) => { const pc = all ? v / all * 100 : 0; return (pc < 1 ? '<1' : Math.round(pc)) + '%'; };
  let inc = ''; if (type === 'e') { const g = repGroups('i', pre); inc = `<div class="card inc"><button class="r" style="width:100%" onclick="repType='i';render()"><b>Доходы</b><b class="${g.sum ? 'pos' : 'mut'}">${g.sum ? '+' : ''}${mv(g.sum)} ${ic('chevron-right')}</b></button>${g.rows.map(([id, o]) => { const c = catMap.get(id), name = c?.name || 'Без категории'; return `<button class="r kid" onclick="showList(${list(name, o.ids)})"><span class="cut">${ic(c ? catIcon(c) : 'dots')} ${esc(name)}</span><span>${mv(o.v)} <small class="mut">${share(o.v, g.sum)}</small></span></button>`; }).join('') || '<small class="mut" style="display:block;margin-top:6px">За этот период доходов ещё нет.</small>'}</div>`; }
  return head + `<div class="cols rev"><div><div class="donut">${ring(rows.map(([id, o]) => [id, o.v]), sum, 5)}<div><div><small class="mut">${type === 'e' ? 'Расходы' : 'Доходы'}</small><div style="font-size:${big.length > 10 ? 17 : 20}px;font-weight:700">${big}</div></div></div></div>${inc}</div>
  <div class="card" style="padding:4px 14px">${rows.map(([id, o]) => { const c = catMap.get(id), pc = sum ? o.v / sum * 100 : 0, op = open.has(id), many = o.kids.size > 0, name = c?.name || 'Без категории';
    return `<div class="rp"><button class="tx" onclick="${many ? `open.has('${id}')?open.delete('${id}'):open.add('${id}');render()` : `showList(${list(name, o.ids)})`}">${catBox(c)}<div class="n">${esc(name)}<div class="bar"><i style="width:${pc}%;background:${catColor(c)}"></i></div></div><div class="a">${mv(o.v)}<small>${share(o.v, sum)}</small></div><span class="mut">${ic(many ? op ? 'chevron-up' : 'chevron-down' : 'chevron-right')}</span></button>
    ${op && many ? [...o.kids].sort((a, b) => b[1].v - a[1].v).map(([k, x]) => `<button class="r kid" onclick="showList(${list(catName(k), x.ids)})"><span>${ic(catIcon(catMap.get(k)))} ${esc(catMap.get(k)?.name)}</span><span>${mv(x.v)}</span></button>`).join('') + `<button class="r kid mut" onclick="showList(${list(name, o.ids)})"><span>Все операции: ${o.ids.length}</span><span>${ic('chevron-right')}</span></button>` : ''}</div>`; }).join('') || '<p class="mut">За этот период данных нет.</p>'}</div></div>
  <small class="mut" style="display:block;margin-top:10px">Нажмите на строку, чтобы увидеть операции. Суммы в других валютах пересчитаны по курсу на день записи.</small>`;
}
/* ---------- savings: income minus expenses, and their share of the income ---------- */
function savedIn(pre) { const i = monthStats('i', pre).sum, e = monthStats('e', pre).sum; return { i, e, s: i - e, pc: i > 0 ? (i - e) / i * 100 : null }; }
const sgn = v => (v < 0 ? '−' : '+') + mv(Math.abs(v)), pct = v => v == null || v < -100 ? '—' : (v < 0 ? '−' : '') + Math.abs(Math.round(v)) + '%';
const running = pre => today().startsWith(pre); // this month or this year: not everything is written yet
const savedWord = (o, pre) => o.s < 0 && pre.length === 7 && running(pre) ? 'месяц ещё не закончился' : o.pc == null ? 'дохода не было' : o.s < 0 ? 'потрачено больше, чем заработано' : pct(o.pc) + ' от дохода';
function vSave(pre, when) {
  const y = month.slice(0, 4), now = today().slice(0, 7), o = savedIn(pre), yr = savedIn(y);
  const ms = Array.from({ length: 12 }, (_, k) => y + '-' + pad(k + 1)).filter(m => m <= now).map(m => [m, savedIn(m)]).filter(([, v]) => v.i || v.e), max = Math.max(1, ...ms.map(([, v]) => Math.abs(v.s)));
  const rows = ms.reverse().map(([m, v]) => `<button class="tx" onclick="month='${m}';repYear=false;repType='e';render();$('#main').scrollTop=0"><div class="n">${MONTHS[+m.slice(5) - 1]}${running(m) ? '<span class="mut" style="font-weight:400"> · ещё идёт</span>' : ''}<small>доход ${mv(v.i)} · расход ${mv(v.e)}</small><div class="bar"><i style="width:${Math.abs(v.s) / max * 100}%;background:var(${v.s < 0 ? '--neg' : '--pos'})"></i></div></div><div class="a ${v.s < 0 ? 'neg' : 'pos'}">${sgn(v.s)}<small>${pct(v.pc)}</small></div><span class="mut">${ic('chevron-right')}</span></button>`).join('');
  return `<div class="card" style="text-align:center;padding:16px 14px;margin-bottom:10px"><small class="mut">Отложили · ${when}</small><div class="big ${o.s < 0 ? 'neg' : 'pos'}" style="font-size:32px">${sgn(o.s)}</div><div style="margin-top:2px">${savedWord(o, pre)}</div><small class="mut" style="display:block;margin-top:8px">доход ${mv(o.i)} − расход ${mv(o.e)}</small></div>
  <div class="card" style="padding:10px 14px"><div class="r" style="margin-bottom:2px"><b>По месяцам, ${y}</b><small class="mut">отложили · % от дохода</small></div>${rows || '<p class="mut">В этом году записей нет.</p>'}
  ${ms.length > 1 ? `<div class="tx"><div class="n">Всего за ${y}<small>доход ${mv(yr.i)} · расход ${mv(yr.e)}</small></div><div class="a ${yr.s < 0 ? 'neg' : 'pos'}">${sgn(yr.s)}<small>${pct(yr.pc)}</small></div><span class="mut" style="visibility:hidden">${ic('chevron-right')}</span></div>` : ''}</div>
  <small class="mut" style="display:block;margin-top:10px">Отложили = доходы минус расходы. Долги, обмен и переводы между своими счетами сюда не входят. Нажмите на месяц, чтобы увидеть его расходы.</small>`;
}
function vSubs() {
  const list = live(S.rec).sort((a, b) => (b.active - a.active) || (a.next < b.next ? -1 : 1)), per = {}, M = MAINC();
  for (const r of list) if (r.active) { const c = accMap.get(r.acc)?.cur || '?', f = r.every === 'week' ? 52 / 12 : r.every === 'year' ? 1 / 12 : r.every === 'half' ? 1 / 6 : 1; per[c] = (per[c] || 0) + r.amt * f; }
  const e = Object.entries(per), tot = e.reduce((s, [c, v]) => s + conv(v, c, M), 0), n = list.filter(r => r.active).length;
  return `<div class="nrw"><div class="r">${innerWidth < 900 ? bk('more') : ''}<span class="h">Подписки</span><button class="pill" onclick="editRec()">${ic('plus')} Новая</button></div>
  <div class="card" style="margin:12px 0"><small class="mut">В месяц</small><div style="font-size:26px;font-weight:700">${e.length > 1 || e[0] && e[0][0] !== M ? '≈ ' : ''}${mv(tot)}</div><small class="mut">${n} ${plural(n, 'активная', 'активные', 'активных')}${e.length > 1 ? ' · ' + e.map(([c, v]) => money(v, c)).join(' + ') : ''}</small></div>
  <div class="card" style="padding:4px 14px">${list.map(recRow).join('') || '<p class="mut">Подписок нет.</p>'}</div></div>`;
}
function vAccs() {
  const bal = balances(), accs = shownAccs(), hid = live(S.accounts).filter(a => !accs.includes(a)).sort(byOrder), M = MAINC(), total = live(S.accounts).reduce((s, a) => s + conv(bal.get(a.id), a.cur, M), 0), R = realInfo();
  const card = (a, i) => { const b = bal.get(a.id), f = a.dep && depForecast(a);
    return `<button class="card ${i ? '' : 'grad'}" onclick="editAcc('${a.id}')"><div class="r"><b>${ic(a.dep ? 'building-bank' : CRYPTO[a.cur] ? 'currency-bitcoin' : 'wallet')} ${esc(a.name)}</b><small>${a.cur}${CRYPTO[a.cur] ? ' · крипто' : ''}</small></div><div style="font-size:24px;font-weight:700;margin-top:8px">${money(b, a.cur)}</div>${a.cur !== M ? `<small style="opacity:.75">≈ ${mv(conv(b, a.cur, M))}</small>` : '<small>&nbsp;</small>'}
    ${f ? `<div class="dep"><div><small>${num(a.dep.pct)} % в год, до</small>${a.dep.to.split('-').reverse().join('.')}</div><div><small>за ${MONTHS[+f.next.d.slice(5, 7) - 1].toLowerCase()} </small>+${money(Math.round(f.next.v), a.cur)}</div><div><small>в конце будет</small>${money(Math.round(f.end), a.cur)}</div></div>` : ''}</button>`; };
  return `<div class="r"><span class="h">Счета</span><button class="pill" onclick="editAcc()">${ic('plus')} Счёт</button></div>
  <div style="margin:12px 0"><small class="mut">Всего</small><div class="big" style="font-size:30px">${mv(total)}</div></div>
  <div class="ac">${accs.map(card).join('')}</div>
  <div class="card" style="padding:2px 14px;margin-top:14px">${setRow('receipt', 'Сверка', R ? R.text : 'сколько денег на самом деле и сколько по учёту', "go('real')", R && !R.ok ? `<b class="${R.diff > 0 ? 'neg' : 'pos'}">${R.diff > 0 ? '−' : '+'}${mv(Math.abs(R.diff))}</b>` : '')}</div>
  ${hid.length ? `<div class="card" style="padding:2px 14px;margin-top:10px">${hidHead(hid.length)}${hidOpen ? hid.map(a => hidRow(box('wallet'), a.name, `unhide('accounts','${a.id}')`)).join('') : ''}</div>` : ''}`;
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
  return `<div class="nrw"><div class="r">${bk('accs')}<b>Сверка</b><button class="ib" onclick="editReal()" aria-label="Добавить место">${ic('plus')}</button></div>
  ${R ? `<div style="text-align:center;margin:18px 0"><small class="mut">Расхождение</small><div class="big ${R.ok ? 'pos' : R.diff > 0 ? 'neg' : 'pos'}" style="font-size:32px">${R.ok ? 'Сходится' : (R.diff > 0 ? '−' : '+') + mv(Math.abs(R.diff))}</div>${R.ok ? '' : `<small class="mut">${R.diff > 0 ? 'Денег меньше, чем по учёту: какие-то расходы не записаны.' : 'Денег больше, чем по учёту: какой-то доход не записан или расход записан дважды.'}</small>`}</div>
  <div class="two" style="margin-bottom:12px"><div class="card"><small class="mut">На самом деле</small><div style="font-size:20px;font-weight:700">${mv(R.real)}</div></div><div class="card"><small class="mut">По учёту</small><div style="font-size:20px;font-weight:700">${mv(R.app)}</div></div></div>
  ${R.ok ? '' : `<button class="btn" style="margin:0 0 14px" onclick="realFix()">Записать разницу</button>`}` : '<p class="mut" style="margin:14px 0">Добавьте банки и наличные с остатками. Приложение сравнит их с учётом и покажет разницу.</p>'}
  <div class="card" style="padding:4px 14px">${l.map((x, i) => `<button class="set" onclick="editReal(${i})">${box(/налич/i.test(x.n) ? 'cash' : 'building-bank')}<div class="n">${esc(x.n)}<small>${dl(x.d)}${x.a ? ' · обновится из выписки' : ''}</small></div><div class="a">${money(x.v, x.c)}</div></button>`).join('')}</div>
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
  const due = live(S.rec).filter(r => r.active && r.next <= lim); if (!due.length) return;
  L.reminded = today(); saveL();
  const body = due.map(r => r.name + ' — ' + num(r.amt) + ' ' + sym(accMap.get(r.acc)?.cur)).join('\n');
  navigator.serviceWorker?.ready.then(g => g.showNotification('Завтра спишется', { body, icon: 'icon-192.png', tag: 'subs' })).catch(() => { });
}
async function toggleRemind() {
  if (L.remind) L.remind = false;
  else { if (!('Notification' in window)) return toast('Здесь уведомления не поддерживаются'); if (await Notification.requestPermission() !== 'granted') return toast('Уведомления запрещены в настройках'); L.remind = true; L.reminded = ''; }
  saveL(); render(); remind();
}
/* ---------- team: who was paid how much ---------- */
const NOISE = new Set(['video', 'videos', 'видео', 'оплата', 'предоплата', 'payment', 'за', 'for', 'и', 'editing', 'dubbing', 'shorts', 'short', 'with', 'english', 'монтаж', 'the', 'and', 'aid', 'btw', 'bonus', 'additional', 'months', 'upwork', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', ...MONTHS.map(m => m.toLowerCase())]);
// "3 videos Ivan" -> "Ivan": the person is what is left of the note without numbers and filler words.
const noteWords = note => (note || '').split(/[\s,.;:+/()\-]+/).filter(w => w.length >= 3 && !/\d/.test(w) && !NOISE.has(w.toLowerCase()));
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const SERVICES = new RegExp(SERVICE_RE.source + '|gemini|credits?\\b|epidemic|software|subscription|программы', 'i'), SVC = 'Программы и сервисы';
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const lat = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c]); // the same name in Cyrillic and Latin letters is one person
function addPerson() { const v = (prompt('Имя человека, как вы пишете его в заметках') || '').trim(); if (!v) return; setS('people', [...new Set([...(S.settings.people || []), v])]); render(); }
function teamCats() { const tops = live(S.cats).filter(c => c.type === 'exp' && (!c.parent || !catMap.has(c.parent))).sort(byOrder); return { tops, ids: S.settings.team || tops.filter(c => /stock photo|video editing|^(стоки|youtube)$/i.test(c.name)).map(c => c.id) }; }
function teamToggle(id) { const { ids } = teamCats(); setS('team', ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]); render(); }
function vTeam() {
  const pre = teamYear ? month.slice(0, 4) : month, { tops, ids } = teamCats(), G = new Map(), when = teamYear ? pre : MONTHS[+month.slice(5) - 1] + ' ' + month.slice(0, 4); let sum = 0;
  const own = (S.settings.people || []).slice().sort((a, b) => b.length - a.length), names = new Map(), freq = new Map();
  for (const c of live(S.cats)) if (c.parent && ids.includes(c.parent) && !SERVICES.test(c.name)) { const w = noteWords(c.name)[0]; if (w) names.set(lat(w), w); }
  for (const t of S.tx) { if (t.x || t.t !== 'e' || !ids.includes(t.cat) || SERVICES.test(t.note || '')) continue; for (const w of new Set(noteWords(t.note))) if (/^[A-ZА-ЯЁ]/.test(w)) { const f = freq.get(lat(w)) || freq.set(lat(w), { n: 0, by: {} }).get(lat(w)); f.n++; f.by[w] = (f.by[w] || 0) + 1; } }
  for (const [k, f] of freq) if (f.n >= 2 && !names.has(k)) names.set(k, Object.entries(f.by).sort((a, b) => b[1] - a[1])[0][0]);
  const personOf = note => { const n = ' ' + lat(note || ''); for (const p of own) if (n.includes(' ' + lat(p))) return p; for (const w of noteWords(note)) if (names.has(lat(w))) return names.get(lat(w)); return SERVICES.test(note || '') ? SVC : 'Без имени'; };
  for (const t of S.tx) {
    if (t.x || t.t !== 'e' || !t.d.startsWith(pre)) continue; const c = catMap.get(t.cat); if (!c) continue;
    const top = topOf(c).id; if (!ids.includes(top)) continue;
    const known = ' ' + lat(t.note || ''), name = top !== c.id ? SERVICES.test(c.name) ? SVC : own.find(p => known.includes(' ' + lat(p))) || c.name : personOf(t.note), g = G.get(top) || G.set(top, { v: 0, p: new Map() }).get(top), p = g.p.get(name) || g.p.set(name, { v: 0, ids: [], vid: 0, vv: 0, last: '' }).get(name), v = val(t);
    g.v += v; p.v += v; p.ids.push(t.id); sum += v; if (t.d > p.last) p.last = t.d; const m = /(\d+)\s*(videos?|видео)/i.exec(t.note || ''); if (m) { p.vid += +m[1]; p.vv += v; }
  }
  const end = n => n === SVC ? 1 : n === 'Без имени' ? 2 : 0; // people first
  const blocks = [...G].sort((a, b) => b[1].v - a[1].v).map(([id, g]) => { const c = catMap.get(id);
    return `<div class="card" style="padding:10px 14px;margin-bottom:10px"><div class="r" style="margin-bottom:4px"><b>${ic(catIcon(c))} ${esc(c.name)}</b><b>${mv(g.v)}</b></div>${[...g.p].sort((a, b) => end(a[0]) - end(b[0]) || b[1].v - a[1].v).map(([name, p]) => { const pc = g.v ? Math.round(p.v / g.v * 100) : 0, n = p.ids.length, i = LISTS.push([name + ' · ' + when, p.ids]) - 1;
      return `<button class="tx" onclick="showList(${i})">${box(name === SVC ? 'apps' : 'user')}<div class="n">${esc(name)}<small>${n} ${plural(n, 'выплата', 'выплаты', 'выплат')} · последняя ${dm(p.last)}</small>${p.vid ? `<small>${p.vid} видео, ${mv(p.vv / p.vid)} за видео</small>` : ''}<div class="bar"><i style="width:${pc}%;background:${catColor(c)}"></i></div></div><div class="a">${mv(p.v)}<small>${pc}%</small></div></button>`; }).join('')}</div>`; }).join('');
  return `<div class="nrw"><div class="r" style="margin-bottom:10px">${bk('rep')}<b>Команда и выплаты</b><span class="ib"></span></div>${monthNav()}
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${teamYear ? '' : 'on'}" onclick="teamYear=false;render()">За месяц</button><button class="pill ${teamYear ? 'on' : ''}" onclick="teamYear=true;render()">За год</button></div>
  <div style="text-align:center;margin-bottom:14px"><small class="mut">Всего выплачено</small><div class="big" style="font-size:30px">${mv(sum)}</div></div>
  ${blocks || '<p class="mut" style="text-align:center">За этот период выплат нет.</p>'}
  <small class="mut" style="display:block;margin:14px 0 8px">Какие категории считать командой:</small>
  <div class="chips">${tops.map(c => `<button class="pill ${ids.includes(c.id) ? 'on' : ''}" onclick="teamToggle('${c.id}')">${esc(c.name)}</button>`).join('')}</div>
  <div class="card" style="margin-top:14px"><b>Как приложение узнаёт человека</b><small class="mut" style="display:block;margin:6px 0 10px">По подкатегории, а если её нет — по имени в заметке. Если кто-то попал в «Без имени», добавьте его имя. Напишите в заметке «3 видео Иван», и посчитается цена одного видео.</small><button class="pill" style="background:#2a2a2f" onclick="addPerson()">${ic('plus')} Добавить имя</button></div></div>`;
}
function setRow(icn, n, s, fn, right) { return `<button class="set" onclick="${fn}">${box(icn)}<div class="n">${n}<small>${s}</small></div><span class="mut">${right || ic('chevron-right')}</span></button>`; }
function vMore() {
  const on = '<span class="pos">вкл</span>', rates = S.ratesAt ? 'обновлены ' + when(S.ratesAt) : 'курсы примерные — нет связи', sec = (h, rows) => `<div class="day">${h}</div><div class="card" style="padding:2px 14px;margin-bottom:6px">${rows.join('')}</div>`;
  return `<div class="r">${innerWidth < 900 ? bk('home') : ''}<span class="h">Ещё</span><span class="ib"></span></div><div class="cols" style="margin-top:6px"><div>
  ${sec('Разделы', [setRow('users-group', 'Команда и выплаты', 'кому и сколько заплачено', "go('team')"), setRow('repeat', 'Подписки', live(S.rec).filter(r => r.active).length + ' активных', "go('subs')"), setRow('category', 'Категории', 'названия, значки, цвета, подкатегории', "go('cats')")])}
  ${sec('Данные', [setRow(syncState()[0], 'Google Drive', syncState()[3], "go('sync')"), setRow('building-bank', 'Выписка банка', IMPS.length ? 'есть неразобранная' : 'MBank, Demir, KICB, Payoneer, Wise', IMPS.length ? "go('imp')" : 'pickStmt()'), setRow('device-floppy', 'Сохранить резервную копию', 'файл со всеми данными', 'exportFile()'), setRow('file-import', 'Загрузить файл с данными', '1Money или резервная копия', 'pickFile()')])}</div><div>
  ${sec('Настройки', [setRow('coins', 'Главная валюта', 'в ней показаны все итоги', 'cycleMain()', '<b style="color:#fff">' + MAINC() + '</b>'), setRow('cash', 'Валюты и курсы', rates, "go('curs')"), setRow('id', 'Мои имена в выписках', (S.settings.own || []).length ? 'переводы от этих имён — это я себе' : 'не заданы', 'editOwn()'), setRow('coins', 'Мелкие переводы', S.settings.small ? 'до ' + money(S.settings.small.max, BASE) + ' записываются без вопроса' : 'спрашивать о каждом', 'editSmall()'), setRow('bell', 'Напоминать о подписках', 'за день, когда открываете приложение', 'toggleRemind()', L.remind ? on : 'выкл'), setRow('lock', 'Защита', L.pin ? 'код включён' : 'выключена', "go('sec')")])}</div></div>`;
}
function vCats() {
  const type = sub || 'exp';
  return `<div class="nrw"><div class="r">${bk('more')}<b>Категории</b><button class="ib" onclick="editCat(null,'${type}')" aria-label="Новая категория">${ic('plus')}</button></div>
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${type === 'exp' ? 'on' : ''}" onclick="sub='exp';render()">Расходы</button><button class="pill ${type === 'inc' ? 'on' : ''}" onclick="sub='inc';render()">Доходы</button></div>
  <div class="card" style="padding:4px 14px">${topCats(type).map(p => `<button class="set" onclick="go('cat','${p.id}')">${catBox(p)}<div class="n">${esc(p.name)}<small class="cut">${kidCats(p.id).map(c => esc(c.name)).join(', ')}</small></div><span class="mut">${ic('chevron-right')}</span></button>`).join('')}</div>${hiddenCats(type)}</div>`;
}
let hidOpen = false;
const hidHead = n => `<button class="set" style="padding:12px 2px" onclick="hidOpen=!hidOpen;render()">${box('dots')}<div class="n">Скрытые: ${n}<small>не показываются и не мешают, операции в них сохранены</small></div><span class="mut">${ic(hidOpen ? 'chevron-up' : 'chevron-down')}</span></button>`;
const hidRow = (i, name, fn) => `<div class="set">${i}<div class="n">${esc(name)}</div><button class="pill" style="background:#2a2a2f" onclick="${fn}">Вернуть</button></div>`;
function hiddenCats(type) { const l = live(S.cats).filter(c => c.type === type && c.h).sort(byOrder); return l.length ? `<div class="card" style="padding:2px 14px;margin-top:14px">${hidHead(l.length)}${hidOpen ? l.map(c => hidRow(catBox(c), catName(c.id), `unhide('cats','${c.id}')`)).join('') : ''}</div>` : ''; }
function unhide(k, id) { const o = S[k].find(x => x.id === id), p = k === 'cats' && o.parent && catMap.get(o.parent), u = Date.now(); for (const x of [o, p]) if (x?.h) { x.h = 0; x.u = u; } save(); render(); toast('Снова показывается'); }
function vCat() {
  const c = catMap.get(sub); if (!c || c.x) { view = 'cats'; sub = c?.type || 'exp'; return vCats(); }
  const cnt = new Map(); for (const t of S.tx) if (!t.x && t.cat) cnt.set(t.cat, (cnt.get(t.cat) || 0) + 1); const kids = kidCats(c.id), n = x => (cnt.get(x.id) || 0) + ' ' + plural(cnt.get(x.id) || 0, 'операция', 'операции', 'операций');
  return `<div class="nrw"><div class="r">${bk('cats')}<b>Категория</b><span class="ib"></span></div>
  <div style="text-align:center;margin:14px 0 18px"><div class="ci" style="width:72px;height:72px;font-size:36px;background:${catColor(c)}">${ic(catIcon(c))}</div><div class="h" style="margin:8px 0 2px">${esc(c.name)}</div><small class="mut">${n(c)}${kids.length ? ' без подкатегории' : ''}</small></div>
  <button class="btn sec" onclick="editCat('${c.id}')">${ic('pencil')} Название, значок, цвет</button>
  <div class="day">Подкатегории</div><div class="card" style="padding:4px 14px">${kids.map(k => `<button class="set" onclick="editCat('${k.id}')">${catBox(k)}<div class="n">${esc(k.name)}<small>${n(k)}</small></div><span class="mut">${ic('pencil')}</span></button>`).join('')}<button class="set" onclick="editCat(null,'${c.type}','${c.id}')">${box('plus')}<div class="n">Добавить подкатегорию</div></button></div></div>`;
}
function vCurs() {
  const used = [...new Set([BASE, 'USD', ...S.settings.curs, ...S.accounts.map(a => a.cur)])];
  return `<div class="nrw"><div class="r">${bk('more')}<b>Валюты и курсы</b><button class="ib" onclick="fetchRates(1)" aria-label="Обновить">${ic('refresh')}</button></div>
  <div class="card" style="margin:12px 0;padding:4px 14px">${used.map(c => `<div class="set"><div class="n"><b>${c}</b> ${sym(c) !== c ? '· ' + sym(c) : ''}<small>1 ${c} = ${num(conv(1, c, BASE), 'KGS')} сом</small></div>${S.settings.curs.includes(c) && !S.accounts.some(a => a.cur === c && !a.x) && c !== BASE ? `<button class="mut" onclick="setS('curs',S.settings.curs.filter(x=>x!=='${c}'));render()">убрать</button>` : ''}</div>`).join('')}</div>
  <button class="btn sec" onclick="addCur()">${ic('plus')} Добавить валюту</button>
  <small class="mut" style="display:block;margin-top:10px">${S.ratesAt ? 'Курсы обновлены ' + when(S.ratesAt) : 'Курсы примерные: ещё ни разу не обновлялись.'}</small></div>`;
}
function addCur() { form('Новая валюта', [{ k: 'c', label: 'Код (например TRY, AED, BTC)', value: '' }], v => { const c = v.c.trim().toUpperCase(); if (!/^[A-Z]{3,5}$/.test(c)) return toast('Введите код из 3–5 букв'); if (!S.settings.curs.includes(c)) setS('curs', [...S.settings.curs, c]); closeSheet(); render(); fetchRates(); }); }

/* ---------- generic form sheet ---------- */
let formCb = null, formDel = null;
function form(title, fields, onSave, onDelete, delLabel, note, saveLabel) {
  formCb = onSave; formDel = onDelete; $('#sheet').classList.remove('calc');
  const grid = (f, list, draw) => `<div class="fld col"><label>${esc(f.label)}</label><input type="hidden" data-k="${f.k}" value="${att(f.value)}"><div class="pg">${list.map(v => `<button type="button" class="${v === f.value ? 'on' : ''}" onclick="pickOpt(this,'${v}')" ${draw(v)}</button>`).join('')}</div></div>`;
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="closeSheet()" aria-label="Закрыть">${ic('x')}</button><b class="cut">${esc(title)}</b><span class="ib"></span></div><div class="card" style="margin-top:12px;padding:2px 14px">${fields.map(f => f.icons ? grid(f, f.icons, v => `>${ic(v)}`) : f.colors ? grid(f, f.colors, v => `style="background:${v}">`) : `<div class="fld"><label>${esc(f.label)}</label>${f.options
    ? `<select data-k="${f.k}">${f.options.map(([v, n]) => `<option value="${att(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
    : f.type === 'date' ? dateBox(f.value, 'this.previousElementSibling.textContent=dl(this.value||today())', f.k)
    : `<input data-k="${f.k}" type="${f.type || 'text'}" ${f.mode ? `inputmode="${f.mode}"` : ''} value="${att(f.value ?? '')}" placeholder="${esc(f.ph || '')}">`}</div>`).join('')}</div>
  ${note ? `<small class="mut" style="display:block;margin-top:12px">${esc(note)}</small>` : ''}
  <button class="btn" onclick="formSave()">${esc(saveLabel || 'Сохранить')}</button>${onDelete ? `<button class="btn dng" onclick="formDel()">${esc(delLabel || 'Удалить')}</button>` : ''}`;
  sheetOpen();
}
function pickOpt(el, v) { el.closest('.fld').querySelector('input').value = v; for (const b of el.parentNode.children) b.classList.toggle('on', b === el); }
// A date in words ("22 декабря") over the system date picker, whose own text depends on the computer's language.
const dateBox = (v, js, k) => `<span class="dbox">${ic('calendar')}<span>${v ? dl(v) : 'с самого начала'}</span><input type="date" ${k ? `data-k="${k}"` : ''} value="${v || ''}" onchange="${js}" onclick="try{this.showPicker()}catch(e){}"></span>`;
function formSave() { const v = {}; document.querySelectorAll('#sheetBody [data-k]').forEach(e => v[e.dataset.k] = e.value); formCb(v); }
function closeSheet(pop) { const n = depth, was = $('#sheet').classList.contains('on'); depth = 0; $('#sheet').classList.remove('on', 'calc'); $('#sheetBody').innerHTML = ''; if (was && !pop && history.state?.sheet) { popSkip++; history.go(-n); } }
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
  }, a && (() => { if (used) return toast('На счёте есть операции — удалить нельзя, но можно скрыть'); if (!confirm('Удалить счёт «' + a.name + '»?')) return; a.x = 1; a.u = Date.now(); save(); closeSheet(); render(); }), '', (a?.dep ? 'Проценты начисляются сами в последний день месяца. ' : '') + (used ? 'Валюту этого счёта сменить нельзя: на нём уже есть операции в ' + a.cur + '. Для другой валюты создайте новый счёт.' : ''));
}
function editCat(id, type, parent) {
  const c = id && catMap.get(id); type = c?.type || type || 'exp'; const kids = c && S.cats.some(x => !x.x && x.parent === id), top = !(c ? c.parent : parent);
  const parents = [['', '— нет, это главная —'], ...live(S.cats).filter(x => x.type === type && !x.parent && x.id !== id).sort(byOrder).map(x => [x.id, x.name])];
  form(c ? 'Категория' : top ? 'Новая категория' : 'Новая подкатегория', [{ k: 'name', label: 'Название', value: c?.name || '' }, ...(kids ? [] : [{ k: 'parent', label: 'Входит в', value: c?.parent || parent || '', options: parents }]), { k: 'ic', label: 'Значок', value: c?.ic || (c ? catIcon(c) : ''), icons: ICON_PICK }, ...(top ? [{ k: 'col', label: 'Цвет', value: c?.col || '', colors: HUES }] : []), ...(c ? [{ k: 'h', label: 'Показывать', value: c.h ? '1' : '', options: [['', 'Да'], ['1', 'Нет, скрыть']] }] : [])], v => {
    if (!v.name.trim()) return toast('Введите название');
    const o = { name: v.name.trim(), u: Date.now() }; if (!kids) o.parent = v.parent || null; if (v.ic && (!c || v.ic !== catIcon(c))) o.ic = v.ic; if (v.col) o.col = v.col; if (c && !!v.h !== !!c.h) o.h = v.h ? 1 : 0;
    if (c) Object.assign(c, o); else S.cats.push({ id: uid(), type, icon: '', order: 999, ...o });
    save(); closeSheet(); render();
  }, c && (() => delCat(id)));
}
// Deleting a category that has operations moves them to another one first; nothing is left without a category.
function delCat(id) {
  const c = catMap.get(id), kids = live(S.cats).filter(x => x.parent === id).length, txs = S.tx.filter(t => !t.x && t.cat === id), recs = live(S.rec).filter(r => r.cat === id);
  if (kids) return toast('Сначала удалите или перенесите подкатегории: ' + kids);
  const done = to => { const u = Date.now(); for (const o of [...txs, ...recs]) { o.cat = to; o.u = u; } for (const r of S.rules || []) if (r.cat === id) { if (to) r.cat = to; else r.x = 1; r.u = u; } c.x = 1; c.u = u; save(); closeSheet(); render(); toast(txs.length ? 'Удалено, операций перенесено: ' + txs.length : 'Удалено'); };
  if (!txs.length && !recs.length) { if (confirm('Удалить «' + c.name + '»?')) done(''); return; }
  form('Удалить «' + c.name + '»', [{ k: 'to', label: 'Операции перенести в', value: c.parent || '', options: [['', 'выберите'], ...catOpts(c.type).filter(([v]) => v !== id)] }], v => v.to ? done(v.to) : toast('Выберите, куда перенести'), null, '', 'В этой категории операций: ' + txs.length + (recs.length ? ', подписок: ' + recs.length : '') + '. Они не пропадут, а перейдут в выбранную категорию.', 'Перенести и удалить');
}
function editRec(id) {
  const r = id && S.rec.find(x => x.id === id);
  form(r ? 'Подписка' : 'Новая подписка', [{ k: 'name', label: 'Название', value: r?.name || '' }, { k: 'amt', label: 'Сумма', value: r?.amt ?? '', mode: 'decimal' }, { k: 'acc', label: 'Со счёта', value: r?.acc || L.lastAcc, options: accOpts(r?.acc) }, { k: 'cat', label: 'Категория', value: r?.cat || '', options: catOpts('exp', r?.cat) },
  { k: 'every', label: 'Повторять', value: r?.every || 'month', options: Object.entries(EVERY) }, { k: 'next', label: 'Следующее списание', type: 'date', value: r?.next || today() }, { k: 'active', label: 'Состояние', value: r && !r.active ? '0' : '1', options: [['1', 'Активна'], ['0', 'На паузе']] }], v => {
    const amt = pn(v.amt); if (!v.name.trim() || !(amt > 0) || !v.next) return toast('Заполните название, сумму и дату');
    const o = { name: v.name.trim(), amt, acc: v.acc, cat: v.cat, every: v.every, next: v.next, day: +v.next.slice(8), active: v.active === '1', u: Date.now() };
    if (r) Object.assign(r, o); else S.rec.push({ id: uid(), ...o });
    save(); closeSheet(); runRec(); render();
  }, r && (() => { r.x = 1; r.u = Date.now(); save(); closeSheet(); render(); }), 'Удалить подписку');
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
  if (t) F = { id, t: t.t, acc: t.acc, cur: t.orig ? t.orig.c : accMap.get(t.acc).cur, expr: String(t.orig ? t.orig.a : t.amt).replace('.', ','), debit: t.amt, manual: !!t.orig, to: t.to || '', toAmt: t.toAmt ?? '', manualTo: true, cat: t.cat || '', d: t.d, note: t.note || '', rep: '', pick: false, fresh: true };
  else {
    const c = cat && catMap.get(cat), tt = type || (c?.type === 'inc' ? 'i' : 'e');
    // the account this category was last paid from, else the last used one
    let a = null; if (c) { const fam = new Set([cat, ...S.cats.filter(x => x.parent === cat).map(x => x.id)]), last = sortedTx().find(x => fam.has(x.cat) && accMap.has(x.acc) && !accMap.get(x.acc).x); a = last && accMap.get(last.acc); }
    a = a || accs.find(x => x.id === L.lastAcc) || accs[0];
    F = { id: null, t: tt, acc: a.id, cur: a.cur, expr: '', debit: '', manual: false, to: (accs.find(x => x.id !== a.id) || a).id, toAmt: '', manualTo: false, cat: cat || '', d: today(), note: '', rep: '', pick: false };
  }
  drawTx();
}
function drawPick() {
  const type = F.t === 'i' ? 'inc' : 'exp';
  $('#sheet').classList.remove('calc');
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="F.pick=F.then=false;drawTx()" aria-label="Назад">${ic('chevron-left')}</button><b>${type === 'exp' ? 'Куда потратили' : 'Откуда доход'}</b><span class="ib"></span></div>
  <div class="cg" style="margin-top:14px">${topCats(type).map(c => `<button onclick="pickCat('${c.id}')"><div class="ci" style="background:${catColor(c)}">${ic(catIcon(c))}</div><div class="nm">${esc(c.name)}</div></button>`).join('')}</div>`;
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
  const side = foreign ? ['debit', F.t === 'i' ? 'Зачислится' : 'Спишется', F.debit, a.cur] : isX ? ['toAmt', 'Поступит', F.toAmt, b.cur] : null;
  $('#sheetBody').innerHTML = `<div class="r"><button class="ib" onclick="closeSheet()" aria-label="Закрыть">${ic('x')}</button><div class="seg">${[['e', 'Расход'], ['i', 'Доход'], ['x', 'Обмен']].map(([k, n]) => `<button class="${F.t === k ? 'on' : ''}" onclick="fset('t','${k}')">${n}</button>`).join('')}</div>${F.id ? `<button class="ib" onclick="delTx()" aria-label="Удалить">${ic('trash')}</button>` : '<span class="ib"></span>'}</div>
  <div class="ft">${accBox('acc', F.acc, F.t === 'i' ? 'На счёт' : 'Со счёта')}
  ${isX ? accBox('to', F.to, 'На счёт') : `<button class="fb" style="${top ? 'background:' + catColor(top) : ''}" onclick="F.pick=true;drawTx()">${ic(top ? catIcon(top) : 'category')}<div><small>${F.t === 'i' ? 'Источник' : 'Категория'}</small><b>${top ? esc(top.name) : 'Выбрать'}</b></div></button>`}</div>
  ${kids.length ? `<div class="scroll subs">${kids.map(k => `<button class="pill ln2" style="${F.cat === k.id ? `background:${catColor(top)};border-color:${catColor(top)}` : ''}" onclick="F.cat=F.cat==='${k.id}'?'${top.id}':'${k.id}';drawTx()">${esc(k.name)}</button>`).join('')}</div>` : ''}
  <div class="am"><div style="font-size:${F.expr.length > 12 ? 28 : 44}px">${esc(pretty || '0')} <span class="mut" style="font-size:24px">${cs}</span></div>
  <div class="eq">${hasOp ? `= ${num(amount, F.cur)} ${cs}` : ''}</div>
  <div class="eq">${side ? `<button class="pill" onclick="editSide('${side[0]}')">${side[1]} ${side[2] === '' ? '—' : num(side[2], side[3])} ${sym(side[3])} ${ic('pencil')}</button>` : ''}</div></div>
  ${F.noteOn || F.note ? `<input class="search" id="fNote" value="${att(F.note)}" placeholder="Что, где, для кого" oninput="F.note=this.value" onkeydown="if(event.key==='Enter')this.blur()">` : ''}
  <div class="chips fx">${dateBox(F.d, 'if(this.value)F.d=this.value;drawTx()')}${F.noteOn || F.note ? '' : `<button class="pill ln2" onclick="F.noteOn=true;drawTx();document.querySelector('#fNote').focus()">${ic('pencil')} Заметка</button>`}${!F.id && F.t === 'e' ? `<span class="pill ln2" style="position:relative">${ic('repeat')} ${F.rep ? EVERY[F.rep] : 'Повтор'}${over('F.rep=this.value;drawTx()', [['', 'Не повторять'], ...Object.entries(EVERY)], F.rep)}</span>` : ''}</div>
  <div class="kp">${K('÷', null, 'op')}${K('7')}${K('8')}${K('9')}${K('bs', ic('backspace'), 'op')}
  ${K('×', null, 'op')}${K('4')}${K('5')}${K('6')}${isX ? '<span></span>' : `<span class="cu">${cs}${ic('chevron-down')}${over('setCur(this.value)', curs.map(x => [x, sym(x) === x ? x : x + ' · ' + sym(x)]), F.cur)}</span>`}
  ${K('-', '−', 'op')}${K('1')}${K('2')}${K('3')}${K('ok', ic('check'), 'ok')}
  ${K('+', null, 'op')}${K('0', null, 'zero')}${K(',')}</div>`;
  $('#sheet').classList.add('calc'); sheetOpen(); const s = $('#sheetBody .subs'); if (s) s.scrollLeft = sx;
}
function key(k) {
  let e = F.expr; if (k === 'ok') return saveCalc(); if (k !== 'bs' && !/^[0-9,+\-×÷]$/.test(k)) return;
  if (F.fresh && /^[0-9,]$/.test(k)) e = ''; // an existing amount is replaced by the first digit, not continued
  F.fresh = false;
  if (k === 'bs') e = e.slice(0, -1);
  else if (OPS.test(k)) { if (!e) return; e = OPS.test(e.slice(-1)) ? e.slice(0, -1) + k : e + k; }
  else if (k === ',') { const last = e.split(OPS).pop(); if (last.includes(',')) return; e += last ? ',' : '0,'; }
  else if (e.length < 24) e = /(^|[+\-×÷])0$/.test(e) ? e.slice(0, -1) + k : e + k;
  F.expr = e; F.manual = F.manualTo = false; drawTx();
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
  t.d = F.d; t.note = F.note.trim(); t.u = Date.now(); if (!old) { S.tx.push(t); month = t.d.slice(0, 7); }
  if (F.rep && !old && F.t === 'e') S.rec.push({ id: uid(), name: t.note || catName(t.cat), acc: t.acc, amt: t.amt, cat: t.cat, every: F.rep, day: +t.d.slice(8), next: nextDate(t.d, F.rep, +t.d.slice(8)), active: true, u: Date.now() });
  L.lastAcc = F.acc; saveL(); save(); const rep = F.rep; closeSheet(); render(); toast(rep ? 'Сохранено, повтор настроен' : 'Сохранено'); return true;
}
function delTx() { const t = S.tx.find(x => x.id === F.id); if (!t || !confirm('Удалить эту операцию?')) return; t.x = 1; t.u = Date.now(); save(); closeSheet(); render(); toast('Удалено'); }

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
  <div class="card" style="margin:14px 0;padding:4px 14px">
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
  ${L.lastSync ? `<div class="card" style="margin:14px 0;padding:2px 14px">${setRow('refresh', 'Синхронизировать при открытии', 'с первого нажатия, раз в час', 'L.noAuto=!L.noAuto;saveL();render()', L.noAuto ? 'выкл' : '<span class="pos">вкл</span>')}</div>` : ''}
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
let swReg = null;
(async function start() {
  try { Object.assign(L, JSON.parse(localStorage.getItem('budget.local') || '{}')); } catch (e) { }
  try { const d = await dbGet('state'); if (d) S = Object.assign(S, d); } catch (e) { toast('Хранилище недоступно: ' + e.message); }
  if (L.tok && L.tok.e > Date.now() + 60000) { gTok = L.tok.t; gExp = L.tok.e; }
  reindex(); lock(); runRec(); await loadImp(); render(); remind();
  $('#stmt').onchange = e => { const f = e.target.files[0]; if (f) onStmtFile(f); };
  if (Date.now() - (S.ratesAt || 0) > 6 * 3600e3) fetchRates();
  if (tokOk()) syncNow(false); else if (L.lastSync && !L.noAuto) loadGis().catch(() => { });
  if (S.accounts.length) navigator.storage?.persist?.().catch(() => { }); // ask the browser not to clear the data when space is low
  addEventListener('resize', () => { clearTimeout(window._r); window._r = setTimeout(drawNav, 200); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; if ($('#sheet').classList.contains('on') || syncing) return toast('Обновление готово, откроется при следующем запуске'); flush().then(() => location.reload()); });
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
    const btn = (t, n, cls) => `<button class="btn ${cls}" data-k="${k}" onclick="editDebt(null,'${t}',this.dataset.k)">${n}</button>`;
    const list = sortedTx().filter(t => DEBT[t.t] && (t.who || '').trim().toLowerCase() === p.k);
    return `<div class="nrw"><div class="r">${bk('debts')}<b>${esc(p.name)}</b><span class="ib"></span></div>
    <div style="text-align:center;margin:22px 0 16px"><div class="mut">${owes ? 'Должен мне' : iowe ? 'Я должен' : 'Долгов нет'}</div><div class="big" style="font-size:30px">${netHtml(p)}</div></div>
    <div class="two">${iowe && !owes ? btn('p', 'Вернул', '') + btn('b', 'Взял ещё', 'sec') : btn('r', 'Вернули', '') + btn('l', 'Дал ещё', 'sec')}</div>
    ${owes ? `<button class="btn sec" style="margin:0 0 14px" data-k="${k}" onclick="writeOff(this.dataset.k)">Списать в расходы</button>` : ''}
    <div class="card" style="padding:4px 14px">${list.map(txRow).join('')}</div></div>`;
  }
  const { mine, theirs } = debtTotals(), open = all.filter(p => Object.values(p.net).some(v => Math.abs(v) > 0.004)).sort((a, b) => a.first < b.first ? -1 : 1), closed = all.filter(p => !open.includes(p)).sort((a, b) => a.last < b.last ? 1 : -1);
  const row = p => `<button class="tx" data-k="${att(p.k)}" onclick="go('debts',this.dataset.k)">${box('user')}<div class="n">${esc(p.name)}<small>с ${dm(p.first)}${p.last !== p.first ? ' · последняя операция ' + dm(p.last) : ''}</small></div><div class="a">${netHtml(p)}</div></button>`;
  return `<div class="nrw"><div class="h">Долги</div>
  <div class="two" style="margin:12px 0"><div class="card"><small class="mut">Мне должны</small><div style="font-size:20px;font-weight:700" class="pos">${sums(mine) || '—'}</div></div>
  <div class="card"><small class="mut">Я должен</small><div style="font-size:20px;font-weight:700" class="${sums(theirs) ? 'neg' : ''}">${sums(theirs) || '—'}</div></div></div>
  <div class="two" style="margin-bottom:14px"><button class="btn" onclick="editDebt(null,'l')">Дал в долг</button><button class="btn sec" onclick="editDebt(null,'b')">Взял в долг</button></div>
  <div class="card" style="padding:4px 14px">${open.map(row).join('') || '<p class="mut">Открытых долгов нет.</p>'}</div>
  ${closed.length ? `<div class="day">Закрытые</div><div class="card" style="padding:4px 14px">${closed.map(row).join('')}</div>` : ''}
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
  }, t && (() => { if (!confirm('Удалить эту запись о долге?')) return; t.x = 1; t.u = Date.now(); save(); closeSheet(); render(); }));
}
