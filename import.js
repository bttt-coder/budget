'use strict';
/* Bank statement import. Everything is parsed on the device; no third-party code, no network. */

/* ---------- minimal .xls (BIFF8) reader: first sheet -> rows of cells ---------- */
function readBiff(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  if (dv.getUint32(0, true) !== 0xE011CFD0) throw new Error('это не файл Excel .xls');
  const sec = 1 << dv.getUint16(30, true), mini = 1 << dv.getUint16(32, true), nFat = dv.getUint32(44, true);
  const dirStart = dv.getUint32(48, true), cutoff = dv.getUint32(56, true), miniFatStart = dv.getUint32(60, true);
  const off = n => (n + 1) * sec, END = 0xFFFFFFFA;
  const cat = parts => { const o = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
  const fatSecs = []; for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(76 + i * 4, true));
  for (let d = dv.getUint32(68, true), g = 0; fatSecs.length < nFat && d < END && g < 1e4; g++) { const o = off(d); for (let i = 0; i < sec / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(o + i * 4, true)); d = dv.getUint32(o + sec - 4, true); }
  const fat = []; for (const s of fatSecs) for (let i = 0, o = off(s); i < sec / 4; i++) fat.push(dv.getUint32(o + i * 4, true));
  const chain = start => { const parts = []; for (let s = start, g = 0; s < END && g < 1e6; g++) { parts.push(u.subarray(off(s), off(s) + sec)); s = fat[s]; } return cat(parts); };
  const dir = chain(dirStart), ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  let root = null, book = null;
  for (let e = 0; e + 128 <= dir.length; e += 128) {
    const len = ddv.getUint16(e + 64, true); if (!len) continue;
    let name = ''; for (let i = 0; i < len - 2; i += 2) name += String.fromCharCode(ddv.getUint16(e + i, true));
    const ent = { start: ddv.getUint32(e + 116, true), size: ddv.getUint32(e + 120, true) };
    if (e === 0) root = ent; if (name === 'Workbook' || name === 'Book') book = ent;
  }
  if (!book) throw new Error('в файле нет таблицы');
  let wb;
  if (book.size >= cutoff) wb = chain(book.start).subarray(0, book.size);
  else { const mf = chain(miniFatStart), mdv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength), ms = chain(root.start), parts = []; for (let s = book.start, g = 0; s < END && g < 1e6; g++) { parts.push(ms.subarray(s * mini, s * mini + mini)); s = mdv.getUint32(s * 4, true); } wb = cat(parts).subarray(0, book.size); }
  const w = new DataView(wb.buffer, wb.byteOffset, wb.byteLength), sst = [], cells = [];
  const rk = v => { let n = (v & 2) ? (v >> 2) : (() => { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); return b.getFloat64(0, true); })(); return (v & 1) ? n / 100 : n; };
  const put = (r, c, v) => cells.push([r, c, v]);
  let bof = 0;
  for (let p = 0; p + 4 <= wb.length;) {
    const id = w.getUint16(p, true), len = w.getUint16(p + 2, true), d = p + 4; p = d + len;
    if (id === 0x0809) bof++;
    else if (id === 0x000A) { if (bof >= 2) break; }
    else if (id === 0x00FC) {           // shared strings, may continue in 0x003C records
      const chunks = [[d, d + len]]; while (p + 4 <= wb.length && w.getUint16(p, true) === 0x003C) { const l = w.getUint16(p + 2, true); chunks.push([p + 4, p + 4 + l]); p += 4 + l; }
      let ci = 0, pos = chunks[0][0] + 8; const total = w.getUint32(d + 4, true);
      const need = () => { while (ci < chunks.length && pos >= chunks[ci][1]) { ci++; if (ci < chunks.length) pos = chunks[ci][0]; } return ci < chunks.length; };
      const skip = n => { while (n > 0 && need()) { const k = Math.min(n, chunks[ci][1] - pos); pos += k; n -= k; } };
      for (let i = 0; i < total && need(); i++) {
        const cch = w.getUint16(pos, true); let fl = wb[pos + 2]; pos += 3;
        let runs = 0, ext = 0; if (fl & 8) { runs = w.getUint16(pos, true); pos += 2; } if (fl & 4) { ext = w.getUint32(pos, true); pos += 4; }
        let s = '', left = cch, wide = fl & 1;
        while (left > 0) {
          if (pos >= chunks[ci][1]) { ci++; if (ci >= chunks.length) break; pos = chunks[ci][0]; wide = wb[pos] & 1; pos++; }
          const avail = chunks[ci][1] - pos, n = Math.min(left, wide ? avail >> 1 : avail);
          if (n <= 0) { pos = chunks[ci][1]; continue; }
          for (let k = 0; k < n; k++) s += String.fromCharCode(wide ? w.getUint16(pos + k * 2, true) : wb[pos + k]);
          pos += wide ? n * 2 : n; left -= n;
        }
        skip(runs * 4 + ext); sst.push(s);
      }
    }
    else if (id === 0x00FD) put(w.getUint16(d, true), w.getUint16(d + 2, true), sst[w.getUint32(d + 6, true)] ?? '');
    else if (id === 0x0204) { const cch = w.getUint16(d + 6, true), wide = wb[d + 8] & 1; let s = ''; for (let k = 0; k < cch; k++) s += String.fromCharCode(wide ? w.getUint16(d + 9 + k * 2, true) : wb[d + 9 + k]); put(w.getUint16(d, true), w.getUint16(d + 2, true), s); }
    else if (id === 0x0203) put(w.getUint16(d, true), w.getUint16(d + 2, true), w.getFloat64(d + 6, true));
    else if (id === 0x027E) put(w.getUint16(d, true), w.getUint16(d + 2, true), rk(w.getUint32(d + 6, true)));
    else if (id === 0x00BD) { const r = w.getUint16(d, true), c0 = w.getUint16(d + 2, true); for (let k = 0, q = d + 4; q + 6 <= d + len - 2; k++, q += 6) put(r, c0 + k, rk(w.getUint32(q + 2, true))); }
  }
  const rows = []; for (const [r, c, v] of cells) { (rows[r] = rows[r] || [])[c] = v; }
  return Array.from(rows, r => Array.from(r || [], x => x ?? ''));
}

