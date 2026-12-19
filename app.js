'use strict';
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const pn = s => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
const r2 = n => Math.round(n * 100) / 100;
const live = a => a.filter(x => !x.x);
const byOrder = (a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name);
const BASE = 'KGS';
const SYM = { KGS: 'сом', USD: '$', EUR: '€', TRY: '₺', THB: '฿', RUB: '₽', KZT: '₸', GBP: '£', CNY: '¥' };
const CRYPTO = { ETH: 'ethereum', BTC: 'bitcoin', USDT: 'tether', SOL: 'solana', TON: 'the-open-network', BNB: 'binancecoin' };
const FALLBACK = { USD: 1, KGS: 87.45, EUR: 0.86, TRY: 43, THB: 33, RUB: 80, KZT: 520, ETH: 1 / 3000, BTC: 1 / 90000, USDT: 1 };
const PALETTE = ['#3ddc84', '#5b8cff', '#f472b6', '#fbbf24', '#a78bfa', '#fb7185', '#22d3ee', '#8b8b93'];
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
// Debts: [label, effect on the account, effect on "they owe me"]. Not expenses and not income.
const DEBT = { l: ['Дал в долг', -1, 1], r: ['Мне вернули', 1, -1], b: ['Взял в долг', 1, -1], p: ['Вернул долг', -1, 1] };
const EVERY = { week: 'Каждую неделю', month: 'Каждый месяц', year: 'Каждый год' };

/* ---------- state ---------- */
let S = { accounts: [], cats: [], tx: [], rec: [], rules: [], settings: { curs: ['KGS', 'USD', 'TRY', 'THB', 'EUR', 'RUB'], u: 0 }, rates: { ...FALLBACK }, ratesAt: 0 };
let L = { pin: null, bio: null, lockMin: 1, hide: false, gClientId: '', lastSync: 0, lastAcc: '' }; // this device only
let accMap = new Map(), catMap = new Map();
let view = 'home', month = today().slice(0, 7), repType = 'e', repYear = false, fAcc = '', search = '', open = new Set(), sub = '';

