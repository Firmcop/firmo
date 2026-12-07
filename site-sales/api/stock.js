// Container stock for /containers, read from the Google Sheet staff update each day.
// The Sheet's link is saved in admin (Container stock), as site setting `container_stock_sheet`; the Sheet must be
// shared as "Anyone with the link: Viewer". Columns are found by their header words, so their order can change:
//   Show on website (Yes/No) · Size · Type · Condition · Quantity · Price (KES) · Photo link · Notes · Checked on
// Rows with Show = No, or Quantity 0, are left out. Price blank = "Ask for price". Cached by the CDN for about a minute.
const L = require('./_lib.js');

function csv(text) { // RFC 4180: quoted fields, doubled quotes, newlines inside quotes
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}
const sheetRef = (link) => { // https://docs.google.com/spreadsheets/d/<id>/edit#gid=<gid>
  const m = String(link || '').match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/); if (!m) return null;
  const g = String(link).match(/[#&?]gid=(\d+)/); return { id: m[1], gid: g ? g[1] : null };
};
const driveId = (u) => { const m = String(u || '').match(/(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/); return m ? m[1] : null; };
const num = (v) => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return isFinite(n) && String(v || '').trim() !== '' ? n : null; };
const COLS = { show: /show|website|publish/, size: /size/, type: /type/, condition: /condition|grade/, qty: /quantity|qty|in stock|units/, price: /price|kes/, photo: /photo|picture|image/, notes: /note/, checked: /checked|updated|date/ };

module.exports = async (req, res) => {
  const send = (code, body, cache) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', cache || 'public, max-age=0, s-maxage=60, stale-while-revalidate=30'); res.end(JSON.stringify(body)); };
  try {
    const set = await L.settings();
    const ref = sheetRef(set.container_stock_sheet);
    if (!ref) return send(200, { configured: false, items: [] });
    // two public CSV addresses Google offers for a shared Sheet; the first tab is used unless the link names one (#gid=)
    const base = `https://docs.google.com/spreadsheets/d/${ref.id}`, tab = ref.gid != null ? ref.gid : null;
    const urls = [`${base}/export?format=csv${tab != null ? '&gid=' + tab : ''}`, `${base}/gviz/tq?tqx=out:csv${tab != null ? '&gid=' + tab : ''}`];
    let text = '', why = '';
    for (const u of urls) {
      const r = await fetch(u, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FirmcopSite/1.0)', Accept: 'text/csv,text/plain,*/*' } }).catch((e) => ({ ok: false, status: 0, text: async () => String(e.message || e) }));
      const body = await r.text();
      if (r.ok && !/^\s*(<!doctype html|<html)/i.test(body)) { text = body; break; }
      why = why || ('Google answered ' + (r.status || 'no response') + (/accounts\.google\.com|ServiceLogin|Sign in/i.test(body) ? ' with a sign-in page' : ''));
    }
    if (!text) return send(200, { configured: true, error: 'The Sheet could not be read (' + why + '). In the Sheet: Share → General access → "Anyone with the link" → Viewer. If your Google account is a company (Workspace) account, the admin may need to allow sharing outside the company.', items: [] }, 'public, max-age=30, s-maxage=60');
    const rows = csv(text); if (!rows.length) return send(200, { configured: true, items: [] });
    const head = rows[0].map((h) => String(h).trim().toLowerCase()), col = {};
    Object.entries(COLS).forEach(([k, re]) => { const i = head.findIndex((h, j) => re.test(h) && !Object.values(col).includes(j)); if (i >= 0) col[k] = i; });
    const cell = (row, k) => (col[k] == null ? '' : String(row[col[k]] || '').trim());
    let updated = '';
    const items = rows.slice(1).map((row) => {
      const show = cell(row, 'show').toLowerCase(); if (/^(no|n|false|0|hide)$/.test(show)) return null;
      const size = cell(row, 'size'); if (!size) return null;
      const qty = num(cell(row, 'qty')); if (qty === 0) return null;
      const checked = cell(row, 'checked'); if (/^\d{4}-\d{2}-\d{2}/.test(checked) && checked > updated) updated = checked.slice(0, 10);
      const price = num(cell(row, 'price'));
      return { size: size.slice(0, 60), type: cell(row, 'type').slice(0, 60), condition: cell(row, 'condition').slice(0, 80), qty, price: price && price > 1000 ? Math.round(price) : null,
        photo: driveId(cell(row, 'photo')), notes: cell(row, 'notes').slice(0, 160) };
    }).filter(Boolean).slice(0, 40);
    return send(200, { configured: true, updated: updated || null, items });
  } catch (e) {
    return send(200, { configured: true, error: 'Stock could not be loaded just now.', items: [] }, 'public, max-age=30, s-maxage=60');
  }
};