/* ---------- parsing statements into plain items ---------- */
const OWN_DEFAULT = []; // the owner's own names live in the app settings (S.settings.own), never in the code
function amtOf(v) {
  if (typeof v === 'number') return v;
  let s = String(v).replace(/[^\d,.\-]/g, ''); const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); else s = s.replace(',', '.');
  return parseFloat(s) || 0;
}
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
function keyed(bank, acct, items) { const seen = new Map(); for (const it of items) { const base = hash([bank, acct, it.d, it.time || '', it.dir, it.amt.toFixed(2), it.desc].join('|')), n = seen.get(base) || 0; seen.set(base, n + 1); it.key = 'imp:' + base + (n ? '-' + n : ''); } return items; }
const isOwn = (text, own) => { const t = text.toLowerCase(); return own.some(n => n && t.includes(n)); };

function mbankMerchant(desc) {
  let m;
  if (desc.includes('\\')) { const p = desc.split('\\').map(x => x.trim()).filter(x => /[A-Za-zА-Яа-я]/.test(x) && !/^[A-Z]?\d+$/.test(x)); if (p.length) return p[p.length - 1]; }
  if ((m = desc.match(/^QR\/"?([^"\/]+)"?\//))) return m[1].trim();
  if ((m = desc.match(/Оплата заказа в (.+?)\s+[0-9a-f]{8}-/i))) return m[1].trim();
  if ((m = desc.match(/Перевод по номеру телефона[^.]*\.\s*\d+\/\s*([^\/]+?)\s*\//))) return 'Перевод: ' + m[1];
  if ((m = desc.match(/Получатель:\s*(Оплата|Перевод) по QR\.\s*[^\/]+\/[^\/]+\/([^\/]+)\//))) return (m[1] === 'Перевод' ? 'Перевод: ' : '') + m[2].replace(/\.+$/, '').trim();
  if ((m = desc.match(/Получатель:\s*([^.]+)\./))) return m[1].trim();
  if (/CASH IN/i.test(desc)) return 'Пополнение';
  return desc.replace(/\s*Счет корреспондента.*$/, '').slice(0, 60);
}
function parseMbank(rows, own) {
  const flat = rows.map(r => r.join(' ')), cur = (flat.find(x => /Валюта:/.test(x)) || '').match(/Валюта:\s*([A-Z]{3})/)?.[1] || 'KGS';
  const acct = (flat.find(x => /Лицевой счет:/.test(x)) || '').match(/(\d{8,})/)?.[1] || '';
  const h = rows.findIndex(r => r[0] === 'Дата' && r.includes('Дебет')); if (h < 0) throw new Error('не нашёл таблицу операций');
  const col = n => rows[h].indexOf(n), cD = col('Дебет'), cC = col('Кредит'), cO = col('Операция'), cW = col('Получатель/Плательщик'), items = [];
  for (const r of rows.slice(h + 1)) {
    const m = String(r[0] || '').match(/^(\d\d)\.(\d\d)\.(\d{4})(?:\s+(\d\d:\d\d))?/); if (!m) continue;
    const deb = amtOf(r[cD]), cre = amtOf(r[cC]), desc = String(r[cO] || '').trim(), who = String(r[cW] || '').trim(); if (!deb && !cre) continue;
    const merchant = mbankMerchant(desc);
    items.push({ d: `${m[3]}-${m[2]}-${m[1]}`, time: m[4] || '', dir: deb ? 'out' : 'in', amt: deb || cre, desc, merchant,
      own: /CASH IN|DEMIRBANK|KICB|КЭШИН|Перевод между (своими )?счетами/i.test(desc) || isOwn(merchant + ' ' + (who.includes('МБАНК') ? '' : who), own) });
  }
  return { bank: 'MBank', cur, acct, items: keyed('mbank', acct, items) };
}
function parseXml(text, own) {
  const tag = (s, t) => (s.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>')) || [])[1]?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim() || '';
  if (!/<StatementInfo>/.test(text)) throw new Error('незнакомый формат XML');
  const st = text.match(/<Statement>[\s\S]*?<\/Statement>/g) || [], out = [];
  for (const s of st) {
    const cur = tag(s, 'Currency') || 'USD', acct = tag(s, 'AccountNo'), items = [];
    for (const t of s.match(/<Transaction>[\s\S]*?<\/Transaction>/g) || []) {
      const desc = tag(t, 'Description'), cp = tag(t, 'CounterpartAccount'), deb = amtOf(tag(t, 'Debit')), cre = amtOf(tag(t, 'Credit')); if (!deb && !cre) continue;
      const v = tag(t, 'ValueDate').match(/(\d\d)\.(\d\d)\.(\d{4})/), tr = desc.match(/TRN_TIME:(\d\d)\.(\d\d)\.(\d\d)/);
      const d = tr ? `20${tr[3]}-${tr[2]}-${tr[1]}` : v ? `${v[3]}-${v[2]}-${v[1]}` : '';
      const pos = desc.match(/(?:POS payment|payment) at\s+(.+?)\s*(?:\([^)]*\))?\s*BY_CARD/i);
      const merchant = pos ? pos[1].replace(/\s*-\s*\d+REF$/i, '').replace(/\s*\*\s*\S+$/, '').trim() : desc.slice(0, 60);
      items.push({ d, time: tag(t, 'Reference'), dir: deb ? 'out' : 'in', amt: deb || cre, desc, merchant, own: !pos && (/Пополнение счета|перевод между/i.test(desc) || isOwn(cp + ' ' + desc, own)) });
    }
    out.push({ bank: 'Карта ' + cur, cur, acct, items: keyed('xml', acct, items) });
  }
  if (!out.length) throw new Error('в файле нет операций');
  return out.sort((a, b) => b.items.length - a.items.length)[0];
}

/* Demir Bank PDF. pages = [[{x, y, w, s}]] text pieces with positions (from pdf.js). */
function demirJoin(items) {
  const maxW = Math.max(1, ...items.map(i => i.w)); let out = '';
  for (const i of items.slice().sort((a, b) => b.y - a.y || a.x - b.x)) { const s = i.s.trim(); if (!s) continue; out += s + (!/\s/.test(s) && i.w >= 0.9 * i.colW ? '' : ' '); }
  return out.replace(/\s+/g, ' ').trim();
}
function parseDemir(pages, own) {
  const head = pages[0] || [], below = label => { const h = head.find(i => i.s.trim() === label); if (!h) return ''; const c = head.filter(i => Math.abs(i.x - h.x) < 3 && i.y < h.y).sort((a, b) => b.y - a.y)[0]; return c ? c.s.trim() : ''; };
  const cur = /^[A-Z]{3}$/.test(below('КОД ВАЛЮТЫ:')) ? below('КОД ВАЛЮТЫ:') : 'KGS', acct = below('ВНЕШНИЙ НОМЕР СЧЕТА:') || below('НОМЕР СЧЕТА:');
  own = [...own, ...below('ИМЯ:').toLowerCase().split(/\s+/).filter(w => w.length >= 5)];
  const col = i => i.x < 25 ? 'n' : i.x < 85 ? 'd' : i.x < 145 ? 'v' : i.x < 200 ? 'type' : i.x < 275 ? 'who' : i.x < 355 ? 'desc' : i.x < 455 ? 'amt' : 'bal';
  const colW = {}; for (const pg of pages) for (const i of pg) { const c = col(i); if (i.w > (colW[c] || 0)) colW[c] = i.w; }
  const rows = [];
  pages.forEach((pg, pi) => {
    const DT = /(\d\d)-(\d\d)-(\d{4})$/, dateAt = i => (/^\d+\s+\d\d-\d\d-\d{4}$/.test(i.s.trim()) ? i.s : (pg.find(j => col(j) === 'd' && Math.abs(j.y - i.y) <= 2 && /^\d\d-\d\d-\d{4}$/.test(j.s.trim())) || { s: '' }).s).trim().match(DT);
    const anchors = pg.filter(i => col(i) === 'n' && /^\d+(\s+\d\d-\d\d-\d{4})?$/.test(i.s.trim()) && dateAt(i)).sort((a, b) => b.y - a.y);
    const mine = anchors.map(a => { const r = { y: a.y, date: dateAt(a), items: [] }; rows.push(r); return r; });
    for (const i of pg) { const k = mine.findIndex(r => i.y <= r.y + 5), last = k < 0 ? -1 : mine.length - 1 - mine.slice().reverse().findIndex(r => i.y <= r.y + 5); const r = last >= 0 ? mine[last] : (pi > 0 && rows.length > mine.length ? rows[rows.length - mine.length - 1] : null); if (r) r.items.push({ ...i, colW: colW[col(i)], near: last >= 0 && Math.abs(i.y - mine[last].y) <= 2 }); }
  });
  if (!rows.length) throw new Error('не нашёл таблицу операций');
  const items = [];
  for (const r of rows) {
    const of = c => r.items.filter(i => col(i) === c), d = r.date, amt = amtOf((of('amt').find(i => i.near) || { s: '' }).s); if (!d || !amt) continue;
    const time = (of('d').find(i => /^\d\d:\d\d$/.test(i.s.trim()))?.s || '').trim(), type = demirJoin(of('type')), desc = demirJoin(of('desc')), dir = amt < 0 ? 'out' : 'in';
    let merchant, who = '', orig, m;
    if ((m = desc.match(/по QR\s+коду\s+(.+?)\s+получателя/i))) { const snd = (desc.match(/Отправитель:\s*(.+)$/) || [])[1] || ''; who = dir === 'out' ? m[1] : snd; merchant = dir === 'out' ? m[1] : 'От: ' + (snd || m[1]); }
    else if (/\d{6}\*{6}\d{2}/.test(desc)) {
      merchant = desc.split(/,\s*\d{6}\*/)[0].replace(/\s\+?\d{8,}/g, '').replace(/\s[A-Z]{2}$/, '').trim();
      if ((m = desc.match(/,\s*([\d\s]*[.,]?\d*)\s*([A-Z]{3})\s*$/)) && m[2] !== cur && amtOf(m[1]) > 0) orig = { a: amtOf(m[1]), c: m[2] };
    } else merchant = (desc.replace(/\s*\|.*$/, '') || type).slice(0, 60);
    items.push({ d: `${d[3]}-${d[2]}-${d[1]}`, time, dir, amt: Math.abs(amt), desc: (type ? type + ': ' : '') + desc, merchant, orig,
      own: /MBANK|E-?WALLET|между (своими )?счетами|Пополнение (счета|карты)/i.test(desc) || (!!who && isOwn(who, own)) });
  }
  return { bank: 'Demir', cur, acct, items: keyed('demir', acct, items) };
}

/* ---------- category guessing ---------- */
const GUESS = [
  [/yandex\.?go scooter|scooter|самокат/i, ['Scooter']], [/glovo|yandex eda|dodo|kfc|burger|pizza|пицц|кафе|cafe|coffee|кофе|restaurant|ресторан/i, ['Fast food', 'Restaurant']],
  [/yandex\.?\s?go|taxi|такси|namba/i, ['Taxi']], [/wildberries|taobao|ozon|aliexpress|lalafo/i, ['Shopping']],
  [/globus|vkus market|narodn|народный|frunze|фрунзе|market|маркет|konbini|shoro|азия|tokoch/i, ['Groceries']], [/apteka|аптека|pharm/i, ['Pills', 'Health']],
  [/avtomoyka|автомойк|парковк|parking|азс|gazprom/i, ['Car']], [/megacom|мегаком|beeline|nur telecom/i, ['Mobile']], [/saima|aknet|megaline|интернет/i, ['Internet']],
  [/airbnb|booking|agoda|hotel|отель/i, ['Vacation']], [/wingie|pegasus|airlines|aviasales|turkish air|ajet/i, ['Airplane']], [/upwork/i, ['YouTube Video Editing', 'Fees']],
  [/mykid|детский сад|kindergarten/i, ['Kindergarten']], [/бытовая химия/i, ['Washing and cleaning']], [/gym|fitness|hevy/i, ['Sport']],
  [/adobe|topaz|cloudflare|workspace|higgsfield|elevenlabs|artlist|vidiq|trello|openai|chatgpt|spotify|google|canva|envato|capcut|anthropic|claude/i, ['Software']], [/комисси/i, ['Fees']]
];

if (typeof module !== 'undefined') module.exports = { readBiff, parseMbank, parseXml, parseDemir, amtOf, GUESS, OWN_DEFAULT };

/* ---------- import screen (browser only; uses the app's globals) ---------- */
let IMP = null;
function pickStmt() { $('#stmt').value = ''; $('#stmt').click(); }
async function onStmtFile(f) {
  try {
    const own = [...OWN_DEFAULT, ...(S.settings.own || [])].map(x => x.toLowerCase()), name = f.name.toLowerCase();
    let st;
    if (name.endsWith('.xml')) st = parseXml(await f.text(), own);
    else if (name.endsWith('.xls')) st = parseMbank(readBiff(await f.arrayBuffer()), own);
    else if (name.endsWith('.pdf')) { toast('Читаю PDF…'); st = parseDemir(await readPdf(await f.arrayBuffer()), own); }
    else return toast('Этот формат пока не поддерживается');
    prepImport(st);
  } catch (e) { toast('Не удалось прочитать выписку: ' + e.message); }
}
// Text pieces with positions from a PDF. pdf.js is loaded only when a PDF is picked.
async function readPdf(buf) {
  const pdfjs = await import('./pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise, pages = [];
  for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); pages.push(tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }))); }
  return pages;
}
function prepImport(st) {
  reindex();
  const accs = live(S.accounts).sort(byOrder), acc = accs.find(a => a.cur === st.cur) || accs[0];
  const have = new Set(S.tx.map(t => t.id)), last = S.tx.reduce((m, t) => !t.x && (!t.src || t.src === st.bank) && t.d > m && t.d <= today() ? t.d : m, '');
  const dayN = d => Date.parse(d) / 864e5, pool = S.tx.filter(t => !t.x && t.t !== 'x' && accMap.has(t.acc) && !t.id.startsWith('imp:')).map(t => ({ t, c: accMap.get(t.acc).cur, n: dayN(t.d), used: false }));
  const expCats = live(S.cats).filter(c => c.type === 'exp'), incCats = live(S.cats).filter(c => c.type === 'inc');
  const byName = (list, names) => { for (const n of names) { const c = list.find(c => c.name.trim().toLowerCase() === n.toLowerCase()); if (c) return c.id; } return ''; };
  const defExp = byName(expCats, ['Other', 'Miscellaneous', 'Другое']) || expCats[0]?.id || '', defInc = byName(incCats, ['Other', 'Другое', 'Доход']) || incCats[0]?.id || '';
  const words = new Map(); // word in past notes -> category counts
  for (const t of S.tx) { if (t.x || t.t !== 'e' || !t.note) continue; for (const w of t.note.toLowerCase().split(/[^a-zа-яё0-9]+/i)) if (w.length >= 4) { const m = words.get(w) || words.set(w, new Map()).get(w); m.set(t.cat, (m.get(t.cat) || 0) + 1); } }
  const guess = it => {
    const text = (it.merchant + ' ' + it.desc).toLowerCase();
    for (const r of live(S.rules || [])) if (text.includes(r.kw) && (r.cat === 'own' || (catMap.has(r.cat) && !catMap.get(r.cat).x && (catMap.get(r.cat).type === 'exp') === (it.dir === 'out')))) return r.cat;
    if (it.dir === 'in') return '';
    let best = '', bn = 1; for (const w of it.merchant.toLowerCase().split(/[^a-zа-яё0-9]+/i)) { const m = words.get(w); if (m) { let tot = 0; for (const n of m.values()) tot += n; for (const [c, n] of m) if (n > bn && n >= 3 && n / tot >= 0.6 && catMap.has(c) && !catMap.get(c).x) { best = c; bn = n; } } }
    if (best) return best;
    for (const [re, names] of GUESS) if (re.test(text)) { const id = byName(expCats, names); if (id) return id; }
    return '';
  };
  // A charge that looks like one of the subscriptions but with another amount: ask whether the subscription changed.
  const STOPW = new Set(['subscription', 'plan', 'account', 'updated', 'price', 'second', 'приложение', 'аккаунт', 'подписка']);
  const recs = live(S.rec).filter(r => r.active && accMap.has(r.acc) && r.amt > 0).map(r => ({ r, w: r.name.toLowerCase().split(/[^a-zа-яё0-9]+/i).filter(w => w.length >= 4 && !STOPW.has(w)) }));
  const subMatch = it => {
    const text = (it.merchant + ' ' + it.desc).toLowerCase(); let best = null;
    for (const { r, w } of recs) {
      const sc = w.filter(x => text.includes(x)).length; if (!sc) continue;
      const rc = accMap.get(r.acc).cur, exact = (it.orig && it.orig.c === rc) || st.cur === rc, neu = it.orig && it.orig.c === rc ? it.orig.a : r2(conv(it.amt, st.cur, rc)), diff = Math.abs(neu - r.amt) / r.amt;
      if (!best || sc > best.sc || (sc === best.sc && diff < best.diff)) best = { r, sc, neu, diff, exact, rc };
    }
    return best;
  };
  for (const it of st.items) {
    it.have = have.has(it.key); const n = dayN(it.d), tt = it.dir === 'out' ? 'elp' : 'irb';
    const hit = pool.find(p => !p.used && tt.includes(p.t.t) && Math.abs(p.n - n) <= 2 && ((p.c === st.cur && Math.abs(p.t.amt - it.amt) < 0.011) || (it.orig && p.c === it.orig.c && Math.abs(p.t.amt - it.orig.a) < 0.011)));
    if (hit) { hit.used = true; it.dup = true; if (hit.t.rid) it.auto = true; } // auto: the app itself already wrote this subscription charge
    const sm = it.dir === 'out' && !it.have && !it.dup ? subMatch(it) : null;
    const g = guess(it); if (g === 'own') it.own = true;
    it.cat = g && g !== 'own' ? g : ''; it.guess = it.cat;
    if (sm && sm.diff > (sm.exact ? 0.02 : 0.08)) {
      const nm = sm.r.name.toLowerCase(), old = pool.find(p => !p.used && p.t.t === 'e' && Math.abs(p.n - n) <= 6 && (p.t.rid === sm.r.id || (p.t.note || '').toLowerCase() === nm));
      if (old) old.used = true;
      it.sub = { id: sm.r.id, name: sm.r.name, was: sm.r.amt, neu: sm.neu, cur: sm.rc, exact: sm.exact, tx: old ? old.t.id : '' }; it.own = false;
      if (catMap.has(sm.r.cat) && !catMap.get(sm.r.cat).x) it.cat = it.guess = sm.r.cat;
    }
    it.q = !it.have && !it.own && !it.auto && !it.sub && (it.dup || !it.cat); // unclear: ask the user
    it.on = !it.have && !it.own && !it.q && !it.auto;
  }
  const first = last ? iso(new Date(Date.parse(last) + 864e5)) : '';
  IMP = { ...st, acc: acc.id, from: first };
  go('imp');
}
function impList() { return IMP.items.filter(i => !IMP.from || i.d >= IMP.from).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.time || '').localeCompare(a.time || '')); }
function vImp() {
  if (!IMP) return vMore();
  const all = impList(), qs = all.filter(i => i.q), subs = all.filter(i => i.sub && !i.sub.ans && !i.have), list = all.filter(i => !i.q), a = accMap.get(IMP.acc), n = list.filter(i => i.on).length, sum = list.filter(i => i.on).reduce((s, i) => s + (i.dir === 'out' ? i.amt : -i.amt), 0);
  const qText = i => i.dup ? 'Похоже, это уже записано вручную. Добавить ещё раз?' : i.dir === 'in' ? 'Это доход или вы сами себе закинули?' : /^Перевод/.test(i.merchant) ? 'Перевод человеку — это расход? В какую категорию?' : 'Куда отнести этот расход?';
  const qBtn = 'background:#2a2a2f;border-radius:10px;padding:8px 12px;font-size:12.5px';
  const cnt = f => list.filter(f).length, opts = t => catOpts(t).map(([v, nm]) => `<option value="${v}">${esc(nm.trim())}</option>`).join(''), oe = opts('exp'), oi = opts('inc');
  const badge = i => i.sub ? '<span class="mut">подписка: ' + esc(i.sub.name) + '</span>' : i.debt ? '<span class="pos">' + (i.dir === 'in' ? 'вернули долг: ' : 'в долг: ') + esc(i.debt) + '</span>' : i.have ? '<span class="mut">уже загружено</span>' : i.dup ? '<span class="mut">похоже, уже записано</span>' : i.own ? '<span class="mut">перевод себе</span>' : i.dir === 'in' ? '<span class="pos">поступление</span>' : '';
  setTimeout(() => document.querySelectorAll('#main select[data-k]').forEach(s => { const it = IMP.items.find(i => i.key === s.dataset.k); if (it) s.value = it.cat; }), 0);
  return `<div class="r"><button class="pill" onclick="IMP=null;go('more')">‹ Отмена</button><b>${esc(IMP.bank)} · ${IMP.cur}</b><span style="width:70px"></span></div>
  <div class="card" style="margin:12px 0;padding:2px 14px">
    <div class="fld"><label>В счёт</label><select onchange="IMP.acc=this.value;render()">${accOpts().map(([v, nm]) => `<option value="${v}" ${v === IMP.acc ? 'selected' : ''}>${esc(nm)}</option>`).join('')}</select></div>
    <div class="fld"><label>Начиная с даты</label><input type="date" value="${IMP.from}" onchange="IMP.from=this.value;render()"></div>
  </div>
  ${subs.length ? `<div class="h" style="font-size:17px;margin:14px 0 8px">Подписки: ${subs.length}</div>${subs.map(i => `<div class="card" style="margin-bottom:8px;border:1px solid #534AB7">
    <div class="r"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis">🔁 ${esc(i.sub.name)}</b><b style="white-space:nowrap">−${money(i.amt, IMP.cur)}</b></div>
    <small class="mut" style="display:block;margin:2px 0 8px">${i.d.slice(8)}.${i.d.slice(5, 7)} · ${esc(i.merchant.slice(0, 60))}</small>
    <div style="margin-bottom:8px">В подписке записано ${money(i.sub.was, i.sub.cur)}, а банк списал ${i.sub.exact ? '' : '≈ '}${money(i.sub.neu, i.sub.cur)}. Цена изменилась?</div>
    <div class="chips"><button style="${qBtn};background:#fff;color:#000;font-weight:600" onclick="impSub('${i.key}','upd')">Да, теперь ${money(i.sub.neu, i.sub.cur)}</button><button style="${qBtn}" onclick="impSub('${i.key}','keep')">Нет, только в этот раз</button><button style="${qBtn}" onclick="impSub('${i.key}','no')">Это не эта подписка</button></div></div>`).join('')}` : ''}
  ${qs.length ? `<div class="h" style="font-size:17px;margin:14px 0 8px">Вопросы: ${qs.length}</div>${qs.map(i => `<div class="card" style="margin-bottom:8px;border:1px solid #3a3a40">
    <div class="r"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(i.merchant)}</b><b class="${i.dir === 'in' ? 'pos' : ''}" style="white-space:nowrap">${i.dir === 'in' ? '+' : '−'}${money(i.amt, IMP.cur)}</b></div>
    <small class="mut" style="display:block;margin:2px 0 8px">${i.d.slice(8)}.${i.d.slice(5, 7)} · ${esc(i.desc.slice(0, 70))}</small>
    <div style="margin-bottom:8px">${qText(i)}</div>
    <div class="chips"><select style="${qBtn};border:0;max-width:100%;background:#fff;color:#000;font-weight:600" onchange="impAns('${i.key}','cat',this.value)"><option value="">${i.dir === 'in' ? 'Доход → категория' : 'Расход → категория'}</option>${i.dir === 'out' ? oe : oi}</select>
    <button style="${qBtn}" onclick="impAns('${i.key}','debt')">${i.dir === 'in' ? 'Вернули долг' : 'Дал в долг'}</button><button style="${qBtn}" onclick="impAns('${i.key}','own')">Это я себе</button><button style="${qBtn}" onclick="impAns('${i.key}','skip')">Не учитывать</button></div></div>`).join('')}
  <small class="mut" style="display:block;margin:4px 0 14px">Ответ запомню: в следующих выписках такие же операции разнесу сам.</small>` : ''}
  <div class="chips" style="margin-bottom:10px"><span class="pill on">К добавлению: ${n}</span><span class="pill">переводы себе: ${cnt(i => i.own)}</span><span class="pill">уже есть: ${cnt(i => i.have || i.dup)}</span><span class="pill">поступления: ${cnt(i => i.dir === 'in' && !i.own)}</span></div>
  ${a.cur !== IMP.cur ? `<p class="neg">Валюта выписки (${IMP.cur}) не совпадает с валютой счёта (${a.cur}).</p>` : ''}
  <div class="card" style="padding:4px 14px">${list.map(i => `<div class="tx" style="align-items:flex-start"><input type="checkbox" style="width:20px;height:20px;margin-top:8px;flex:none" ${i.on ? 'checked' : ''} ${i.have ? 'disabled' : ''} onchange="impToggle('${i.key}',this.checked)">
    <div class="n" style="white-space:normal">${esc(i.merchant)}<small>${i.d.slice(8)}.${i.d.slice(5, 7)} · ${badge(i) || esc(i.desc.slice(0, 50))}</small>
    <select data-k="${i.key}" style="margin-top:4px;background:#2a2a2f;border:0;border-radius:8px;padding:5px 6px;max-width:100%;font-size:12.5px" onchange="impCat('${i.key}',this.value)"><option value="">— категория —</option>${i.dir === 'out' ? oe : oi}</select></div>
    <div class="a ${i.dir === 'in' ? 'pos' : ''}">${i.dir === 'in' ? '+' : '−'}${money(i.amt, IMP.cur)}</div></div>`).join('') || (qs.length ? '<p class="mut">Ответьте на вопросы выше.</p>' : '<p class="mut">Новых операций после последней записи нет. Чтобы увидеть более ранние, измените дату выше.</p>')}</div>
  <button class="btn" onclick="impSave()">Добавить: ${n} (−${money(sum, IMP.cur)})${qs.length + subs.length ? ' · вопросов осталось: ' + (qs.length + subs.length) : ''}</button>
  <small class="mut" style="display:block;margin-top:8px">Переводы самому себе не учитываются. Всё, в чём я не уверен, вынесено в вопросы выше.</small>`;
}
function impToggle(k, v) { const it = IMP.items.find(i => i.key === k); if (it) it.on = v; const y = $('#main').scrollTop; render(); $('#main').scrollTop = y; }
function impCat(k, v) { const it = IMP.items.find(i => i.key === k); if (it) { it.cat = v; if (v) delete it.debt; } }
const impKw = it => it.merchant.toLowerCase().replace(/^перевод:\s*/, '').trim();
function impRule(kw, cat) { if (kw.length < 3) return; S.rules = S.rules || []; const r = S.rules.find(r => r.kw === kw); if (r) { Object.assign(r, { cat, u: Date.now() }); delete r.x; } else S.rules.push({ id: uid(), kw, cat, u: Date.now() }); }
// The user's answer to one unclear operation; the same answer goes to the other open questions about the same payee.
function impAns(k, how, v) {
  const it = IMP.items.find(i => i.key === k); if (!it || (how === 'cat' && !v)) return;
  if (how === 'debt') { // a loan given or returned: not an expense, not income
    const who = (prompt(it.dir === 'in' ? 'Кто вернул долг?' : 'Кому дали в долг?', it.merchant.replace(/^(Перевод|От):\s*/, '')) || '').trim(); if (!who) return;
    it.debt = who; it.q = false; it.on = true; it.cat = ''; const y = $('#main').scrollTop; render(); $('#main').scrollTop = y; return;
  }
  const kw = impKw(it), same = how === 'skip' || it.dup ? [it] : IMP.items.filter(i => i.q && !i.dup && i.dir === it.dir && impKw(i) === kw);
  for (const i of same) { i.q = false; if (how === 'cat') { i.cat = v; i.guess = v; i.on = true; } else { i.on = false; if (how === 'own') i.own = true; } }
  if (how !== 'skip' && !it.dup) { impRule(kw, how === 'own' ? 'own' : v); save(); }
  const y = $('#main').scrollTop; render(); $('#main').scrollTop = y;
  if (same.length > 1) toast('Так же отвечено ещё на ' + (same.length - 1));
}
function impSub(k, how) {
  const it = IMP.items.find(i => i.key === k); if (!it || !it.sub) return;
  if (how === 'no') { delete it.sub; it.cat = it.guess = ''; it.q = true; it.on = false; } else it.sub.ans = how;
  const y = $('#main').scrollTop; render(); $('#main').scrollTop = y;
}
function impSave() {
  const list = impList().filter(i => i.on && !i.have), a = accMap.get(IMP.acc); if (!list.length) return toast('Ничего не выбрано');
  if (list.some(i => !i.cat && !i.debt)) return toast('У каждой отмеченной операции должна быть категория');
  S.rules = S.rules || [];
  let upd = 0;
  for (const i of list) if (i.sub) { // the bank's charge replaces the record the app made from the subscription
    const old = i.sub.tx && S.tx.find(t => t.id === i.sub.tx); if (old) { old.x = 1; old.u = Date.now(); }
    const r = S.rec.find(r => r.id === i.sub.id); if (r && i.sub.ans === 'upd') { r.amt = i.sub.neu; r.u = Date.now(); upd++; }
  }
  for (const i of list) {
    if (i.debt) { S.tx.push({ id: i.key, t: i.dir === 'out' ? 'l' : 'r', who: i.debt, d: i.d, ts: Date.parse(i.d + 'T12:00'), acc: IMP.acc, amt: r2(i.amt), k: r2(conv(i.amt, a.cur, BASE)), note: i.merchant, src: IMP.bank, u: Date.now() }); continue; }
    S.tx.push({ id: i.key, t: i.dir === 'out' ? 'e' : 'i', d: i.d, ts: Date.parse(i.d + 'T' + (/^\d\d:\d\d$/.test(i.time) ? i.time : '12:00')), acc: IMP.acc, amt: r2(i.amt), cat: i.cat, k: r2(conv(i.amt, a.cur, BASE)), note: i.merchant, ...(i.orig ? { orig: i.orig } : {}), src: IMP.bank, u: Date.now() });
    if (i.cat !== i.guess) impRule(impKw(i), i.cat);
  }
  save(); const n = list.length; IMP = null; view = 'ops'; month = today().slice(0, 7); render(); toast('Добавлено операций: ' + n + (upd ? ' · подписок обновлено: ' + upd : ''));
}