function idb() { return new Promise((res, rej) => { const r = indexedDB.open('budget', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function dbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function dbSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
let saveT = 0;
function save(noSync) { clearTimeout(saveT); saveT = setTimeout(() => dbSet('state', S).catch(e => toast('Не удалось сохранить: ' + e.message)), 200); if (!noSync) scheduleSync(); }
function saveL() { localStorage.setItem('budget.local', JSON.stringify(L)); }
function reindex() { accMap = new Map(S.accounts.map(a => [a.id, a])); catMap = new Map(S.cats.map(c => [c.id, c])); }

/* ---------- money ---------- */
const rate = c => S.rates[c] || FALLBACK[c] || 1;
const conv = (a, from, to) => from === to ? a : a / rate(from) * rate(to);
const sym = c => SYM[c] || c;
function num(n, cur) { return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: CRYPTO[cur] ? 6 : 2 }).format(n); }
function money(n, cur) { return L.hide ? '•••' : num(n, cur) + ' ' + sym(cur); }
function balances() {
  const b = new Map(S.accounts.map(a => [a.id, a.initial || 0]));
  for (const t of S.tx) { if (t.x) continue; b.set(t.acc, (b.get(t.acc) || 0) + (t.t === 'i' || DEBT[t.t]?.[1] > 0 ? t.amt : -t.amt)); if (t.t === 'x') b.set(t.to, (b.get(t.to) || 0) + t.toAmt); }
  return b;
}
const MAINC = () => S.settings.main || 'USD';
const val = t => conv(t.k || 0, BASE, MAINC());
const mm = v => money(Math.round(conv(v, BASE, MAINC())), MAINC());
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
  const want = day || dd, last = new Date(y, m + 1, 0).getDate();
  return iso(new Date(y, m, Math.min(want, last)));
}
function runRec() {
  const now = today(), ids = new Set(S.tx.map(t => t.id)); let n = 0;
  for (const r of S.rec) {
    if (r.x || !r.active) continue;
    for (let i = 0; i < 80 && r.next <= now; i++) {
      const id = r.id + ':' + r.next, a = accMap.get(r.acc);
      if (!ids.has(id) && a) { S.tx.push({ id, t: 'e', d: r.next, ts: Date.parse(r.next), acc: r.acc, amt: r.amt, cat: r.cat, k: r2(conv(r.amt, a.cur, BASE)), note: r.name, rid: r.id, u: Date.now() }); n++; }
      r.next = nextDate(r.next, r.every, r.day); r.u = Date.now();
    }
  }
  if (n) { save(); toast('Записано подписок: ' + n); }
}

/* ---------- merge (import + sync) ---------- */
function merge(R) {
  let n = 0;
  for (const k of ['accounts', 'cats', 'tx', 'rec', 'rules']) {
    const m = new Map((S[k] || []).map(x => [x.id, x]));
    for (const r of R[k] || []) { const l = m.get(r.id); if (!l || (r.u || 0) > (l.u || 0)) { m.set(r.id, r); n++; } }
    S[k] = [...m.values()];
  }
  if (R.settings && (R.settings.u || 0) > (S.settings.u || 0)) S.settings = R.settings;
  reindex(); return n;
}

/* ---------- UI shell ---------- */
let toastT = 0;
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', 2600); }
// Screens and sheets are history entries, so the phone's Back button steps back instead of leaving the app.
let popSkip = false;
function go(v, s) { const ch = v !== view || (s || '') !== sub; view = v; sub = s || ''; if (ch) history.pushState({ v: view, s: sub }, ''); render(); $('#main').scrollTop = 0; }
function sheetOpen() { const el = $('#sheet'); if (!el.classList.contains('on')) { el.classList.add('on'); history.pushState({ sheet: 1, v: view, s: sub }, ''); } }
addEventListener('popstate', e => {
  if (popSkip) { popSkip = false; return; }
  if ($('#sheet').classList.contains('on')) return closeSheet(true);
  const st = e.state || {}; view = st.v || 'home'; sub = st.s || ''; if (view === 'imp' && !IMP) view = 'more'; render();
});
function drawNav() {
  const items = [['accs', '💳', 'Счета'], ['home', '◔', 'Категории'], ['ops', '☰', 'Операции'], ['debts', '🤝', 'Долги'], ['rep', '📊', 'Обзор'], ['team', '👥', 'Команда', 1], ['subs', '🔁', 'Подписки', 1], ['more', '⋯', 'Ещё', 1]];
  $('#nav').innerHTML = '<div class="brand">T-Money</div><button class="fabb desk" onclick="openTx()">+ Добавить</button>' + items.map(([v, ic, n, desk]) =>
    `<button class="${desk ? 'desk ' : ''}${view === v ? 'on' : ''}" onclick="go('${v}')"><b>${ic}</b>${n}</button>`).join('');
}
function render() {
  reindex(); drawNav();
  const empty = !live(S.accounts).length;
  $('#main').innerHTML = empty && view !== 'sync' ? vWelcome() : ({ home: vHome, ops: vOps, rep: vRep, subs: vSubs, accs: vAccs, more: vMore, cats: vCats, curs: vCurs, sec: vSec, sync: vSync, imp: vImp, debts: vDebts, team: vTeam })[view]();
}
function txRow(t) {
  const a = accMap.get(t.acc), c = catMap.get(t.cat);
  if (DEBT[t.t]) return `<button class="tx" onclick="editDebt('${t.id}')"><div class="i">🤝</div><div class="n">${DEBT[t.t][0]}: ${esc(t.who)}<small>${esc([t.note, a?.name].filter(Boolean).join(' · '))}</small></div><div class="a ${DEBT[t.t][1] > 0 ? 'pos' : ''}">${DEBT[t.t][1] > 0 ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
  if (t.t === 'x') { const b = accMap.get(t.to); return `<button class="tx" onclick="openTx('${t.id}')"><div class="i">⇄</div><div class="n">${esc(a?.name)} → ${esc(b?.name)}<small>${esc(t.note || 'Обмен')}</small></div><div class="a">${money(t.amt, a?.cur)}<small>${money(t.toAmt, b?.cur)}</small></div></button>`; }
  const subl = [t.orig ? num(t.orig.a, t.orig.c) + ' ' + sym(t.orig.c) : '', t.note, a?.name, t.rid ? '🔁' : ''].filter(Boolean).join(' · ');
  return `<button class="tx" onclick="openTx('${t.id}')"><div class="i">${c?.icon || '•'}</div><div class="n">${esc(catName(t.cat))}<small>${esc(subl)}</small></div><div class="a ${t.t === 'i' ? 'pos' : ''}">${t.t === 'i' ? '+' : '−'}${money(t.amt, a?.cur)}</div></button>`;
}
let teamYear = true;
const yearMode = () => (repYear && view === 'rep') || (teamYear && view === 'team');
function monthNav() { const [y, m] = month.split('-').map(Number); return `<div class="r"><button class="pill" onclick="shiftMonth(-1)">‹</button><b>${yearMode() ? y : MONTHS[m - 1] + ' ' + y}</b><button class="pill" onclick="shiftMonth(1)">›</button></div>`; }
function shiftMonth(n) { const [y, m] = month.split('-').map(Number); const d = yearMode() ? new Date(y + n, m - 1, 1) : new Date(y, m - 1 + n, 1); month = iso(d).slice(0, 7); render(); }

/* ---------- views ---------- */
function vWelcome() {
  return `<div style="text-align:center;margin-top:60px"><div style="margin-bottom:4px"><img src="icon.svg" width="84" height="84" style="border-radius:22px"></div><div class="h" style="margin:10px 0">T-Money</div><p class="mut">Загрузите файл с данными из 1Money или начните с нуля.</p>
  <button class="btn" onclick="pickFile()">Загрузить файл с данными</button><button class="btn sec" onclick="seed()">Начать с нуля</button>
  <button class="btn sec" onclick="go('sync')">Уже есть данные в Google Drive</button></div>`;
}
function seed() {
  const u = Date.now(), c = (name, type, icon) => ({ id: uid(), name, type, icon, parent: null, u });
  S.accounts = [{ id: uid(), name: 'Сомы', cur: 'KGS', initial: 0, order: 0, u }, { id: uid(), name: 'Доллары', cur: 'USD', initial: 0, order: 1, u }];
  S.cats = [c('Продукты', 'exp', '🛒'), c('Кафе', 'exp', '🍜'), c('Транспорт', 'exp', '🚕'), c('Дом', 'exp', '🏠'), c('Дети', 'exp', '👶'), c('Здоровье', 'exp', '💊'), c('Другое', 'exp', '•'), c('Доход', 'inc', '💼')];
  save(); render();
}
// Main screen: every category as a circle around the month's donut. Tap a circle to enter an amount.
let showAll = false;
function monthStats(type, pre) {
  const tot = new Map(); let sum = 0;
  for (const t of S.tx) { if (t.x || t.t !== type || !t.d.startsWith(pre)) continue; const c = catMap.get(t.cat), p = c?.parent && catMap.has(c.parent) ? c.parent : t.cat, v = val(t); tot.set(p, (tot.get(p) || 0) + v); sum += v; }
  return { tot, sum };
}
const catColor = c => c?.color && !/^#0{6}$/.test(c.color) ? c.color : '#5b8cff';
function vHome() {
  const bal = balances(), M = MAINC(), total = live(S.accounts).reduce((s, a) => s + conv(bal.get(a.id) || 0, a.cur, M), 0);
  const type = repType === 'i' ? 'i' : 'e', ct = type === 'e' ? 'exp' : 'inc', { tot, sum } = monthStats(type, month), other = monthStats(type === 'e' ? 'i' : 'e', month).sum;
  const since = iso(new Date(Date.now() - 200 * 864e5)), used = new Set();
  for (const t of S.tx) if (!t.x && t.d >= since && t.cat) { used.add(t.cat); const p = catMap.get(t.cat)?.parent; if (p) used.add(p); }
  const tops = live(S.cats).filter(c => c.type === ct && (!c.parent || !catMap.has(c.parent))).sort(byOrder);
  let main = tops.filter(c => used.has(c.id) || tot.has(c.id)), rest = tops.filter(c => !main.includes(c)); if (!main.length) { main = tops; rest = []; }
  const shown = showAll ? [...main, ...rest] : main.slice(0, 15), more = tops.length - shown.length;
  const cell = c => { const v = tot.get(c.id) || 0; return `<button onclick="openTx(null,null,'${c.id}')"><div class="nm">${esc(c.name)}</div><div class="ci" style="${v ? 'background:' + catColor(c) : 'opacity:.5'}">${c.icon || '•'}</div><small class="${v ? '' : 'mut'}">${v ? money(Math.round(v), M) : '0'}</small></button>`; };
  let off = 0; const segs = [...tot].sort((a, b) => b[1] - a[1]).map(([id, v]) => { const p = sum ? v / sum * 100 : 0, s = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${catColor(catMap.get(id))}" stroke-width="3.4" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${-off}"/>`; off += p; return s; }).join('');
  const donut = `<button class="dn" onclick="repType=repType==='i'?'e':'i';render()"><svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="15.9" fill="none" stroke="#26262b" stroke-width="3.4"/>${segs}</svg><div><div><small class="mut">${type === 'e' ? 'Расходы' : 'Доходы'}</small><div class="${type === 'e' ? 'neg' : 'pos'}" style="font-size:17px;font-weight:700">${money(Math.round(sum), M)}</div><small class="${type === 'e' ? 'pos' : 'neg'}">${money(Math.round(other), M)}</small></div></div></button>`;
  const soon = iso(new Date(Date.now() + 3 * 864e5)), due = live(S.rec).filter(r => r.active && r.next <= soon).sort((a, b) => a.next < b.next ? -1 : 1);
  const qn = IMP ? impList().filter(i => i.q || (i.sub && !i.sub.ans)).length : 0, ds = debtSummary();
  return `<div class="r"><button class="i" onclick="go('more')" aria-label="Настройки">👤</button><div style="text-align:center"><small class="mut">Все счета</small><div style="font-size:19px;font-weight:700">${money(total, M)}</div></div><button class="i" onclick="go('sync')" aria-label="Синхронизация">${L.lastSync ? '☁' : '⚠'}</button></div>
  <div style="margin:12px 0 16px">${monthNav()}</div>
  <div class="cg">${donut}${shown.map(cell).join('')}${more > 0 || showAll ? `<button onclick="showAll=!showAll;render()"><div class="nm">${showAll ? 'Свернуть' : 'Ещё ' + more}</div><div class="ci">${showAll ? '⌃' : '⌄'}</div><small class="mut">&nbsp;</small></button>` : ''}</div>
  <small class="mut" style="display:block;text-align:center;margin:14px 0">Нажмите на категорию, чтобы записать ${type === 'e' ? 'расход' : 'доход'}. Круг в центре переключает расходы и доходы.</small>
  ${IMP ? `<button class="card" style="display:block;width:100%;text-align:left;margin-bottom:10px;border:1px solid #534AB7" onclick="go('imp')"><b>🏦 Выписка ${esc(IMP.bank)}</b><small class="mut" style="display:block">${qn ? 'Вопросов по спорным операциям: ' + qn + ' — ответить' : 'Проверить и добавить операции'}</small></button>` : ''}
  ${due.length ? `<div class="card" style="padding:10px 14px;margin-bottom:10px"><div class="r"><b>🔔 Скоро спишется</b><button class="mut" onclick="go('subs')">все ›</button></div>${due.map(recRow).join('')}</div>` : ''}
  ${ds ? `<button class="card" style="display:block;width:100%;text-align:left;margin-bottom:10px" onclick="go('debts')"><b>🤝 Долги</b><small class="mut" style="display:block">${esc(ds)}</small></button>` : ''}
  <button class="btn sec" style="margin-top:4px" onclick="pickStmt()">🏦 Загрузить выписку банка</button>
  <button class="fab plus" onclick="openTx()" aria-label="Добавить">+</button>`;
}
function recRow(r) { const a = accMap.get(r.acc), [, m, d] = r.next.split('-'); return `<button class="tx" onclick="editRec('${r.id}')"><div class="i">${catMap.get(r.cat)?.icon || '🔁'}</div><div class="n">${esc(r.name)}<small>${+d} ${MONTHS[+m - 1].toLowerCase().slice(0, 3)} · ${esc(a?.name)}${r.active ? '' : ' · пауза'}</small></div><div class="a">${money(r.amt, a?.cur)}</div></button>`; }
function vOps() {
  const accs = live(S.accounts).sort(byOrder), q = search.trim().toLowerCase();
  let list = sortedTx().filter(t => (!fAcc || t.acc === fAcc || t.to === fAcc));
  list = q ? list.filter(t => (t.note || '').toLowerCase().includes(q) || (t.who || '').toLowerCase().includes(q) || catName(t.cat).toLowerCase().includes(q)).slice(0, 300) : list.filter(t => t.d.startsWith(month));
  let html = '', day = '';
  for (const t of list) { if (t.d !== day) { day = t.d; const [y, m, d] = day.split('-'); html += `<div class="day">${+d} ${MONTHS[+m - 1].toLowerCase()} ${y}${day === today() ? ' · сегодня' : ''}</div>`; } html += txRow(t); }
  return `<div class="h">Операции</div><input class="search" placeholder="Поиск по заметкам и категориям" value="${esc(search)}" oninput="search=this.value;clearTimeout(window._s);window._s=setTimeout(()=>{render();const e=document.querySelector('.search');e.focus();e.setSelectionRange(e.value.length,e.value.length)},350)">
  <div class="chips" style="margin-bottom:12px"><button class="pill ${fAcc ? '' : 'on'}" onclick="fAcc='';render()">Все</button>${accs.map(a => `<button class="pill ${fAcc === a.id ? 'on' : ''}" onclick="fAcc='${a.id}';render()">${esc(a.name)}</button>`).join('')}</div>
  ${q ? `<small class="mut">Найдено: ${list.length}${list.length === 300 ? '+' : ''}</small>` : monthNav()}${html || '<p class="mut" style="margin-top:20px">Операций нет.</p>'}`;
}
function vRep() {
  const pre = repYear ? month.slice(0, 4) : month, type = repType, tot = new Map(); let sum = 0;
  for (const t of S.tx) {
    if (t.x || t.t !== type || !t.d.startsWith(pre)) continue;
    const c = catMap.get(t.cat), p = c?.parent && catMap.has(c.parent) ? c.parent : t.cat, v = t.k || 0;
    if (!tot.has(p)) tot.set(p, { v: 0, kids: new Map() });
    const o = tot.get(p); o.v += v; if (p !== t.cat) o.kids.set(t.cat, (o.kids.get(t.cat) || 0) + v); sum += v;
  }
  const rows = [...tot].sort((a, b) => b[1].v - a[1].v); let off = 0;
  const segs = rows.slice(0, 7).map(([, o], i) => { const p = sum ? o.v / sum * 100 : 0, s = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${PALETTE[i]}" stroke-width="5" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${-off}"/>`; off += p; return s; }).join('');
  return `<div class="r" style="margin-bottom:10px"><span class="h">Обзор</span><button class="pill" onclick="go('team')">👥 Команда ›</button></div>${monthNav()}
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${type === 'e' ? 'on' : ''}" onclick="repType='e';render()">Расходы</button><button class="pill ${type === 'i' ? 'on' : ''}" onclick="repType='i';render()">Доходы</button><button class="pill ${repYear ? 'on' : ''}" onclick="repYear=!repYear;render()">За год</button></div>
  <div class="cols"><div class="donut"><svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="15.9" fill="none" stroke="#26262b" stroke-width="5"/>${segs}</svg><div><div><div style="font-size:16px;font-weight:700">${mm(sum)}</div></div></div></div>
  <div class="card">${rows.map(([id, o], i) => { const c = catMap.get(id), pc = sum ? Math.round(o.v / sum * 100) : 0, op = open.has(id);
    return `<button style="width:100%;text-align:left;margin-bottom:10px" onclick="open.has('${id}')?open.delete('${id}'):open.add('${id}');render()"><div class="r"><span>${c?.icon || '•'} ${esc(c?.name || 'Без категории')} ${o.kids.size ? (op ? '▾' : '▸') : ''}</span><b>${mm(o.v)} · ${pc}%</b></div><div class="bar" style="margin-top:5px"><i style="width:${pc}%;background:${PALETTE[Math.min(i, 7)]}"></i></div>
    ${op ? [...o.kids].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="r mut" style="padding:4px 0 0 22px"><span>${esc(catMap.get(k)?.name)}</span><span>${mm(v)}</span></div>`).join('') : ''}</button>`; }).join('') || '<p class="mut">За этот период данных нет.</p>'}</div></div>
  <small class="mut" style="display:block;margin-top:10px">Суммы пересчитаны по курсу на день операции.</small>`;
}
function vSubs() {
  const list = live(S.rec).sort((a, b) => (b.active - a.active) || (a.next < b.next ? -1 : 1)), per = {};
  for (const r of list) if (r.active) { const c = accMap.get(r.acc)?.cur || '?', f = r.every === 'week' ? 52 / 12 : r.every === 'year' ? 1 / 12 : 1; per[c] = (per[c] || 0) + r.amt * f; }
  const tot = Object.entries(per).reduce((s, [c, v]) => s + conv(v, c, BASE), 0);
  return `<div class="r"><span class="h">Подписки</span><button class="pill" onclick="editRec()">+ Новая</button></div>
  <div class="card" style="margin:12px 0"><small class="mut">В месяц</small><div class="r" style="flex-wrap:wrap">${Object.entries(per).map(([c, v]) => `<div style="font-size:22px;font-weight:700">${money(v, c)}</div>`).join('') || '—'}</div><small class="mut">≈ ${money(tot, BASE)} всего · ${list.filter(r => r.active).length} активных</small></div>
  <div class="card" style="padding:4px 14px">${list.map(recRow).join('') || '<p class="mut">Подписок нет.</p>'}</div>`;
}
function vAccs() {
  const bal = balances(), accs = live(S.accounts).sort(byOrder), total = accs.reduce((s, a) => s + conv(bal.get(a.id), a.cur, BASE), 0);
  return `<div class="r"><span class="h">Счета</span><button class="pill" onclick="editAcc()">+ Счёт</button></div>
  <div style="margin:12px 0"><small class="mut">Всего</small><div class="big" style="font-size:30px">${mm(total)}</div></div>
  ${accs.map((a, i) => `<button class="card ${i ? '' : 'grad'}" style="display:block;width:100%;text-align:left;margin-bottom:10px" onclick="editAcc('${a.id}')"><div class="r"><b>${esc(a.name)}</b><small>${a.cur}${CRYPTO[a.cur] ? ' · крипто' : ''}</small></div><div style="font-size:24px;font-weight:700;margin-top:8px">${money(bal.get(a.id), a.cur)}</div>${a.cur !== BASE ? `<small style="opacity:.75">≈ ${money(conv(bal.get(a.id), a.cur, BASE), BASE)}</small>` : ''}</button>`).join('')}`;
}
function cycleMain() { const l = ['USD', 'KGS', 'EUR', 'RUB'], i = l.indexOf(MAINC()); S.settings.main = l[(i + 1) % l.length]; S.settings.u = Date.now(); save(); render(); }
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
const NOISE = new Set(['video', 'videos', 'видео', 'оплата', 'payment', 'за', 'for', 'и', 'editing', 'dubbing', 'shorts', 'short', 'with', 'english', 'монтаж', 'the', 'and', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', ...MONTHS.map(m => m.toLowerCase())]);
// "3 videos Noman" -> "Noman": the person is what is left of the note without numbers and filler words.
const noteWords = note => (note || '').split(/[\s,.;:+/()\-]+/).filter(w => w.length >= 3 && !/\d/.test(w) && !NOISE.has(w.toLowerCase()));
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
function addPerson() { const v = (prompt('Имя человека, как вы пишете его в заметках') || '').trim(); if (!v) return; S.settings.people = [...new Set([...(S.settings.people || []), v])]; S.settings.u = Date.now(); save(); render(); }
function teamCats() { const tops = live(S.cats).filter(c => c.type === 'exp' && (!c.parent || !catMap.has(c.parent))).sort(byOrder); return { tops, ids: S.settings.team || tops.filter(c => /stock photo|video editing/i.test(c.name)).map(c => c.id) }; }
function teamToggle(id) { const { ids } = teamCats(); S.settings.team = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]; S.settings.u = Date.now(); save(); render(); }
function vTeam() {
  const pre = teamYear ? month.slice(0, 4) : month, { tops, ids } = teamCats(), G = new Map(); let sum = 0;
  const names = new Map((S.settings.people || []).map(p => [p.toLowerCase(), p])), freq = new Map();
  for (const c of live(S.cats)) if (c.parent && ids.includes(c.parent)) { const w = noteWords(c.name)[0]; if (w) names.set(w.toLowerCase(), w); }
  for (const t of S.tx) { if (t.x || t.t !== 'e' || !ids.includes(t.cat)) continue; for (const w of new Set(noteWords(t.note))) if (/^[A-ZА-ЯЁ]/.test(w)) freq.set(w, (freq.get(w) || 0) + 1); }
  for (const [w, n] of freq) if (n >= 3 && !names.has(w.toLowerCase())) names.set(w.toLowerCase(), w);
  const personOf = note => { for (const w of noteWords(note)) if (names.has(w.toLowerCase())) return names.get(w.toLowerCase()); return 'Без имени'; };
  for (const t of S.tx) {
    if (t.x || t.t !== 'e' || !t.d.startsWith(pre)) continue; const c = catMap.get(t.cat); if (!c) continue;
    const top = c.parent && catMap.has(c.parent) ? c.parent : c.id; if (!ids.includes(top)) continue;
    const name = top !== c.id ? c.name : personOf(t.note), g = G.get(top) || G.set(top, { v: 0, p: new Map() }).get(top), p = g.p.get(name) || g.p.set(name, { v: 0, n: 0, vid: 0, vv: 0, last: '' }).get(name), v = t.k || 0;
    g.v += v; p.v += v; p.n++; sum += v; if (t.d > p.last) p.last = t.d; const m = /(\d+)\s*(videos?|видео)/i.exec(t.note || ''); if (m) { p.vid += +m[1]; p.vv += v; }
  }
  const blocks = [...G].sort((a, b) => b[1].v - a[1].v).map(([id, g]) => { const c = catMap.get(id);
    return `<div class="card" style="padding:10px 14px;margin-bottom:10px"><div class="r" style="margin-bottom:4px"><b>${c.icon || ''} ${esc(c.name)}</b><b>${mm(g.v)}</b></div>${[...g.p].sort((a, b) => b[1].v - a[1].v).map(([name, p]) => { const pc = g.v ? Math.round(p.v / g.v * 100) : 0;
      return `<button class="tx" data-q="${esc(name === 'Без имени' ? c.name : name)}" onclick="search=this.dataset.q;go('ops')"><div class="n">${esc(name)}<small>${p.n} ${plural(p.n, 'выплата', 'выплаты', 'выплат')} · последняя ${p.last.slice(8)}.${p.last.slice(5, 7)}${p.vid ? ' · ' + p.vid + ' видео, ' + mm(p.vv / p.vid) + ' за видео' : ''}</small><div class="bar" style="margin-top:5px"><i style="width:${pc}%;background:${catColor(c)}"></i></div></div><div class="a">${mm(p.v)}<small>${pc}%</small></div></button>`; }).join('')}</div>`; }).join('');
  return `<div class="r" style="margin-bottom:10px"><button class="pill" onclick="history.back()">‹ Назад</button><b>Команда и выплаты</b><span style="width:60px"></span></div>${monthNav()}
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${teamYear ? '' : 'on'}" onclick="teamYear=false;render()">За месяц</button><button class="pill ${teamYear ? 'on' : ''}" onclick="teamYear=true;render()">За год</button></div>
  <div style="text-align:center;margin-bottom:14px"><small class="mut">Всего выплачено</small><div class="big" style="font-size:30px">${mm(sum)}</div></div>
  ${blocks || '<p class="mut" style="text-align:center">За этот период выплат нет.</p>'}
  <small class="mut" style="display:block;margin:14px 0 8px">Какие категории считать командой:</small>
  <div class="chips">${tops.map(c => `<button class="pill ${ids.includes(c.id) ? 'on' : ''}" onclick="teamToggle('${c.id}')">${c.icon || ''} ${esc(c.name)}</button>`).join('')}</div>
  <small class="mut" style="display:block;margin-top:10px"><button class="pill" onclick="addPerson()">+ Имя</button> Человек берётся из подкатегории, а если её нет — из имени в заметке. Имена, которые повторяются, я нахожу сам; остальные добавьте кнопкой. Напишите в заметке «3 videos Noman», и я посчитаю цену одного видео. Нажмите на строку, чтобы увидеть все выплаты.</small>`;
}
function setRow(ic, n, s, fn, right) { return `<button class="set" onclick="${fn}"><div class="i">${ic}</div><div class="n">${n}<small>${s}</small></div><span class="mut">${right || '›'}</span></button>`; }
function vMore() {
  return `<div class="h">Ещё</div><div class="card" style="margin:12px 0;padding:4px 14px">
  ${setRow('☁', 'Google Drive', L.lastSync ? 'синхронизировано ' + new Date(L.lastSync).toLocaleString('ru-RU') : 'не настроено', "go('sync')")}
  ${setRow('🏦', 'Импорт выписки банка', 'MBank (.xls), Demir (.pdf), долларовая карта (.xml)', 'pickStmt()')}
  ${setRow('👤', 'Мои имена в выписках', (S.settings.own || []).length ? 'переводы от этих имён — это я себе' : 'не заданы', 'editOwn()')}
  ${setRow('📥', 'Загрузить файл с данными', '1Money или резервная копия', 'pickFile()')}
  ${setRow('💾', 'Сохранить резервную копию', 'файл со всеми данными', 'exportFile()')}</div>
  <div class="card" style="padding:4px 14px">
  ${setRow('💳', 'Счета', live(S.accounts).length + ' шт.', "go('accs')")}
  ${setRow('🤝', 'Долги', debtSummary() || 'никто не должен', "go('debts')")}
  ${setRow('👥', 'Команда и выплаты', 'кому и сколько заплачено', "go('team')")}
  ${setRow('🔁', 'Подписки', live(S.rec).filter(r => r.active).length + ' активных', "go('subs')")}
  ${setRow('🗂', 'Категории', live(S.cats).length + ' шт.', "go('cats')")}
  ${setRow('💱', 'Валюты и курсы', S.ratesAt ? 'обновлены ' + new Date(S.ratesAt).toLocaleDateString('ru-RU') : 'курсы примерные — нет связи', "go('curs')")}
  ${setRow('💵', 'Главная валюта', 'в ней показаны итоги и категории', 'cycleMain()', MAINC())}
  ${setRow('🔔', 'Напоминать о подписках', 'за день до списания, когда открываете приложение', 'toggleRemind()', L.remind ? 'вкл' : 'выкл')}
  ${setRow('🔒', 'Защита', L.pin ? 'код включён' : 'выключена', "go('sec')")}</div>`;
}
function vCats() {
  const type = sub || 'exp', all = live(S.cats).filter(c => c.type === type), tops = all.filter(c => !c.parent || !catMap.has(c.parent)).sort(byOrder);
  return `<div class="r"><button class="pill" onclick="go('more')">‹ Назад</button><b>Категории</b><button class="pill" onclick="editCat(null,'${type}')">+ Новая</button></div>
  <div class="chips" style="justify-content:center;margin:12px 0"><button class="pill ${type === 'exp' ? 'on' : ''}" onclick="go('cats','exp')">Расходы</button><button class="pill ${type === 'inc' ? 'on' : ''}" onclick="go('cats','inc')">Доходы</button></div>
  <div class="card" style="padding:4px 14px">${tops.map(p => `<button class="set" onclick="editCat('${p.id}')"><div class="i">${p.icon || '•'}</div><div class="n">${esc(p.name)}<small>${all.filter(c => c.parent === p.id).sort(byOrder).map(c => esc(c.name)).join(', ')}</small></div><span class="mut">›</span></button>`).join('')}</div>
  <small class="mut" style="display:block;margin-top:10px">Подкатегорию можно открыть через поиск в «Операциях» или создать новую с выбором родителя.</small>`;
}
function vCurs() {
  const used = [...new Set([BASE, 'USD', ...S.settings.curs, ...S.accounts.map(a => a.cur)])];
  return `<div class="r"><button class="pill" onclick="go('more')">‹ Назад</button><b>Валюты и курсы</b><button class="pill" onclick="fetchRates(1)">↻ Обновить</button></div>
  <div class="card" style="margin:12px 0;padding:4px 14px">${used.map(c => `<div class="set"><div class="n"><b>${c}</b> ${sym(c) !== c ? '· ' + sym(c) : ''}<small>1 ${c} = ${num(conv(1, c, BASE), 'x')} сом</small></div>${S.settings.curs.includes(c) && !S.accounts.some(a => a.cur === c && !a.x) && c !== BASE ? `<button class="mut" onclick="S.settings.curs=S.settings.curs.filter(x=>x!=='${c}');S.settings.u=Date.now();save();render()">убрать</button>` : ''}</div>`).join('')}</div>
  <button class="btn sec" onclick="addCur()">+ Добавить валюту</button>
  <small class="mut" style="display:block;margin-top:10px">${S.ratesAt ? 'Курсы обновлены ' + new Date(S.ratesAt).toLocaleString('ru-RU') : 'Курсы примерные: ещё ни разу не обновлялись.'}</small>`;
}
function addCur() { form('Новая валюта', [{ k: 'c', label: 'Код (например TRY, AED, BTC)', value: '' }], v => { const c = v.c.trim().toUpperCase(); if (!/^[A-Z]{3,5}$/.test(c)) return toast('Введите код из 3–5 букв'); if (!S.settings.curs.includes(c)) S.settings.curs.push(c); S.settings.u = Date.now(); save(); closeSheet(); render(); fetchRates(); }); }

/* ---------- generic form sheet ---------- */
let formCb = null, formDel = null;
function form(title, fields, onSave, onDelete, delLabel) {
  formCb = onSave; formDel = onDelete;
  $('#sheetBody').innerHTML = `<div class="r"><button onclick="closeSheet()">✕</button><b>${esc(title)}</b><span style="width:14px"></span></div><div class="card" style="margin-top:16px;padding:2px 14px">${fields.map(f => `<div class="fld"><label>${esc(f.label)}</label>${f.options
    ? `<select data-k="${f.k}">${f.options.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
    : `<input data-k="${f.k}" type="${f.type || 'text'}" ${f.mode ? `inputmode="${f.mode}"` : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.ph || '')}">`}</div>`).join('')}</div>
  <button class="btn" onclick="formSave()">Сохранить</button>${onDelete ? `<button class="btn dng" onclick="formDel()">${esc(delLabel || 'Удалить')}</button>` : ''}`;
  sheetOpen();
}
function formSave() { const v = {}; document.querySelectorAll('#sheetBody [data-k]').forEach(e => v[e.dataset.k] = e.value); formCb(v); }
function closeSheet(pop) { const was = $('#sheet').classList.contains('on'); $('#sheet').classList.remove('on'); $('#sheetBody').innerHTML = ''; if (was && !pop && history.state?.sheet) { popSkip = true; history.back(); } }
const curOpts = () => [...new Set([BASE, 'USD', ...S.settings.curs, ...S.accounts.map(a => a.cur), 'ETH', 'BTC', 'USDT'])].map(c => [c, c]);
const accOpts = () => live(S.accounts).sort(byOrder).map(a => [a.id, a.name]);
function catOpts(type) { const all = live(S.cats).filter(c => c.type === type), out = []; for (const p of all.filter(c => !c.parent || !catMap.has(c.parent)).sort(byOrder)) { out.push([p.id, p.name]); for (const c of all.filter(c => c.parent === p.id).sort(byOrder)) out.push([c.id, '   ' + p.name + ' / ' + c.name]); } return out; }

function editAcc(id) {
  const a = id && accMap.get(id), bal = a ? balances().get(id) : 0;
  form(a ? 'Счёт' : 'Новый счёт', [{ k: 'name', label: 'Название', value: a?.name || '' }, { k: 'cur', label: 'Валюта', value: a?.cur || BASE, options: curOpts() }, { k: 'bal', label: 'Остаток сейчас', value: a ? r2(bal * 1e4) / 1e4 : 0, mode: 'decimal' }], v => {
    if (!v.name.trim()) return toast('Введите название'); const nb = pn(v.bal) || 0;
    if (a) { Object.assign(a, { name: v.name.trim(), cur: v.cur, initial: (a.initial || 0) + (nb - bal), u: Date.now() }); }
    else S.accounts.push({ id: uid(), name: v.name.trim(), cur: v.cur, initial: nb, order: S.accounts.length, u: Date.now() });
    save(); closeSheet(); render(); if (CRYPTO[v.cur]) fetchRates();
  }, a && (() => { if (S.tx.some(t => !t.x && (t.acc === id || t.to === id))) return toast('На счёте есть операции — удалить нельзя'); a.x = 1; a.u = Date.now(); save(); closeSheet(); render(); }));
}
function editCat(id, type) {
  const c = id && catMap.get(id); type = c?.type || type || 'exp';
  const parents = [['', '— нет (главная категория) —'], ...live(S.cats).filter(x => x.type === type && !x.parent && x.id !== id).sort(byOrder).map(x => [x.id, x.name])];
  form(c ? 'Категория' : 'Новая категория', [{ k: 'name', label: 'Название', value: c?.name || '' }, { k: 'icon', label: 'Значок (эмодзи)', value: c?.icon || '' }, { k: 'parent', label: 'Входит в', value: c?.parent || '', options: parents }], v => {
    if (!v.name.trim()) return toast('Введите название');
    if (c) Object.assign(c, { name: v.name.trim(), icon: v.icon.trim() || '•', parent: v.parent || null, u: Date.now() });
    else S.cats.push({ id: uid(), name: v.name.trim(), type, icon: v.icon.trim() || '•', parent: v.parent || null, order: 999, u: Date.now() });
    save(); closeSheet(); render();
  }, c && (() => { if (S.tx.some(t => !t.x && t.cat === id) || S.cats.some(x => !x.x && x.parent === id)) return toast('Категория используется — удалить нельзя'); c.x = 1; c.u = Date.now(); save(); closeSheet(); render(); }));
}
function editRec(id) {
  const r = id && S.rec.find(x => x.id === id);
  form(r ? 'Подписка' : 'Новая подписка', [{ k: 'name', label: 'Название', value: r?.name || '' }, { k: 'amt', label: 'Сумма', value: r?.amt ?? '', mode: 'decimal' }, { k: 'acc', label: 'Со счёта', value: r?.acc || L.lastAcc, options: accOpts() }, { k: 'cat', label: 'Категория', value: r?.cat || '', options: catOpts('exp') },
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
  reindex(); const accs = live(S.accounts).sort(byOrder); if (!accs.length) return toast('Сначала добавьте счёт');
  const t = id && S.tx.find(x => x.id === id);
  if (t && DEBT[t.t]) return editDebt(id);
  if (t) F = { id, t: t.t, acc: t.acc, cur: t.orig ? t.orig.c : accMap.get(t.acc).cur, expr: String(t.orig ? t.orig.a : t.amt).replace('.', ','), debit: t.amt, manual: !!t.orig, to: t.to || '', toAmt: t.toAmt ?? '', manualTo: true, cat: t.cat || '', d: t.d, note: t.note || '', rep: '', pick: false, old: t };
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
  const type = F.t === 'i' ? 'inc' : 'exp', tops = live(S.cats).filter(c => c.type === type && (!c.parent || !catMap.has(c.parent))).sort(byOrder);
  $('#sheetBody').innerHTML = `<div class="r"><button onclick="F.pick=false;F.then=false;drawTx()">‹ Назад</button><b>${type === 'exp' ? 'Куда потратили' : 'Откуда доход'}</b><span style="width:50px"></span></div>
  <div class="cg" style="margin-top:18px">${tops.map(c => `<button onclick="pickCat('${c.id}')"><div class="nm">${esc(c.name)}</div><div class="ci" style="background:${catColor(c)}">${c.icon || '•'}</div></button>`).join('')}</div>`;
  sheetOpen();
}
function pickCat(id) { F.cat = id; F.pick = false; const kids = S.cats.some(c => !c.x && c.parent === id); if (F.then && !kids) return saveCalc(); if (F.then) toast('Выберите подкатегорию или нажмите ✓'); F.then = false; drawTx(); }
function drawTx() {
  if (F.pick) return drawPick();
  const a = accMap.get(F.acc), isX = F.t === 'x', b = accMap.get(F.to), c = catMap.get(F.cat), top = c?.parent && catMap.has(c.parent) ? catMap.get(c.parent) : c;
  const amount = calc(F.expr), foreign = !isX && F.cur !== a.cur;
  if (isX) { if (!F.manualTo) F.toAmt = amount > 0 ? r2(conv(amount, a.cur, b.cur) * (CRYPTO[b.cur] ? 1e4 : 1)) / (CRYPTO[b.cur] ? 1e4 : 1) : ''; }
  else if (foreign && !F.manual) F.debit = amount > 0 ? r2(conv(amount, F.cur, a.cur)) : '';
  const kids = top ? live(S.cats).filter(x => x.parent === top.id).sort(byOrder) : [], hasOp = OPS.test(F.expr.slice(1));
  const accSel = (k, v) => `<select onchange="fset('${k}',this.value)" style="position:absolute;inset:0;opacity:0;width:100%;height:100%">${accOpts().map(([id, n]) => `<option value="${id}" ${id === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const K = (k, label, cls) => `<button class="${cls || ''}" onclick="key('${k}')">${label ?? k}</button>`;
  $('#sheetBody').innerHTML = `<div class="r"><button onclick="closeSheet()" style="font-size:18px;padding:4px 8px">✕</button><div class="chips">${[['e', 'Расход'], ['i', 'Доход'], ['x', 'Обмен']].map(([k, n]) => `<button class="pill ${F.t === k ? 'on' : ''}" onclick="fset('t','${k}')">${n}</button>`).join('')}</div>${F.id ? '<button onclick="delTx()" style="font-size:17px;padding:4px 8px" aria-label="Удалить">🗑</button>' : '<span style="width:34px"></span>'}</div>
  <div class="ft"><div style="background:#3d36a8;position:relative"><small>${F.t === 'i' ? 'На счёт' : 'Со счёта'}</small><b>${esc(a.name)} ▾</b>${accSel('acc', F.acc)}</div>
  ${isX ? `<div style="background:#0F6E56;position:relative"><small>На счёт</small><b>${esc(b?.name)} ▾</b>${accSel('to', F.to)}</div>`
    : `<button style="background:${top ? catColor(top) : '#2a2a2f'};text-align:left" onclick="F.pick=true;drawTx()"><small>${F.t === 'i' ? 'Источник' : 'В категорию'}</small><b>${top ? (top.icon || '') + ' ' + esc(top.name) : 'Выбрать ▾'}</b></button>`}</div>
  ${kids.length ? `<div class="scroll" style="gap:6px;margin-bottom:10px">${kids.map(k => `<button class="pill ${F.cat === k.id ? 'on' : ''}" onclick="F.cat=F.cat==='${k.id}'?'${top.id}':'${k.id}';drawTx()">${esc(k.name)}</button>`).join('')}</div>` : ''}
  <div style="text-align:center;margin:6px 0 10px"><div style="font-size:${F.expr.length > 12 ? 26 : 38}px;font-weight:700;letter-spacing:-.02em;word-break:break-all">${esc(F.expr || '0')} <span class="mut" style="font-size:20px">${sym(isX ? a.cur : F.cur)}</span></div>
  ${hasOp ? `<div class="mut">= ${num(amount, F.cur)} ${sym(isX ? a.cur : F.cur)}</div>` : ''}
  ${foreign ? `<button class="pill" style="margin-top:6px" onclick="editSide('debit')">${F.t === 'i' ? 'Зачислится' : 'Спишется'}: ${F.debit === '' ? '—' : num(F.debit, a.cur)} ${sym(a.cur)} ✎</button>` : ''}
  ${isX ? `<button class="pill" style="margin-top:6px" onclick="editSide('toAmt')">Поступит: ${F.toAmt === '' ? '—' : num(F.toAmt, b.cur)} ${sym(b.cur)} ✎</button>` : ''}</div>
  <input class="search" style="margin:0 0 8px" value="${esc(F.note)}" placeholder="Заметка: что, где, для кого" oninput="F.note=this.value">
  <div class="kp">${K('÷', null, 'op')}${K('7')}${K('8')}${K('9')}${K('bs', '⌫', 'op')}
  ${K('×', null, 'op')}${K('4')}${K('5')}${K('6')}${K('cal', '📅', 'op')}
  ${K('-', '−', 'op')}${K('1')}${K('2')}${K('3')}${K('ok', '✓', 'ok')}
  ${K('+', null, 'op')}${isX ? '<span></span>' : K('cur', sym(F.cur), 'op')}${K('0')}${K(',')}</div>
  <div class="r" style="margin-top:10px"><input type="date" id="fDate" value="${F.d}" onchange="F.d=this.value" style="background:none;border:0;color:var(--mut);outline:0">
  ${!F.id && F.t === 'e' ? `<select onchange="F.rep=this.value" style="background:none;border:0;color:var(--mut);outline:0;text-align:right">${[['', '🔁 Не повторять'], ...Object.entries(EVERY)].map(([v, n]) => `<option value="${v}" ${v === F.rep ? 'selected' : ''} style="background:#1c1c1f">${n}</option>`).join('')}</select>` : ''}</div>`;
  sheetOpen();
}
function key(k) {
  let e = F.expr;
  if (k === 'ok') return saveCalc();
  if (k === 'cal') { const d = $('#fDate'); try { d.showPicker(); } catch { d.focus(); } return; }
  if (k === 'cur') { const a = accMap.get(F.acc), curs = [...new Set([a.cur, ...S.settings.curs])]; F.cur = curs[(curs.indexOf(F.cur) + 1) % curs.length]; F.manual = false; return drawTx(); }
  if (k === 'bs') e = e.slice(0, -1);
  else if (OPS.test(k)) { if (!e) return; e = OPS.test(e.slice(-1)) ? e.slice(0, -1) + k : e + k; }
  else if (k === ',') { const last = e.split(OPS).pop(); if (last.includes(',')) return; e += last ? ',' : '0,'; }
  else if (e.length < 24) e += k;
  F.expr = e; F.manual = F.manualTo = false; drawTx();
}
function editSide(k) { const v = prompt(k === 'toAmt' ? 'Сколько поступит на счёт' : 'Сколько спишется со счёта', String(F[k]).replace('.', ',')); if (v == null) return; const n = pn(v); if (!(n > 0)) return toast('Введите сумму'); F[k] = n; if (k === 'toAmt') F.manualTo = true; else F.manual = true; drawTx(); }
function saveCalc() {
  const n = calc(F.expr); if (!(n > 0)) return toast('Введите сумму');
  if (F.t !== 'x' && !F.cat) { F.pick = true; F.then = true; return drawTx(); }
  F.amount = n; saveTx();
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
  const a = accMap.get(F.acc), amount = pn(F.amount); if (!(amount > 0)) return toast('Введите сумму'); if (!F.d) return toast('Укажите дату');
  const t = F.old || { id: uid(), ts: Date.now() };
  if (F.t === 'x') {
    const ta = pn(F.toAmt); if (F.to === F.acc) return toast('Выберите другой счёт'); if (!(ta > 0)) return toast('Введите сумму поступления');
    Object.assign(t, { t: 'x', acc: F.acc, amt: amount, to: F.to, toAmt: ta }); delete t.cat; delete t.k; delete t.orig;
  } else {
    if (!F.cat) return toast('Выберите категорию');
    const foreign = F.cur !== a.cur, amt = foreign ? pn(F.debit) : amount; if (!(amt > 0)) return toast('Введите сумму списания');
    const same = F.old && F.old.amt === amt && F.old.acc === F.acc && F.old.k != null;
    Object.assign(t, { t: F.t, acc: F.acc, amt, cat: F.cat, k: same ? F.old.k : r2(conv(amt, a.cur, BASE)) }); delete t.to; delete t.toAmt;
    if (foreign) t.orig = { a: amount, c: F.cur }; else delete t.orig;
  }
  t.d = F.d; t.note = F.note.trim(); t.u = Date.now(); if (!F.old) S.tx.push(t);
  if (F.rep && !F.id && F.t === 'e') S.rec.push({ id: uid(), name: t.note || catName(t.cat), acc: t.acc, amt: t.amt, cat: t.cat, every: F.rep, day: +t.d.slice(8), next: nextDate(t.d, F.rep, +t.d.slice(8)), active: true, u: Date.now() });
  L.lastAcc = F.acc; saveL(); save(); closeSheet(); render(); toast(F.rep ? 'Сохранено, повтор настроен' : 'Сохранено');
}
function delTx() { if (!confirm('Удалить эту операцию?')) return; F.old.x = 1; F.old.u = Date.now(); save(); closeSheet(); render(); }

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
  return `<div class="r"><button class="pill" onclick="go('more')">‹ Назад</button><b>Защита</b><span style="width:60px"></span></div>
  <div class="card" style="margin:14px 0;padding:4px 14px">
  ${setRow('🔢', 'Код для входа', 'цифры или пароль, от 4 символов', 'togglePin()', L.pin ? '<span class="pos">вкл</span>' : 'выкл')}
  ${setRow('☝', 'Отпечаток / Windows Hello', 'быстрый вход вместо кода', 'toggleBio()', L.bio ? '<span class="pos">вкл</span>' : 'выкл')}
  ${setRow('⏱', 'Блокировать', 'когда приложение свёрнуто', 'cycleLock()', L.lockMin ? 'через ' + L.lockMin + ' мин' : 'сразу')}
  ${setRow('🙈', 'Скрывать суммы', 'показывать ••• вместо цифр', "L.hide=!L.hide;saveL();render()", L.hide ? '<span class="pos">вкл</span>' : 'выкл')}</div>
  <small class="mut">Настройки защиты действуют только на этом устройстве.</small>`;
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
  $('#lock').innerHTML = `<div style="max-width:320px;margin:90px auto 0;text-align:center"><div style="font-size:40px">🔒</div><div class="h" style="margin:10px 0 4px">T-Money</div><div class="mut">Введите код</div>
  <input id="pinIn" type="password" class="amt" style="font-size:30px;letter-spacing:.3em" autocomplete="off" onkeydown="if(event.key==='Enter')tryPin()"><button class="btn" onclick="tryPin()">Войти</button>${L.bio ? '<button class="btn sec" onclick="bioUnlock()">☝ Войти по отпечатку</button>' : ''}</div>`;
  $('#lock').classList.add('on'); setTimeout(() => $('#pinIn')?.focus(), 50);
}
async function tryPin() { const v = $('#pinIn').value; if (await hashPin(v, L.pin.s) === L.pin.h) unlock(); else { $('#pinIn').value = ''; toast('Неверный код'); } }
async function bioUnlock() { try { await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: 'public-key', id: b64d(L.bio) }], userVerification: 'required', timeout: 60000 } }); unlock(); } catch (e) { toast('Не получилось — введите код'); } }
function unlock() { $('#lock').classList.remove('on'); $('#lock').innerHTML = ''; }
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else { if (L.pin && hiddenAt && Date.now() - hiddenAt >= L.lockMin * 60000) lock(); runRec(); remind(); if (gTok && Date.now() < gExp - 60000) syncNow(false); }
});

/* ---------- Google Drive sync ---------- */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata', GFILE = 'budget-data.json', G_CLIENT = '161836127475-o47627ber83m7ut06g9q6ur2rp63v9s4.apps.googleusercontent.com';
let gTok = null, gExp = 0, syncing = false, syncT = 0, syncMsg = '';
function vSync() {
  return `<div class="r"><button class="pill" onclick="go(live(S.accounts).length ? 'more' : 'home')">‹ Назад</button><b>Google Drive</b><span style="width:60px"></span></div>
  <button class="btn" style="margin-top:18px" onclick="syncNow(true)">Войти в Google и синхронизировать</button>
  <p class="mut">${esc(syncMsg) || (L.lastSync ? 'Последняя синхронизация: ' + new Date(L.lastSync).toLocaleString('ru-RU') : 'Ещё не синхронизировалось.')}</p>
  <small class="mut">Данные хранятся в скрытой папке этого приложения на вашем Google Drive. Войдите в один и тот же аккаунт Google на телефоне и на компьютере — данные объединятся.</small>`;
}
function loadGis() { return new Promise((res, rej) => { if (window.google?.accounts?.oauth2) return res(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('нет связи с Google')); document.head.appendChild(s); }); }
async function gToken(interactive) {
  if (gTok && Date.now() < gExp - 60000) return gTok;
  if (!interactive) throw new Error('нужен вход в Google');
  await loadGis();
  return new Promise((res, rej) => google.accounts.oauth2.initTokenClient({ client_id: L.gClientId || G_CLIENT, scope: SCOPE, callback: r => { if (r.access_token) { gTok = r.access_token; gExp = Date.now() + (r.expires_in || 3600) * 1000; res(gTok); } else rej(new Error(r.error || 'вход отменён')); }, error_callback: e => rej(new Error(e.message || e.type || 'вход отменён')) }).requestAccessToken({ prompt: '' }));
}
async function gFetch(url, opt = {}) { const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + gTok, ...(opt.headers || {}) } }); if (!r.ok) throw new Error('Google Drive ответил ' + r.status); return r; }
async function syncNow(interactive) {
  if (syncing) return; syncing = true; syncMsg = 'Синхронизация…'; if (view === 'sync') render();
  try {
    await gToken(interactive);
    const list = await (await gFetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id)&q=${encodeURIComponent(`name='${GFILE}'`)}`)).json();
    const id = list.files?.[0]?.id; let got = 0;
    if (id) got = merge(await (await gFetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).json());
    const body = JSON.stringify({ format: 'budget-v1', accounts: S.accounts, cats: S.cats, tx: S.tx, rec: S.rec, rules: S.rules || [], settings: S.settings });
    if (id) await gFetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    else { const fd = new FormData(); fd.append('metadata', new Blob([JSON.stringify({ name: GFILE, parents: ['appDataFolder'] })], { type: 'application/json' })); fd.append('file', new Blob([body], { type: 'application/json' })); await gFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: fd }); }
    L.lastSync = Date.now(); saveL(); save(true); syncMsg = `Готово. Получено изменений: ${got}.`;
  } catch (e) { syncMsg = 'Не получилось: ' + e.message; if (interactive) toast(syncMsg); }
  syncing = false; render();
}
function scheduleSync() { clearTimeout(syncT); if (gTok && Date.now() < gExp - 60000) syncT = setTimeout(() => syncNow(false), 4000); }

/* ---------- start ---------- */
(async function start() {
  try { Object.assign(L, JSON.parse(localStorage.getItem('budget.local') || '{}')); } catch (e) { }
  try { const d = await dbGet('state'); if (d) S = Object.assign(S, d); } catch (e) { toast('Хранилище недоступно: ' + e.message); }
  reindex(); lock(); runRec(); render(); remind();
  $('#stmt').onchange = e => { const f = e.target.files[0]; if (f) onStmtFile(f); };
  if (Date.now() - (S.ratesAt || 0) > 6 * 3600e3) fetchRates();
  addEventListener('resize', () => { clearTimeout(window._r); window._r = setTimeout(drawNav, 200); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
})();

// Names under which the owner appears in bank statements: transfers to/from them are not expenses.
function editOwn() { form('Мои имена в выписках', [{ k: 'n', label: 'Через запятую, как пишет банк', value: (S.settings.own || []).join(', ') }], v => { S.settings.own = v.n.split(',').map(x => x.trim().toLowerCase()).filter(x => x.length >= 3); S.settings.u = Date.now(); save(); closeSheet(); render(); }); }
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
const dm = d => { const [, m, dd] = d.split('-'); return +dd + ' ' + MONTHS[+m - 1].toLowerCase().slice(0, 3); };
function vDebts() {
  const all = debts();
  if (sub) {
    const p = all.find(x => x.k === sub); if (!p) { sub = ''; return vDebts(); }
    const owes = Object.values(p.net).some(v => v > 0.004), iowe = Object.values(p.net).some(v => v < -0.004), k = esc(p.k);
    const btn = (t, n, cls) => `<button class="btn ${cls}" style="flex:1;margin-top:0" data-k="${k}" onclick="editDebt(null,'${t}',this.dataset.k)">${n}</button>`;
    const list = sortedTx().filter(t => DEBT[t.t] && (t.who || '').trim().toLowerCase() === p.k);
    return `<div class="r"><button class="pill" onclick="go('debts')">‹ Долги</button><b>${esc(p.name)}</b><span style="width:60px"></span></div>
    <div style="text-align:center;margin:22px 0 16px"><div class="mut">${owes ? 'Должен мне' : iowe ? 'Я должен' : 'Долгов нет'}</div><div class="big" style="font-size:30px">${netHtml(p)}</div></div>
    <div style="display:flex;gap:10px;margin-bottom:14px">${iowe && !owes ? btn('p', 'Вернул', '') + btn('b', 'Взял ещё', 'sec') : btn('r', 'Вернули', '') + btn('l', 'Дал ещё', 'sec')}</div>
    <div class="card" style="padding:4px 14px">${list.map(txRow).join('')}</div>`;
  }
  const { mine, theirs } = debtTotals(), open = all.filter(p => Object.values(p.net).some(v => Math.abs(v) > 0.004)).sort((a, b) => a.first < b.first ? -1 : 1), closed = all.filter(p => !open.includes(p)).sort((a, b) => a.last < b.last ? 1 : -1);
  const row = p => `<button class="tx" data-k="${esc(p.k)}" onclick="go('debts',this.dataset.k)"><div class="i">🤝</div><div class="n">${esc(p.name)}<small>с ${dm(p.first)} ${p.first.slice(0, 4)}${p.last !== p.first ? ' · последняя операция ' + dm(p.last) : ''}</small></div><div class="a">${netHtml(p)}</div></button>`;
  return `<div class="r"><span class="h">Долги</span><span></span></div>
  <div class="cols" style="margin:12px 0"><div class="card" style="margin-bottom:10px"><small class="mut">Мне должны</small><div style="font-size:22px;font-weight:700" class="pos">${sums(mine) || '—'}</div></div>
  <div class="card" style="margin-bottom:10px"><small class="mut">Я должен</small><div style="font-size:22px;font-weight:700" class="${sums(theirs) ? 'neg' : ''}">${sums(theirs) || '—'}</div></div></div>
  <div style="display:flex;gap:10px;margin-bottom:14px"><button class="btn" style="flex:1;margin-top:0" onclick="editDebt(null,'l')">+ Дал в долг</button><button class="btn sec" style="flex:1;margin-top:0" onclick="editDebt(null,'b')">+ Взял в долг</button></div>
  <div class="card" style="padding:4px 14px">${open.map(row).join('') || '<p class="mut">Открытых долгов нет.</p>'}</div>
  ${closed.length ? `<div class="day">Закрытые</div><div class="card" style="padding:4px 14px">${closed.map(row).join('')}</div>` : ''}
  <small class="mut" style="display:block;margin-top:10px">Долги меняют остаток на счёте, но не попадают ни в расходы, ни в доходы.</small>`;
}
function editDebt(id, type, who) {
  reindex(); const t = id && S.tx.find(x => x.id === id), accs = live(S.accounts).sort(byOrder); if (!accs.length) return toast('Сначала добавьте счёт');
  let acc = t?.acc || (accs.find(a => a.id === L.lastAcc) || accs[0]).id, amt = t?.amt ?? '';
  if (!t && who && (type === 'r' || type === 'p')) { // settling: offer the whole remaining amount
    const p = debts().find(x => x.k === who), e = p && Object.entries(p.net).find(([, v]) => type === 'r' ? v > 0.004 : v < -0.004);
    if (e) { amt = Math.abs(e[1]); acc = (accs.find(a => a.cur === e[0]) || accs[0]).id; }
  }
  const name = t?.who || (who && debts().find(x => x.k === who)?.name) || '';
  form(t ? 'Долг' : DEBT[type || 'l'][0], [{ k: 't', label: 'Что произошло', value: t?.t || type || 'l', options: Object.entries(DEBT).map(([k, v]) => [k, v[0]]) }, { k: 'who', label: 'Кто', value: name, ph: 'имя человека' }, { k: 'amt', label: 'Сумма', value: amt, mode: 'decimal' },
  { k: 'acc', label: 'Счёт', value: acc, options: accOpts() }, { k: 'd', label: 'Дата', type: 'date', value: t?.d || today() }, { k: 'note', label: 'Заметка', value: t?.note || '', ph: 'на что, до какого числа' }], v => {
    const a = accMap.get(v.acc), n = pn(v.amt); if (!v.who.trim()) return toast('Укажите, кто'); if (!(n > 0)) return toast('Введите сумму'); if (!v.d) return toast('Укажите дату');
    const o = { t: v.t, who: v.who.trim(), acc: v.acc, amt: n, k: r2(conv(n, a.cur, BASE)), d: v.d, note: v.note.trim(), u: Date.now() };
    if (t) { Object.assign(t, o); delete t.cat; } else S.tx.push({ id: uid(), ts: Date.now(), ...o });
    L.lastAcc = v.acc; saveL(); save(); closeSheet(); if (view !== 'debts') view = 'debts'; sub = o.who.toLowerCase(); render(); toast('Сохранено');
  }, t && (() => { if (!confirm('Удалить эту запись о долге?')) return; t.x = 1; t.u = Date.now(); save(); closeSheet(); render(); }));
}
