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
function keyed(bank, acct, items) { const seen = new Map(); for (const it of items) { const base = hash([bank, acct, it.d, it.ref || it.time || '', it.dir, it.amt.toFixed(2), it.desc].join('|')), n = seen.get(base) || 0; seen.set(base, n + 1); it.key = 'imp:' + base + (n ? '-' + n : ''); } return items; }
// Whole names only: a relative whose surname differs by one ending is another person.
const isOwn = (text, own) => { const t = text.toLowerCase(), L = /[a-zа-яё]/; return own.some(n => { for (let i = n ? t.indexOf(n) : -1; i >= 0; i = t.indexOf(n, i + 1)) if (!L.test(t[i - 1] || '') && !L.test(t[i + n.length] || '')) return true; return false; }); };
const CASH_RE = /krgz(atm|pvn)|ВЫДАЧА СО СЧЕТА|QR АТМ|ОБНАЛИЧИВАНИ/i; // taking out cash is not spending

function mbankMerchant(desc) {
  let m;
  if (desc.includes('\\')) { const p = desc.split('\\').map(x => x.trim()).filter(x => /[A-Za-zА-Яа-я]/.test(x) && !/^[A-Z]{0,3}\d+$/.test(x)); if (p.length) return p[p.length - 1]; }
  if ((m = desc.match(/^QR\/"?([^"\/]+)"?\//))) return m[1].trim();
  if ((m = desc.match(/Оплата заказа в (.+?)\s+[0-9a-f]{8}-/i))) return m[1].trim();
  if ((m = desc.match(/Перевод по номеру телефона[^.]*\.\s*\d+\/\s*([^\/]+?)\s*\//))) return 'Перевод: ' + m[1];
  if ((m = desc.match(/Получатель:\s*(Оплата|Перевод) по QR\.\s*[^\/]+\/[^\/]+\/([^\/]+)\//))) return (m[1] === 'Перевод' ? 'Перевод: ' : '') + m[2].replace(/\.+$/, '').trim();
  if ((m = desc.match(/Получатель:\s*([^.]+)\./))) return m[1].trim();
  if (/CASH IN/i.test(desc)) return 'Пополнение';
  if (/денежным конвертом/i.test(desc)) return 'Денежный конверт'; if (/^(Операции[^:]*:\s*)?Возврат перевода/i.test(desc)) return 'Возврат перевода';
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
  const full = out.filter(o => o.items.length); if (!full.length) throw new Error('в файле нет операций');
  return full.sort((a, b) => b.items.length - a.items.length); // one statement per currency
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
      own: (/^От: /.test(merchant) && !who) || /MBANK|E-? ?WALLET|между (своими )?счетами|Пополнение (счета|карты)/i.test(desc) || (!!who && isOwn(who, own)) });
  }
  return { bank: 'Demir', cur, acct, close: below('ИСХОДЯЩИЙ ОСТАТОК:') ? amtOf(below('ИСХОДЯЩИЙ ОСТАТОК:')) : undefined, items: keyed('demir', acct, items) };
}
/* ---------- .xlsx: a zip with XML tables inside ---------- */
async function readXlsx(buf) {
  const u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), td = new TextDecoder(); let e = u.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('это не файл Excel .xlsx');
  const files = new Map(); for (let i = 0, n = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true); i < n; i++) {
    const m = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), lo = dv.getUint32(p + 42, true), ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    files.set(td.decode(u.subarray(p + 46, p + 46 + nl)), { m, raw: u.subarray(ds, ds + cs) }); p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  const get = async name => { const f = files.get(name); if (!f) return ''; return f.m === 8 ? new Response(new Blob([f.raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : td.decode(f.raw); };
  const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&amp;/g, '&');
  const texts = x => [...x.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => dec(m[1])).join('');
  const ss = [...(await get('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m => texts(m[1]));
  const first = [...files.keys()].filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0])[0]; if (!first) throw new Error('в файле нет таблицы');
  const colN = r => { let n = 0; for (const c of r) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; }, rows = [];
  for (const r of (await get(first)).matchAll(/<(?:\w+:)?row[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row = []; for (const c of r[1].matchAll(/<(?:\w+:)?c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = (c[1].match(/r="([A-Z]+)\d+"/) || [])[1], t = (c[1].match(/t="(\w+)"/) || [])[1], b = c[2] || '', v = (b.match(/<(?:\w+:)?v[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/) || [])[1];
      row[ref ? colN(ref) : row.length] = t === 's' ? ss[+v] : t === 'inlineStr' ? texts(b) : v == null ? '' : dec(v);
    } rows.push(Array.from(row, x => (x || '').replace(/\s+/g, ' ').trim()));
  }
  return rows;
}
// Which bank does this table belong to? Returns a list: one statement per currency.
function parseTable(rows, own) {
  if (rows.some(r => r.some(c => /^Operation #/.test(c)))) return [parseKicb(rows, own)];
  if (rows.some(r => r.includes('Payout method') && r.includes('Running balance'))) return parsePayoneer(rows, own);
  if (rows.some(r => r.includes('TransferWise ID'))) return parseWise(rows, own);
  throw new Error('не узнал банк. Подходят выписки KICB, Payoneer и Wise');
}
function parseKicb(rows, own) {
  const flat = rows.map(r => r.filter(Boolean)), after = re => (flat.find(r => re.test(r[0] || '')) || [])[1] || '', cur = after(/^Валюта/) || 'KGS', acct = after(/^Номер сч/), h = rows.findIndex(r => r.some(x => /^Operation #/.test(x))), items = [];
  for (const r of flat.slice(h + 1)) {
    const v = (r[1] || '').match(/^(\d\d)\.(\d\d)\.(\d{4})/), a = +r.at(-2); if (!v || r.length < 5 || !a) continue;
    const type = r.length > 5 ? r[2] : '', desc = r.slice(r.length > 5 ? 3 : 2, -2).join(' '), tr = desc.match(/TRN_TIME[: ]\s*(\d\d)[-.](\d\d)[-.](\d{2,4})(?: (\d\d:\d\d))?/), time = tr?.[4] && tr[4] !== '00:00' ? tr[4] : '';
    let merchant, card = false, person = '', m;
    if ((m = desc.match(/(?:POS payment|Refund|payment|Withdrawal|Cash)[^(]*? at\s+(.+?)\s*(?:\([^)]*\))?\s*BY_CARD/i))) { card = true; merchant = m[1].replace(/\s*-\s*\d+REF$/i, ''); }
    else if ((m = desc.match(/Платеж через i-bank:\s*"?([^",]+)"?,\s*Л\/с:\s*(\S+?),\s*(.+?),?\s*(?:,null\s*)?TRN_TIME/i))) { person = m[3].replace(/[\s,]+$/, ''); merchant = m[1] === 'ELQR' ? 'Перевод: ' + person : m[1] + ' ' + person; }
    else if ((m = desc.match(/Sender:'([^']+)'/))) { person = m[1]; merchant = 'От: ' + person; }
    else { person = type; const p = type.split('/').map(x => x.trim()).filter(x => /[a-zа-яё]{3}/i.test(x) && !/^(KGS|USD|EUR)?\s*(curr?\.?\s*acc\.?|card acc)?$/i.test(x)); merchant = (p[0] || desc).slice(0, 60); }
    items.push({ d: tr ? `${tr[3].length === 2 ? '20' + tr[3] : tr[3]}-${tr[2]}-${tr[1]}` : `${v[3]}-${v[2]}-${v[1]}`, time, ref: r[0], dir: a < 0 ? 'out' : 'in', amt: Math.abs(a), desc: (type && !/^\d+$/.test(type) ? type + ': ' : '') + desc, merchant,
      ...(/Обмен валют/i.test(desc) ? { fx: amtOf((desc.match(/по курсу\s*([\d.,]+)/i) || [])[1] || '') || undefined } : {}), own: !card && (/Обмен валют/i.test(desc) || isOwn(person + ' ' + merchant, own)) });
  }
  if (!items.length) throw new Error('в выписке нет операций');
  const close = after(/^Исходящий остаток/); return { bank: 'KICB', cur, acct, close: close === '' ? undefined : +close, items: keyed('kicb', acct, items) };
}
const byCur = (bank, acct, all, close = {}) => { const g = new Map(); for (const i of all) (g.get(i.cur) || g.set(i.cur, []).get(i.cur)).push(i); if (!g.size) throw new Error('в выписке нет операций'); return [...g].map(([cur, items]) => ({ bank, cur, acct, close: close[cur], items: keyed(bank.toLowerCase(), acct, items) })).sort((a, b) => b.items.length - a.items.length); };
function parsePayoneer(rows, own) {
  const h = rows.findIndex(r => r.includes('Payout method')), col = n => rows[h].indexOf(n), c = { cur: col('Currency'), d: col('Transaction date'), t: col('Transaction time'), in: col('Credit amount'), out: col('Debit amount'), st: col('Status'), ds: col('Description'), bal: col('Running balance') }, all = [], close = {};
  for (const r of rows.slice(h + 1)) {
    const m = (r[c.d] || '').match(/^(\d\d)-(\d\d)-(\d{4})/), a = amtOf(r[c.in] || 0) + amtOf(r[c.out] || 0); if (!m || !a || /cancel|declin|fail/i.test(r[c.st] || '')) continue;
    const desc = r[c.ds] || '', p = desc.match(/^Payment (?:to|from) (.+)$/i), k = desc.match(/^Card charge \((.+)\)$/i);
    if (!((r[c.cur] || 'USD') in close)) close[r[c.cur] || 'USD'] = amtOf(r[c.bal] || 0); all.push({ cur: r[c.cur] || 'USD', d: `${m[3]}-${m[1]}-${m[2]}`, time: (r[c.t] || '').slice(0, 5), dir: a < 0 ? 'out' : 'in', amt: Math.abs(a), desc, merchant: k ? k[1] : p ? (a < 0 ? 'Перевод: ' : 'От: ') + p[1] : desc.slice(0, 60), own: /^Withdrawal/i.test(desc) || (!!p && isOwn(p[1], own)) });
  }
  return byCur('Payoneer', 'usd', all, close); // the newest row comes first
}
function parseWise(rows, own) {
  const h = rows.findIndex(r => r.includes('TransferWise ID')), H = rows[h], f = (r, n) => r[H.indexOf(n)] || '', body = rows.slice(h + 1).filter(r => f(r, 'Date')), all = [];
  // Excel reads 09-12 as 12 September and leaves 16-12 as text, so in such a file the day and the month of real dates are swapped.
  const ser = body.map(r => f(r, 'Date')).filter(x => /^\d{5}(\.\d+)?$/.test(x)).map(x => new Date((+x - 25569) * 864e5).toISOString().slice(0, 10)), swap = ser.length > 0 && ser.every(d => +d.slice(8) <= 12);
  for (const r of body) {
    const s = f(r, 'Date'), m = s.match(/^(\d\d)-(\d\d)-(\d{4})/), a = +f(r, 'Amount'); let d = m ? `${m[3]}-${m[2]}-${m[1]}` : ''; if (!d && /^\d{5}/.test(s)) { d = new Date((+s - 25569) * 864e5).toISOString().slice(0, 10); if (swap) d = d.slice(0, 5) + d.slice(8) + '-' + d.slice(5, 7); }
    if (!d || !a) continue; const desc = f(r, 'Description'), who = a < 0 ? f(r, 'Payee Name') : f(r, 'Payer Name'), shop = f(r, 'Merchant'), fee = /^FEE-/.test(f(r, 'TransferWise ID'));
    all.push({ cur: f(r, 'Currency') || 'USD', d, time: (f(r, 'Date Time').match(/ (\d\d:\d\d)/) || [])[1] || '', ref: f(r, 'TransferWise ID'), dir: a < 0 ? 'out' : 'in', amt: Math.abs(a), desc, merchant: fee ? 'Комиссия Wise' : shop || (who ? (a < 0 ? 'Перевод: ' : 'От: ') + who : desc.slice(0, 60)), own: !fee && !shop && (/^(Converted|Moved)/i.test(desc) || isOwn(who, own)) });
  }
  const close = {}; for (const r of body) { const cu = f(r, 'Currency') || 'USD'; if (!(cu in close) && f(r, 'Running Balance') !== '') close[cu] = +f(r, 'Running Balance'); }
  return byCur('Wise', 'wise', all, close);
}
/* MBank statement in PDF. pages = [[{x, y, w, s}]], the same pieces as for Demir. */
function parseMbankPdf(pages, own) {
  const lines = []; for (const pg of pages) { const L = []; for (const i of pg.slice().sort((a, b) => b.y - a.y || a.x - b.x)) { const l = L.find(q => Math.abs(q.y - i.y) <= 2); if (l) l.p.push(i); else L.push({ y: i.y, p: [i] }); } for (const l of L) lines.push(l.p.sort((a, b) => a.x - b.x).map(i => ({ x: i.x, s: i.s.trim() }))); }
  const acct = (lines.flat().map(i => i.s.match(/по счету №\s*(\d+)/)).find(Boolean) || [])[1] || '', items = []; let cur = null;
  for (const p of lines) {
    const m = p[0].x < 62 && p[0].s.match(/^(\d\d)\.(\d\d)\.(\d{4})(?: (\d\d:\d\d))?$/), text = p.map(i => i.s).join(' ');
    if (m) { const a = p.find(i => i.x >= 440 && /^[+-]/.test(i.s)); cur = null; if (!a) continue; const v = amtOf(a.s); if (!v) continue; cur = { d: `${m[3]}-${m[2]}-${m[1]}`, time: m[4] || '', dir: v < 0 ? 'out' : 'in', amt: Math.abs(v), type: p.filter(i => i !== p[0] && i !== a).map(i => i.s).join(' ').replace(/:$/, ''), desc: '' }; items.push(cur); continue; }
    if (/^Всего (списаний|пополнений)/.test(text)) { cur = null; continue; }
    if (cur && p[0].x >= 130 && !/^Дата операции/.test(text)) cur.desc += (cur.desc ? ' ' : '') + text;
  }
  if (!items.length) throw new Error('не нашёл операций в выписке МБанка');
  for (const i of items) {
    i.merchant = /^Операции по карте/.test(i.type) && /Возврат после корректировки/i.test(i.desc) ? 'Возврат 1 %' : mbankMerchant(i.desc); if (/^Перевод/.test(i.type) && !/^(Перевод|От)/.test(i.merchant) && !/visa|mastercard/i.test(i.merchant)) i.merchant = 'Перевод: ' + i.merchant;
    i.own = /Cash-?in|между своими/i.test(i.type) || /CASH IN|DEMIRBANK|КЭШИН|Пополнение депозита|Перевод между (своими )?счетами/i.test(i.desc) || (!/^Операции по карте/.test(i.type) && isOwn(i.merchant, own)); if (i.dir === 'in' && !i.own && !/^(От|Возврат|Денежный)/.test(i.merchant) && !(/^Операции по карте/.test(i.type) && /(^|\\)\d{3}\\/.test(i.desc))) i.merchant = 'От: ' + i.merchant.replace(/^Перевод:\s*/, ''); i.desc = i.type + ': ' + i.desc; delete i.type;
  }
  const flat = pages[0], lab = flat.find(i => /^Баланс на конец/.test(i.s.trim())), val = lab && flat.filter(i => Math.abs(i.x - lab.x) < 6 && i.y < lab.y && lab.y - i.y < 45 && /^-?[\d ,.\s]+(KGS|сом)?$/i.test(i.s.trim()) && /\d/.test(i.s)).sort((a, b) => b.y - a.y)[0];
  return { bank: 'MBank', cur: 'KGS', acct, close: val ? amtOf(val.s.replace(/[^\d ,.-]/g, '')) : undefined, items: keyed('mbank', acct, items) };
}
const parsePdf = (pages, own) => pages[0]?.some(i => /Выписка по счету №/.test(i.s)) ? parseMbankPdf(pages, own) : parseDemir(pages, own);
// Clean-up common to every bank: cash is not spending, a returned payment cancels the charge, 1 % cashback lowers its purchase.
function tidy(st) {
  const day = d => Date.parse(d) / 864e5, L = st.items, drop = new Set(), key = s => s.toLowerCase().replace(/[^a-zа-яё0-9]/g, '').slice(0, 5);
  for (const i of L) if (CASH_RE.test(i.merchant + ' ' + i.desc)) i.own = i.cash = true;
  // MBank prints «Возврат после корректировки платежа» but gives no money: only without these rows do its opening and closing balances agree.
  for (const p of L) if (/Возврат после корректировки/i.test(p.desc)) drop.add(p);
  // A refund by the shop: the whole sum cancels the purchase, a part lowers it. A foreign one comes back at another rate and without the shop's name.
  for (const p of L) if (p.dir === 'in' && !p.own && !drop.has(p) && !/^(От|Перевод)/.test(p.merchant)) {
    const rev = /^Reversal of international/i.test(p.merchant), c = L.filter(x => x.dir === 'out' && !x.own && !drop.has(x) && day(p.d) - day(x.d) >= 0 && day(p.d) - day(x.d) <= (rev ? 14 : 45) && (rev ? x.orig && x.amt >= p.amt * .985 && x.amt <= p.amt * 1.045 : (Math.abs(x.amt - p.amt) < .011 ? key(x.merchant) === key(p.merchant) : x.merchant === p.merchant && x.amt > p.amt))).sort((x, y) => (Math.abs(y.amt - p.amt) < .011) - (Math.abs(x.amt - p.amt) < .011) || day(y.d) - day(x.d));
    const b = c[0]; if (!b) continue; drop.add(p); const left = Math.round((b.amt - p.amt) * 100) / 100; if (left < .02) drop.add(b); else { b.back = p.amt; b.amt = left; }
  }
  st.items = L.filter(i => !drop.has(i)); return st;
}

/* ---------- category guessing ---------- */
const GUESS = [
  [/yandex\.?go scooter|scooter|самокат/i, ['Scooter']], [/glovo|yandex eda|яндекс\.?\s?еда|dodo|kfc|burger|pizza|пицц|кафе|cafe|coffee|кофе/i, ['Fast food', 'Restaurant']], [/restaurant|ресторан|chaihana|чайхана|supara|супара|sushi|суши/i, ['Restaurant', 'Fast food']],
  [/yandex\.?\s?go|taxi|такси|namba/i, ['Taxi']], [/wildberries|taobao|ozon|aliexpress|lalafo/i, ['Shopping']],
  [/globus|vkus market|narodn|народный|frunze|фрунзе|market|маркет|konbini|shoro|азия|tokoch/i, ['Groceries']], [/apteka|аптека|pharm/i, ['Pills', 'Health']], [/medistom|медистом|stomat|стомат|dental|dentos/i, ['Dentist', 'Health']], [/госпитал|больниц|поликлиник|клиник|clinic|hospital/i, ['Health']],
  [/avtomoyka|автомойк|парковк|parking|азс|gazprom/i, ['Car']], [/megacom|мегаком|beeline|nur telecom/i, ['Mobile']], [/saima|aknet|megaline|интернет/i, ['Internet']],
  [/e-visa|viator|getyourguide|airbnb|booking|agoda|hotel|отель/i, ['Vacation']], [/kiwi\.com|mtravel|wingie|pegasus|airlines|aviasales|turkish air|ajet/i, ['Airplane']], [/upwork/i, ['YouTube Video Editing', 'Fees']],
  [/mykid|детский сад|kindergarten/i, ['Kindergarten']], [/бытовая химия/i, ['Washing and cleaning']], [/gym|fitness|hevy/i, ['Sport']],
  [/adobe|topaz|cloudflare|workspace|higgsfield|elevenlabs|artlist|vidiq|trello|openai|chatgpt|spotify|google|canva|envato|capcut|anthropic|claude/i, ['Software']], [/комисси/i, ['Fees']]
];
const RU = { 'Scooter': 'Самокат', 'Fast food': 'Фастфуд', 'Restaurant': 'Кафе', 'Taxi': 'Такси', 'Shopping': 'Покупки', 'Groceries': 'Продукты', 'Pills': 'Лекарства', 'Dentist': 'Стоматолог', 'Health': 'Здоровье', 'Car': 'Машина', 'Mobile': 'Связь', 'Internet': 'Интернет', 'Vacation': 'Отпуск', 'Airplane': 'Авиабилеты', 'YouTube Video Editing': 'YouTube', 'Fees': 'Комиссии', 'Kindergarten': 'Садик', 'Washing and cleaning': 'Стирка и уборка', 'Sport': 'Спорт', 'Software': 'Программы' };

if (typeof module !== 'undefined') module.exports = { readBiff, parseMbank, parseXml, parseDemir, parseTable, parsePdf, readXlsx, tidy, isOwn, amtOf, GUESS, OWN_DEFAULT };

/* ---------- import screen (browser only; uses the app's globals) ---------- */
const SERVICE_RE = GUESS.find(g => g[1][0] === 'Software')[0];
// Statements being sorted out. They are kept on this device until every question is answered, also after a restart.
let IMPS = [], IMP = null;
function saveImp() { dbSet('imp', IMPS).catch(e => toast('Не удалось сохранить разбор: ' + e.message)); }
async function loadImp() { try { IMPS = (await dbGet('imp')) || []; } catch (e) { IMPS = []; } IMPS.forEach(classify); IMP = IMPS[0] || null; }
function pickStmt() { $('#stmt').value = ''; $('#stmt').click(); }
// The kind of a file by its first bytes: a bank's app may send it without the right ending.
async function stmtKind(f) { const b = new Uint8Array(await f.slice(0, 8).arrayBuffer()), s = String.fromCharCode(...b), n = (f.name.toLowerCase().match(/\.(pdf|xlsx?|xml)$/) || [''])[0]; return s.startsWith('%PDF') ? '.pdf' : s.startsWith('PK') ? '.xlsx' : b[0] === 0xD0 && b[1] === 0xCF ? '.xls' : n || (/^(ï»¿)?\s*</.test(s) ? '.xml' : ''); }
async function onStmtFile(f) {
  try {
    const own = [...OWN_DEFAULT, ...(S.settings.own || [])].map(x => x.toLowerCase()), name = await stmtKind(f);
    let st;
    if (name.endsWith('.xml')) st = parseXml(await f.text(), own);
    else if (name.endsWith('.xls')) st = [parseMbank(readBiff(await f.arrayBuffer()), own)];
    else if (name.endsWith('.pdf')) { toast('Читаю PDF…'); st = [parsePdf(await readPdf(await f.arrayBuffer()), own)]; }
    else if (name.endsWith('.xlsx')) st = parseTable(await readXlsx(await f.arrayBuffer()), own);
    else return toast('Подходят файлы .pdf, .xls, .xlsx и .xml');
    st.forEach(tidy); st.slice().reverse().forEach(prepImport); go('imp');
  } catch (e) { toast('Не удалось прочитать выписку: ' + e.message); }
}
// Text pieces with positions from a PDF. pdf.js is loaded only when a PDF is picked.
async function readPdf(buf) {
  const pdfjs = await import('./pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise, pages = [];
  for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); pages.push(tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }))); }
  return pages;
}
const dayN = d => Date.parse(d) / 864e5;
function prepImport(st) {
  reindex();
  const accs = shownAccs().filter(a => !a.dep), acc = accs.find(a => a.cur === st.cur) || accs[0]; realFrom(st);
  // The 1Money history (numeric ids) is taken as complete up to its last day; everything after it comes from the statement.
  // Own entries and subscriptions must not move this date, or earlier bank operations would be hidden.
  const last = S.tx.reduce((m, t) => !t.x && /^\d+$/.test(t.id) && t.d > m && t.d <= today() ? t.d : m, '');
  const same = p => p.bank === st.bank && p.cur === st.cur && p.acct === st.acct, prev = IMPS.find(same), was = new Map((prev?.items || []).map(i => [i.key, i]));
  const keys = new Set(st.items.map(i => i.key));
  const items = [...st.items.map(i => was.get(i.key)?.ans || was.get(i.key)?.nodup ? was.get(i.key) : i), ...(prev?.items || []).filter(i => !keys.has(i.key))];
  IMP = { bank: st.bank, cur: st.cur, acct: st.acct, items, acc: prev && accMap.has(prev.acc) ? prev.acc : acc.id, from: S.settings.bankTill || (last ? iso(new Date(Date.parse(last + 'T12:00') + 864e5)) : '') };
  IMPS = [IMP, ...IMPS.filter(p => !same(p))]; classify(IMP); saveImp();
}
// The closing balance of the statement goes to the check, if this bank account is listed there.
function realFrom(st) {
  const l = S.settings.real?.list, a = st.bank + ':' + st.acct, d = st.items.reduce((m, i) => i.d > m ? i.d : m, ''), x = l?.find(q => q.a === a && q.c === st.cur); if (!x || st.close == null || d < x.d || d === x.d && x.s !== d) return; // a balance typed by hand on that day is newer
  setS('real', { list: l.map(q => q === x ? { ...x, v: st.close, d, s: d } : q) });
}
// The category for things the owner does not remember. It is an answer about one operation, never a rule for the next ones.
const isUnk = id => !!id && (id === S.settings.unk || /^не помню$/i.test(catMap.get(id)?.name || ''));
// Decide what every operation is. Operations the user already answered (ans) stay as they are.
function classify(P) {
  reindex();
  const have = new Set(S.tx.map(t => t.id));
  const pool = S.tx.filter(t => !t.x && t.t !== 'x' && accMap.has(t.acc) && !t.id.startsWith('imp:') && (!P.from || t.d >= iso(new Date(Date.parse(P.from + 'T12:00') - 7 * 864e5)))).map(t => ({ t, c: accMap.get(t.acc).cur, n: dayN(t.d), used: false }));
  const expCats = live(S.cats).filter(c => c.type === 'exp');
  const byName = (list, names) => { for (const n of names) { const c = list.find(c => [n, RU[n]].some(x => x && c.name.trim().toLowerCase() === x.toLowerCase())); if (c) return c.id; } return ''; };
  const words = new Map(), names = new Map(), nameKey = s => s.toLowerCase().replace(/^перевод:\s*/, '').replace(/[^a-zа-яё0-9]+/gi, ' ').trim(), val0 = t => t.k || conv(t.amt, accMap.get(t.acc)?.cur || BASE, BASE), debtors = debts().filter(p => Object.values(p.net).some(v => Math.abs(v) > .004)).map(p => p.name.toLowerCase().split(/\s+/)[0]).filter(w => w.length > 3);
  const toDebtor = it => debtors.includes(nameKey(it.merchant).split(' ')[0]), GEN = new Set(['осоо', 'osoo', 'ооо', 'llc', 'mpay', 'bank', 'через', 'город', 'городок', 'перевод', 'оплата', 'покупка', 'магазин', 'платеж', 'сервис', 'центр', 'shop', 'store', 'online', 'global', 'paypal', 'bishkek', 'бишкек']);
  const pure = (m, min, share) => { let tot = 0, b = null; for (const n of m.values()) tot += n; for (const [c, n] of m) if (n >= min && n / tot >= share && okCat(c) && (!b || n > b.n)) b = { c, n, p: n / tot }; return b; };
  const peak = new Map(); for (const t of S.tx) { if (t.x || t.t !== 'e' || !t.note || isUnk(t.cat)) continue; if (t.id.startsWith('imp:')) { const k = nameKey(t.note), v = val0(t); if (v > (peak.get(k) || 0)) peak.set(k, v); } if (t.id.startsWith('imp:') && t.cat !== S.settings.small?.cat) { const k = nameKey(t.note), m = names.get(k) || names.set(k, new Map()).get(k); m.set(t.cat, (m.get(t.cat) || 0) + 1); } for (const w of t.note.toLowerCase().split(/[^a-zа-яё0-9]+/i)) if (w.length >= 3 && !/^\d+$/.test(w)) { const m = words.get(w) || words.set(w, new Map()).get(w); m.set(t.cat, (m.get(t.cat) || 0) + 1); } }
  const okCat = id => catMap.has(id) && !catMap.get(id).x && !catMap.get(id).h;
  const RULES = live(S.rules || []).slice().sort((a, b) => (b.lo != null) - (a.lo != null) || b.kw.length - a.kw.length), topOf = id => catMap.get(id)?.parent || id;
  const guess = it => {
    const text = (it.merchant + ' ' + it.desc).toLowerCase();
    for (const r of RULES) if (!isUnk(r.cat) && text.includes(r.kw) && inBand(r, it) && (r.cat === 'own' || (okCat(r.cat) && (catMap.get(r.cat).type === 'exp') === (it.dir === 'out')))) return r.cat;
    if (it.dir === 'in') return '';
    const person = /^Перевод:/.test(it.merchant), whole = names.get(nameKey(it.merchant)), w0 = whole && pure(whole, 1, .6); if (w0) return w0.c;
    if (person && toDebtor(it)) return ''; // the owner may be lending more: ask
    let best = null; if (!person) for (const w of it.merchant.toLowerCase().split(/[^a-zа-яё0-9]+/i)) { const m = !GEN.has(w) && words.get(w), b = m && pure(m, 3, .7); if (b && (!best || b.p > best.p + .001 || Math.abs(b.p - best.p) <= .001 && b.n > best.n)) best = b; }
    if (best) return best.c;
    for (const [re, names] of GUESS) if (re.test(text)) { const id = byName(expCats, names); if (id) return id; }
    return '';
  };
  // Which subscription is this charge? The names must share a word; a charge the app already wrote nearby wins, then the closest amount.
  const STOPW = new Set(['subscription', 'plan', 'account', 'updated', 'price', 'second', 'приложение', 'аккаунт', 'подписка', 'для', 'год', 'the', 'app', 'com']);
  const recs = live(S.rec).filter(r => r.active && !r.man && accMap.has(r.acc) && r.amt > 0).map(r => ({ r, w: r.name.toLowerCase().split(/[^a-zа-яё0-9]+/i).filter(w => w.length >= 3 && !/^\d+$/.test(w) && !STOPW.has(w)) }));
  const nearest = (n, f) => pool.filter(p => !p.used && f(p)).sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n))[0];
  const span = r => r.every === 'week' ? 2 : 6;
  const subMatch = (it, n) => {
    const text = (it.merchant + ' ' + it.desc).toLowerCase(), c = [];
    for (const { r, w } of recs) {
      const rs = srvOf(r.name), ts = srvOf(text), hits = w.filter(x => text.includes(x)), sc = hits.length + (rs && rs === ts ? 2 : 0); if (!sc || rs && ts && rs !== ts || sc === 1 && hits[0] === 'google' && w.length > 1 || /year|half/.test(r.every) && Math.abs(dayN(r.next) - n) > 40) continue;
      const rc = accMap.get(r.acc).cur, exact = (it.orig && it.orig.c === rc) || P.cur === rc, neu = it.orig && it.orig.c === rc ? it.orig.a : r2(conv(it.amt, P.cur, rc));
      const old = nearest(n, p => p.t.t === 'e' && Math.abs(p.n - n) <= span(r) && (p.t.rid === r.id || (p.t.note || '').trim().toLowerCase() === r.name.toLowerCase()));
      if (!old && neu < r.amt * .4) continue;
      c.push({ r, sc, neu, diff: Math.abs(neu - r.amt) / r.amt, exact, rc, old });
    }
    return c.sort((a, b) => b.sc - a.sc || (b.diff < .03) - (a.diff < .03) || !!b.old - !!a.old || a.diff - b.diff)[0];
  };
  // money that only moves: an exchange at the bank, a deposit top-up. o: the other account, amt: the sum in its currency.
  const shown = shownAccs(), usd = shown.find(a => a.cur === 'USD' && !a.dep), depo = shown.filter(a => a.dep && a.cur === P.cur);
  const moveOf = it => it.fx && P.cur === BASE && usd ? { o: usd.id, amt: r2(it.amt / it.fx) } : it.dir === 'out' && /Пополнение депозита/i.test(it.desc) && depo.length === 1 ? { o: depo[0].id, amt: it.amt } : null;
  const moved = S.tx.filter(t => !t.x && t.t === 'x' && !t.id.startsWith('imp:')).map(t => ({ t, n: dayN(t.d) })), small = S.settings.small, inBand = (r, it) => r.lo == null || it.dir === 'out' && it.amt >= r.lo && it.amt <= r.hi;
  const eq = (a, b) => Math.abs(a - b) < 0.011, near = (a, b, p) => Math.abs(a - b) <= p * Math.max(a, b);
  // A transfer much bigger than anything this person has ever got may be for something else. Small sums are never asked about.
  const tooBig = it => { if (it.dir !== 'out' || it.own || it.dup || it.auto || it.sub || it.sid || !it.cat || !/^Перевод:.*\s[А-ЯЁA-Z]\.?$/.test(it.merchant) || shareOf(catMap.get(it.cat))) return false; const v = conv(it.amt, P.cur, BASE), p = peak.get(nameKey(it.merchant)); return p > 0 && v >= 10000 && v > p * 3; };
  // Shares are paid about once a month: a sum well above the biggest one of the last year, or a second payment within two weeks, is not the usual share.
  const oddShare = (it, n) => {
    if (it.dir !== 'out' || it.own || it.dup || it.auto || it.sub || !it.cat || !shareOf(catMap.get(it.cat))) return false;
    const v = conv(it.amt, P.cur, BASE), past = S.tx.filter(t => !t.x && t.t === 'e' && t.cat === it.cat && accMap.has(t.acc)).map(t => ({ n: dayN(t.d), v: conv(t.amt, accMap.get(t.acc).cur, BASE) })).filter(p => p.n <= n && p.n > n - 366), top = Math.max(0, ...past.map(p => p.v)); if (past.length < 3) return false;
    return v > top * 1.6 || v > top * .2 && (past.some(p => p.n >= n - 14 && p.v > top * .1) || P.items.some(o => o !== it && o.dir === 'out' && !o.dup && !o.auto && o.cat === it.cat && dayN(o.d) <= n && dayN(o.d) >= n - 14 && (o.d < it.d || conv(o.amt, P.cur, BASE) < v) && conv(o.amt, P.cur, BASE) > top * .1));
  };
  for (const it of P.items) {
    it.have = have.has(it.key); if (it.ans || it.have || (P.from && it.d < P.from)) continue;
    const n = dayN(it.d), tt = it.dir === 'out' ? 'elp' : 'irb'; it.dup = it.auto = false; it.dupOf = it.repl = it.sid = ''; delete it.sub; delete it.move;
    const mvd = moveOf(it); if (mvd) { const s = moved.find(q => !q.used && Math.abs(q.n - n) <= 3 && [q.t.amt, q.t.toAmt].some(v => Math.abs(v - it.amt) <= it.amt * .01)); if (s) s.used = true; Object.assign(it, { move: mvd, own: false, q: false, cat: '', auto: !!s, on: !s }); continue; }
    const find = f => nearest(n, p => tt.includes(p.t.t) && Math.abs(p.n - n) <= 2 && f(p));
    const hit = it.nodup ? null : find(p => (p.c === P.cur && eq(p.t.amt, it.amt)) || (it.orig && ((p.c === it.orig.c && eq(p.t.amt, it.orig.a)) || (p.t.orig && p.t.orig.c === it.orig.c && eq(p.t.orig.a, it.orig.a)))));
    const sm = it.dir === 'out' && !hit ? subMatch(it, n) : null;
    // the same purchase entered by hand in another currency: the amounts are only close, so ask
    const like = hit || sm || it.nodup ? null : find(p => (p.c === P.cur && p.t.orig && near(p.t.amt, it.amt, 0.04)) || (p.c !== P.cur && (!p.t.src || p.t.src === 'Upwork' && /upwork/i.test(it.merchant)) && Math.abs(p.n - n) <= 1 && near(conv(p.t.amt, p.c, P.cur), it.amt, 0.015)));
    const split = !hit && !it.nodup && it.dir === 'out' && /upwork/i.test(it.merchant) ? [...new Set(pool.filter(p => !p.used && p.t.src === 'Upwork' && p.c === P.cur && Math.abs(p.n - n) <= 4).map(p => p.n))].map(k => pool.filter(p => !p.used && p.t.src === 'Upwork' && p.c === P.cur && p.n === k)).find(a => a.length > 1 && eq(a.reduce((s, p) => s + p.t.amt, 0), it.amt)) : null;
    if (split) { for (const p of split) p.used = true; Object.assign(it, { auto: true, own: false, q: false, on: false, cat: split[0].t.cat, guess: split[0].t.cat }); continue; }
    const late = hit || sm || like || it.nodup || it.dir !== 'out' || conv(it.amt, P.cur, 'USD') < 50 ? null : (g => okCat(g) ? nearest(n, p => p.t.t === 'e' && p.t.cat === g && Math.abs(p.n - n) <= 6 && (p.c === P.cur ? eq(p.t.amt, it.amt) : near(conv(p.t.amt, p.c, P.cur), it.amt, .015))) : null)(guess(it));
    const m = hit || like || late;
    if (m) { m.used = true; if (hit && m.t.rid) { it.auto = true; it.sid = m.t.rid; } else if (hit && m.c === P.cur && Math.abs(m.n - n) <= 1 && it.amt >= 1000) it.auto = true; else { it.dup = true; it.dupOf = [catName(m.t.cat), m.t.note, money(m.t.amt, m.c), dm(m.t.d)].filter(Boolean).join(', '); } }
    const g = guess(it); if (g === 'own') it.own = true; else if (it.own && live(S.rules || []).some(r => r.lo != null && r.cat === g && inBand(r, it))) it.own = false;
    it.cat = g && g !== 'own' ? g : ''; it.guess = it.cat; if (it.dup && hit && it.cat && m.t.cat && topOf(m.t.cat) === topOf(it.cat)) { it.dup = false; it.auto = true; }
    if (sm) {
      if (sm.old) sm.old.used = true;
      it.own = false; it.sid = sm.r.id; const oc = sm.old?.t.cat; it.cat = it.guess = okCat(oc) ? oc : okCat(sm.r.cat) ? sm.r.cat : it.cat;
      if (sm.diff > (sm.exact ? 0.02 : 0.08)) it.sub = { id: sm.r.id, name: sm.r.name, was: sm.r.amt, neu: sm.neu, cur: sm.rc, exact: sm.exact };
      it.repl = sm.old ? sm.old.t.id : ''; // the bank's charge takes the place of the app's own record
    }
    if (it.dir === 'in' && it.cat && !it.dup && !it.auto && !it.nodup) { const w = pool.filter(p => !p.used && p.t.t === 'i' && p.t.cat === it.cat && Math.abs(p.n - n) <= 31 && near(conv(p.t.amt, p.c, P.cur), it.amt, .08)).sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n))[0]; if (w && w.c === P.cur && eq(w.t.amt, it.amt)) { w.used = true; it.auto = true; } else if (w) { w.used = true; it.dup = true; it.dupOf = [catName(w.t.cat), w.t.note, money(w.t.amt, w.c), dm(w.t.d)].filter(Boolean).join(', '); } }
    if (!it.cat && !it.own && !it.dup && !it.sub && it.dir === 'out' && !toDebtor(it) && small && okCat(small.cat) && conv(it.amt, P.cur, BASE) <= small.max) it.cat = it.guess = small.cat;
    it.odd = oddShare(it, n) ? 1 : tooBig(it) ? 2 : 0;
    it.q = !it.own && !it.auto && !it.sub && (it.dup || !it.cat || !!it.odd); // unclear: ask the user
    it.on = !it.own && !it.q && !it.auto && !it.sub;
  }
}
const impOpen = i => !i.have && (i.q || (i.sub && !i.sub.ans)); // still waits for an answer
const impIn = (P, i) => !P.from || i.d >= P.from;
const impCount = P => P.items.filter(i => impIn(P, i) && impOpen(i)).length;
function impList() { return IMP.items.filter(i => impIn(IMP, i)).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.time || '').localeCompare(a.time || '')); }
function impKeep(f) { const y = $('#main').scrollTop; f(); saveImp(); render(); $('#main').scrollTop = y; }
function vImp() {
  if (!IMP) return vMore();
  const all = impList(), qs = all.filter(i => i.q && !i.have), subs = all.filter(i => i.sub && !i.sub.ans && !i.have), list = all.filter(i => !impOpen(i)), a = accMap.get(IMP.acc), on = list.filter(i => i.on && !i.have), n = on.length, left = qs.length + subs.length, sum = on.reduce((s, i) => s + (i.dir === 'out' && !i.move ? i.amt : 0), 0);
  const qText = i => i.odd === 2 && !i.dup ? 'Обычно этому человеку вы платите намного меньше. Это «' + esc(catMap.get(i.cat)?.name) + '» или что-то другое?' : i.odd && !i.dup ? 'Похоже на долю автора «' + esc(catMap.get(i.cat)?.name) + '», но сумма или день необычные. Это доля или вы дали в долг?' : i.dup ? 'Похоже, это уже записано: ' + esc(i.dupOf || '') : i.dir === 'in' ? 'Это доход или вы сами себе закинули?' : /^Перевод/.test(i.merchant) ? 'Перевод человеку — это расход? В какую категорию?' : 'Куда отнести этот расход?';
  const cnt = f => list.filter(f).length, opts = t => catOpts(t).map(([v, nm]) => `<option value="${v}">${esc(nm.trim())}</option>`).join(''), oe = opts('exp'), oi = opts('inc');
  const badge = i => i.move && !i.have ? (i.auto ? 'уже записано: ' : '') + (i.fx ? 'обмен по курсу ' + num(i.fx) + ', ' : 'на вклад, ') + esc(accMap.get(i.move.o)?.name || '') : i.debt ? '<span class="pos">' + (i.dir === 'in' ? 'вернули долг: ' : 'в долг: ') + esc(i.debt) + '</span>' : i.have ? 'уже загружено' : i.auto ? 'уже записано как подписка' : i.sid && i.repl ? 'подписка, заменит запись приложения' : i.sid ? 'подписка' : i.own ? 'перевод себе' : i.ans === 'skip' ? 'не учитывать' : i.dir === 'in' ? '<span class="pos">поступление</span>' : '';
  setTimeout(() => document.querySelectorAll('#main select[data-k]').forEach(s => { const it = IMP?.items.find(i => i.key === s.dataset.k); if (it) s.value = it.cat; }), 0);
  const amt = i => `<b class="${i.dir === 'in' ? 'pos' : ''}" style="white-space:nowrap">${i.dir === 'in' ? '+' : '−'}${money(i.amt, IMP.cur)}</b>`;
  return `<div class="r">${bk('home')}<b>Выписка</b><button class="pill" onclick="impDrop()">${ic('trash')} Убрать</button></div>
  ${IMPS.length > 1 ? `<div class="chips" style="margin-top:12px">${IMPS.map((p, k) => `<button class="pill ${p === IMP ? 'on' : ''}" onclick="IMP=IMPS[${k}];render()">${esc(p.bank)} · ${p.cur}${impCount(p) ? ' · ' + impCount(p) : ''}</button>`).join('')}</div>` : ''}
  <div class="card" style="margin:12px 0;padding:2px 18px">
    <div class="fld"><label>Банк</label><span style="flex:1;text-align:right">${esc(IMP.bank)} · ${IMP.cur}</span></div>
    <div class="fld"><label>В счёт</label><select onchange="impKeep(()=>IMP.acc=this.value)">${accOpts().map(([v, nm]) => `<option value="${v}" ${v === IMP.acc ? 'selected' : ''}>${esc(nm)}</option>`).join('')}</select></div>
    <div class="fld"><label>Начиная с даты</label>${dateBox(IMP.from, "impKeep(()=>{IMP.from=this.value;classify(IMP)})")}</div>
  </div>
  ${a.cur !== IMP.cur ? `<p class="neg">Выписка в ${IMP.cur}, а счёт в ${a.cur}. Выберите счёт в ${IMP.cur} или создайте его во вкладке «Счета».</p>` : ''}
  ${subs.length ? `<div class="h" style="font-size:17px;margin:14px 0 8px">Подписки: ${subs.length}</div>${subs.map(i => `<div class="card qc">
    <div class="r"><b class="cut">${ic('repeat')} ${esc(i.sub.name)}</b>${amt(i)}</div>
    <small class="mut">${dm(i.d)} · ${esc(i.merchant.slice(0, 60))}</small>
    <div style="margin:8px 0">В подписке записано ${money(i.sub.was, i.sub.cur)}, а банк списал ${i.sub.exact ? '' : '≈ '}${money(i.sub.neu, i.sub.cur)}. Цена изменилась?</div>
    <div class="chips"><button class="qb w" onclick="impSub('${i.key}','upd')">Да, теперь ${money(i.sub.neu, i.sub.cur)}</button><button class="qb" onclick="impSub('${i.key}','keep')">Нет, только в этот раз</button><button class="qb" onclick="impSub('${i.key}','no')">Это не эта подписка</button></div></div>`).join('')}` : ''}
  ${qs.length ? `<div class="h" style="font-size:17px;margin:14px 0 8px">Вопросы: ${qs.length}</div>${qs.map(i => `<div class="card qc">
    <div class="r"><b class="cut">${esc(i.merchant)}</b>${amt(i)}</div>
    <small class="mut">${dm(i.d)} · ${esc(i.desc.slice(0, 70))}</small>
    <div style="margin:8px 0">${qText(i)}</div>
    <div class="chips">${i.dup ? `<button class="qb w" onclick="impAns('${i.key}','skip')">Да, уже записано</button><button class="qb" onclick="impAns('${i.key}','new')">Нет, это другая операция</button>` : `${i.odd ? `<button class="qb w" onclick="impAns('${i.key}','cat','${i.cat}')">${i.odd === 2 ? 'Да, «' + esc(catMap.get(i.cat)?.name) + '»' : 'Да, это доля'}</button>` : ''}<select class="qb ${i.odd ? '' : 'w'}" style="max-width:100%" onchange="impAns('${i.key}','cat',this.value)"><option value="">${i.dir === 'in' ? 'Доход → категория' : 'Расход → категория'}</option>${i.dir === 'out' ? oe : oi}</select>
    <button class="qb" onclick="impAns('${i.key}','debt')">${i.dir === 'in' ? 'Вернули долг' : 'Дал в долг'}</button><button class="qb" onclick="impAns('${i.key}','own')">Это я себе</button>${i.dir === 'out' && live(S.cats).some(c => isUnk(c.id)) ? `<button class="qb" onclick="impAns('${i.key}','cat','${live(S.cats).find(c => isUnk(c.id)).id}')">Не помню</button>` : ''}<button class="qb" onclick="impAns('${i.key}','skip')">Не учитывать</button>`}</div></div>`).join('')}` : ''}
  ${left ? '<small class="mut" style="display:block;margin:4px 0 14px">Ответы запоминаются. Можно ответить на часть, закрыть приложение и вернуться позже: вопросы останутся.</small>' : ''}
  <div class="chips" style="margin-bottom:10px"><span class="pill on">К добавлению: ${n}</span><span class="pill">себе: ${cnt(i => i.own)}</span><span class="pill">уже есть: ${cnt(i => i.have || i.auto)}</span></div>
  <div class="card" style="padding:4px 18px">${list.map(i => `<div class="tx" style="align-items:flex-start"><input type="checkbox" style="width:22px;height:22px;margin-top:6px;flex:none" ${i.on ? 'checked' : ''} ${i.have ? 'disabled' : ''} onchange="impToggle('${i.key}',this.checked)">
    <div class="n" style="white-space:normal">${esc(i.merchant)}<small>${dm(i.d)} · ${badge(i) || esc(i.desc.slice(0, 50))}</small>
    ${i.have || i.debt || i.move ? '' : `<select data-k="${i.key}" class="qb" style="margin-top:4px;padding:6px 8px;max-width:100%" onchange="impCat('${i.key}',this.value)"><option value="">— категория —</option>${i.dir === 'out' ? oe : oi}</select>`}</div>
    <div class="a">${amt(i)}</div></div>`).join('') || (left ? '<p class="mut">Ответьте на вопросы выше.</p>' : '<p class="mut">Новых операций нет. Чтобы увидеть более ранние, измените дату выше.</p>')}</div>
  <button class="btn" onclick="impSave()">${n ? `Добавить: ${n} (−${money(sum, IMP.cur)})` : left ? 'Ответьте на вопросы выше' : 'Готово'}</button>
  ${n && left ? `<small class="mut" style="display:block;margin-top:8px">Без ответа: ${left}. Они останутся здесь.</small>` : ''}`;
}
function impDrop() { const n = impCount(IMP); if (!confirm(n ? `Убрать выписку? Вопросов без ответа: ${n}. Её можно будет загрузить снова.` : 'Убрать выписку? Её можно будет загрузить снова.')) return; IMPS = IMPS.filter(p => p !== IMP); IMP = IMPS[0] || null; saveImp(); if (IMP) render(); else back('home'); }
function impToggle(k, v) { const it = IMP.items.find(i => i.key === k); if (it) impKeep(() => { it.on = v; it.ans = it.ans || 'man'; }); }
function impCat(k, v) { const it = IMP.items.find(i => i.key === k); if (it) { it.cat = v; it.ans = it.ans || 'man'; saveImp(); } }
const impKw = it => it.merchant.toLowerCase().replace(/^перевод:\s*/, '').trim();
function impRule(kw, cat) { if (kw.length < 3 || isUnk(cat)) return; S.rules = S.rules || []; let r = S.rules.find(r => r.kw === kw && r.lo == null); if (r) { Object.assign(r, { cat, u: Date.now() }); delete r.x; } else S.rules.push(r = { id: uid(), kw, cat, u: Date.now() }); return r; }
// The user's answer to one unclear operation; the same answer goes to the other open questions about the same payee.
function impAns(k, how, v) {
  const it = IMP.items.find(i => i.key === k); if (!it || (how === 'cat' && !v)) return;
  if (how === 'debt') { // a loan given or returned: not an expense, not income
    const who = (prompt(it.dir === 'in' ? 'Кто вернул долг?' : 'Кому дали в долг?', it.merchant.replace(/^(Перевод|От):\s*/, '')) || '').trim(); if (!who) return;
    return impKeep(() => { it.debt = who; it.ans = 'debt'; it.q = false; it.on = true; it.cat = ''; });
  }
  if (how === 'new') return impKeep(() => { it.nodup = true; classify(IMP); });
  const kw = impKw(it), same = how === 'skip' || it.odd ? [it] : IMP.items.filter(i => i.q && !i.have && !i.dup && i.dir === it.dir && impIn(IMP, i) && impKw(i) === kw);
  for (const i of same) { i.q = false; i.ans = how; if (how === 'cat') { i.cat = v; i.guess = v; i.on = true; } else { i.on = false; if (how === 'own') i.own = true; } }
  if (how !== 'skip' && !it.odd) { impRule(kw, how === 'own' ? 'own' : v); save(); }
  impKeep(() => { if (how !== 'skip') IMPS.forEach(classify); });
  if (same.length > 1) toast('Так же отвечено ещё на ' + (same.length - 1));
}
function impSub(k, how) {
  const it = IMP.items.find(i => i.key === k); if (!it || !it.sub) return;
  impKeep(() => { it.ans = 'sub'; if (how === 'no') { delete it.sub; it.sid = it.repl = ''; it.cat = it.guess = ''; it.q = true; it.on = false; } else { it.sub.ans = how; it.on = true; } });
}
function impSave() {
  const all = impList().filter(i => !i.have), left = all.filter(impOpen), list = all.filter(i => i.on && !impOpen(i)), a = accMap.get(IMP.acc), now = Date.now();
  if (!list.length && left.length) return toast('Сначала ответьте на вопросы');
  if (list.length && a.cur !== IMP.cur) return toast(`Выберите счёт в ${IMP.cur}`);
  if (list.some(i => !i.cat && !i.debt && !i.move)) return toast('У каждой отмеченной операции должна быть категория');
  let upd = 0;
  for (const i of list) {
    const old = i.repl && S.tx.find(t => t.id === i.repl); if (old) { old.x = 1; old.u = now; }
    const r = i.sid && S.rec.find(r => r.id === i.sid && !r.x);
    if (r && i.sub?.ans === 'upd') { r.amt = i.sub.neu; r.u = now; upd++; }
    if (r && !old) { const d = dayN(r.next) - dayN(i.d); if (d >= 0 && d <= (r.every === 'week' ? 2 : 6)) { const rid = r.id + ':' + r.next; if (!S.tx.some(t => t.id === rid)) S.tx.push({ id: rid, t: 'e', d: r.next, acc: r.acc, amt: 0, x: 1, u: Math.max(now, Date.parse(r.next) + 1) }); r.next = nextDate(r.next, r.every, r.day); r.u = now; } } // charged a little early: do not write it again on its day
    const base = { id: i.key, d: i.d, ts: Date.parse(i.d + 'T' + (/^\d\d:\d\d$/.test(i.time) ? i.time : '12:00')), acc: IMP.acc, amt: r2(i.amt), k: r2(conv(i.amt, a.cur, BASE)), note: i.merchant, src: IMP.bank, u: now };
    if (i.move) { const out = i.dir === 'out'; S.tx.push({ id: base.id, t: 'x', d: base.d, ts: base.ts, acc: out ? IMP.acc : i.move.o, to: out ? i.move.o : IMP.acc, amt: out ? base.amt : i.move.amt, toAmt: out ? i.move.amt : base.amt, note: i.fx ? 'Обмен по курсу ' + num(i.fx) : 'Пополнение вклада', src: IMP.bank, u: now }); continue; }
    if (i.debt) { S.tx.push({ ...base, t: i.dir === 'out' ? 'l' : 'r', who: i.debt }); continue; }
    S.tx.push({ ...base, t: i.dir === 'out' ? 'e' : 'i', cat: i.cat, ...(i.orig ? { orig: i.orig } : {}), ...(r ? { sid: r.id } : {}) });
    if (i.cat !== i.guess && !r && !i.odd) impRule(impKw(i), i.cat);
  }
  // refused or already recorded: leave a mark so that the next statement does not ask again
  for (const i of all) if (!i.on && !impOpen(i) && !i.own) S.tx.push({ id: i.key, t: 'e', d: i.d, acc: IMP.acc, amt: 0, x: 1, u: now });
  save(); flush(); const n = list.length, dates = list.map(i => i.d).sort(), msg = 'Добавлено операций: ' + n + (upd ? ' · подписок обновлено: ' + upd : '');
  if (left.length) { IMP.items = left; saveImp(); render(); $('#main').scrollTop = 0; return toast(msg + ' · вопросов осталось: ' + left.length); }
  IMPS = IMPS.filter(p => p !== IMP); IMP = IMPS[0] || null; saveImp();
  if (IMP) { render(); $('#main').scrollTop = 0; } else { if (n) month = dates[n - 1].slice(0, 7); clearFilters(); go(n ? 'ops' : 'home'); }
  toast(n ? msg : 'Выписка разобрана');
}
