// /api/catalogue?slug=<catalogue>  (staff only: Authorization: Bearer <staff token>)
// Builds a category catalogue PDF in the layout of the Firmcop café catalogue: cover, contents, a dark divider and a
// content page for each section, full-page photos between sections, the designs of the catalogue's categories, and a
// back cover. Wording, tables and photos come from public.catalogues (Admin › Catalogues); designs, photos and prices
// from the collection. The PDF is saved to media/catalogues/<slug>.pdf and served to visitors as /catalogues/<slug>.pdf.
// A draft (not yet checked and published) is saved under an unguessable preview name instead, so it is never public by
// accident. ?download=1 returns the PDF instead of saving it.
const { PDFDocument, rgb, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, setCharacterSpacing } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const sharp = require('sharp');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const CFG = require('./_cfg.js');

const W = 529.8, H = 409.8, M = 30;                                         // landscape, the size of the café catalogue
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const INK = hex('#181A1D'), ORANGE = hex('#F26419'), WHITE = hex('#FFFFFF'), MIST = hex('#F1F2F3'), GREY = hex('#6A6E75'), LINE = hex('#E3E4E6'), SOFT = hex('#B9BCC1'), DEEP = hex('#0E0F11');
const isAI = (u) => /library\/ai-photos\//.test(u || '');   // same rule as the website (fc-sales.js S.isAI)
const isStock = (u) => /unsplash\.com|pexels\.com/.test(u || '');
const KINDS = {}; // what each picture is, when staff set it (catalog_products.image_kinds)
const imgKind = (u) => (KINDS[u] && KINDS[u].view) || (/-plan\.(jpe?g|png|webp)/i.test(u) ? 'plan' : /-inside\.(jpe?g|png|webp)/i.test(u) ? 'interior' : 'exterior');
const mediaPath = (u) => { const m = String(u || '').match(/\/storage\/v1\/object\/public\/media\/([^?#]+)/); return m ? decodeURIComponent(m[1]) : /^https?:/.test(u) ? null : String(u || '').replace(/^\/+/, ''); };
const fontFile = (n) => [path.join(process.cwd(), 'brand', n), path.join(__dirname, '..', 'brand', n)].find((p) => fs.existsSync(p));
const kes = (n) => 'KES ' + Math.round(n).toLocaleString('en-KE');
const two = (n) => String(n).padStart(2, '0');

async function sb(token, p, init = {}) {
  const r = await fetch(CFG.url + p, { ...init, headers: { apikey: CFG.key, Authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(init.headers || {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(p.split('?')[0] + ' ' + r.status + ' ' + t.slice(0, 160)); return t ? JSON.parse(t) : null;
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x'), slug = url.searchParams.get('slug') || '';
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const fail = (code, msg) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify({ error: msg })); };
  // ?selftest=<category>: builds a small sample from public designs and reports only the numbers (no PDF, no saving).
  // Used to check fonts, photos and time limits on the server without a staff sign-in.
  if (url.searchParams.get('selftest')) {
    const cat = String(url.searchParams.get('selftest')).replace(/[^a-z0-9-]/g, '').slice(0, 40), t0 = Date.now();
    try { const base = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
      const r = await build({ slug: 'selftest', title: 'Self test', tagline: 'Test', categories: [cat], photos: [], limit: 4,
        sections: { difference: { on: true, title: 'The Firmcop difference', items: [['One', 'Text'], ['Two', 'Text']] }, designs: { on: true, title: 'Designs + layouts', sub: 'Sample', text: 'Sample' } } }, CFG.key, base, true);
      res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
      return res.end(JSON.stringify({ ok: true, pages: r.pages, bytes: r.bytes.length, designs: r.designs, images: r.images, ms: Date.now() - t0 }));
    } catch (e) { return fail(500, 'selftest: ' + String(e.message || e).slice(0, 200)); } }
  if (!token) return fail(401, 'Sign in to the admin first');
  try {
    if ((await sb(token, '/rest/v1/rpc/ds_is_staff', { method: 'POST', body: '{}' })) !== true) return fail(403, 'Only Firmcop staff can build catalogues');
    const [c] = await sb(token, '/rest/v1/catalogues?select=*&slug=eq.' + encodeURIComponent(slug));
    if (!c) return fail(404, 'No such catalogue');
    const base = `${req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(req.headers.host || '') ? 'http' : 'https')}://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const { bytes, pages, designs, cover } = await build(c, token, base);
    if (url.searchParams.get('download')) {
      res.statusCode = 200; res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Disposition', `inline; filename="Firmcop-${c.slug}-catalogue.pdf"`); return res.end(Buffer.from(bytes));
    }
    const live = c.published && c.checked_at, file = live ? 'catalogues/' + c.slug + '.pdf' : 'catalogues/preview/' + c.slug + '-' + crypto.randomBytes(9).toString('hex') + '.pdf';
    const up = await fetch(`${CFG.url}/storage/v1/object/media/${file}`, { method: 'POST', body: Buffer.from(bytes),
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + token, 'content-type': 'application/pdf', 'x-upsert': 'true', 'cache-control': 'max-age=300' } });
    if (!up.ok) return fail(502, 'The PDF was made but could not be saved (' + up.status + '): ' + (await up.text()).slice(0, 160));
    const now = new Date().toISOString();
    if (live) await sb(token, '/rest/v1/catalogues?id=eq.' + c.id, { method: 'PATCH', body: JSON.stringify({ pdf_path: file, pdf_bytes: bytes.length, pdf_pages: pages, built_at: now, cover_path: cover }) });
    res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ ok: true, live: !!live, file, url: `${CFG.url}/storage/v1/object/public/media/${file}?v=${Date.parse(now)}`, bytes: bytes.length, pages, designs }));
  } catch (e) { console.error('catalogue', e); fail(500, 'The catalogue could not be made: ' + String(e.message || e).slice(0, 200)); }
};

async function build(c, token, base, test) {
  const S = c.sections || {}, on = (k) => S[k] && S[k].on !== false;
  // ---------- data: settings, designs in the catalogue's categories, their photos ----------
  const [sets, cats, prods] = await Promise.all([
    test ? [] : sb(token, '/rest/v1/site_settings?select=key,value&key=in.(contact_phone,contact_email,contact_address,whatsapp_number)').catch(() => []),
    sb(token, '/rest/v1/catalog_categories?select=id,slug,name'),
    sb(token, '/rest/v1/catalog_products?select=id,slug,name,category_id,summary,features,cover_url,images,image_kinds,price_from_kes,price_approved_at,featured,sort,kind&published=eq.true&kind=in.(building,design)&order=featured.desc,sort.asc,name.asc')]);
  const st = Object.fromEntries((sets || []).map((r) => [r.key, r.value || '']));
  const phone = st.contact_phone || '+254 714 521 170', email = st.contact_email || 'info@firmcop.com', addr = st.contact_address || 'Utawala, Eastern Bypass, Nairobi, Kenya';
  prods.forEach((p) => Object.assign(KINDS, p.image_kinds || {}));
  const catIds = new Set(cats.filter((x) => (c.categories || []).includes(x.slug)).map((x) => x.id));
  const designs = prods.filter((p) => catIds.has(p.category_id)).map((p) => {
    const imgs = [p.cover_url].concat(p.images || []).filter((u, i, a) => u && a.indexOf(u) === i && !isStock(u));
    const ext = imgs.filter((u) => imgKind(u) === 'exterior').sort((a, b) => isAI(a) - isAI(b));
    return { ...p, pic: ext[0] || imgs.find((u) => imgKind(u) !== 'plan') || null, plan: imgs.find((u) => imgKind(u) === 'plan') || null, all: imgs.filter((u) => imgKind(u) !== 'plan'),
      price: p.price_approved_at && Number(p.price_from_kes) > 0 ? Number(p.price_from_kes) : null };
  }).filter((p) => p.pic).slice(0, c.limit || 30);
  // photos for the cover and the full-page photos: staff's choice first, then the designs' own photos (real before AI)
  const auto = designs.flatMap((d) => d.all).filter((u, i, a) => a.indexOf(u) === i).sort((a, b) => isAI(a) - isAI(b));
  const pool = (c.photos || []).filter(Boolean).concat(auto).filter((u, i, a) => a.indexOf(u) === i);
  // labels as on the website: AI pictures say so, design pictures are 3D renders, photos staff chose from real projects carry no label
  const renders = new Set(designs.flatMap((d) => d.all.concat(d.plan || [])));
  const label = (u) => KINDS[u] && KINDS[u].label ? (KINDS[u].label === 'Photo' ? '' : KINDS[u].label) : isAI(u) ? 'AI illustration' : renders.has(u) && !(c.photos || []).includes(u) ? '3D render' : '';

  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  pdf.setTitle(`Firmcop ${c.title} catalogue`); pdf.setAuthor('Firmcop Limited'); pdf.setCreator('www.firmcop.com'); pdf.setSubject(c.tagline || '');
  const F = {};
  for (const [k, n] of [['light', 'montserrat-300.ttf'], ['reg', 'montserrat-400.ttf'], ['semi', 'montserrat-600.ttf'], ['bold', 'montserrat-800.ttf']]) F[k] = await pdf.embedFont(fs.readFileSync(fontFile(n)), { subset: true });
  let icon = null; try { icon = await pdf.embedPng(fs.readFileSync(fontFile('firmcop-icon.png'))); } catch (e) { /* no icon */ }

  // ---------- images: fetched once, in parallel; storage photos come watermarked through /api/wm ----------
  const cache = new Map();
  const load = (u, w) => { const k = u + '@' + w; if (!cache.has(k)) cache.set(k, (async () => {
    const p = mediaPath(u); if (!p) return null;
    try {
      const src = /^(img|brand)\//.test(p) ? `${base}/${p}` : `${base}/api/wm?p=${encodeURIComponent(p).replace(/%2F/g, '/')}&w=${w}&f=jpg&v=5`;
      const r = await fetch(src); if (!r.ok) return null;
      let buf = Buffer.from(await r.arrayBuffer());
      if (!/jpe?g/.test(r.headers.get('content-type') || '')) buf = await sharp(buf).resize({ width: w, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
      return await pdf.embedJpg(buf);
    } catch (e) { return null; } })()); return cache.get(k); };
  const cover0 = pool[0] || null, photoPages = pool.slice(1, 7);
  const want = [[cover0, 1400]].concat(photoPages.map((u) => [u, 1400]), designs.flatMap((d) => [[d.pic, 900], d.plan ? [d.plan, 700] : null].filter(Boolean)), [[pool[pool.length > 1 ? pool.length - 1 : 0], 1400]],
    ((S.walls || {}).items || []).map((it) => it[2] ? [it[2], 500] : null).filter(Boolean)).filter((x) => x && x[0]);
  for (let i = 0; i < want.length; i += 6) await Promise.all(want.slice(i, i + 6).map(([u, w]) => load(u, w)));

  // ---------- drawing helpers ----------
  const wrap = (font, t, size, width, sp = 0) => { const out = []; String(t == null ? '' : t).split('\n').forEach((para) => { let line = '';
    para.split(/\s+/).filter(Boolean).forEach((w) => { const tt = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(tt, size) + sp * tt.length <= width) line = tt; else { if (line) out.push(line); line = w; } }); out.push(line); }); return out; };
  const txt = (pg, t, x, y, o) => { const { font = F.reg, size = 9, color = INK, width = W - 2 * M, lh = 1.45, max, sp = 0, align = 'left' } = o || {};
    let ls = wrap(font, t, size, width, sp); if (max && ls.length > max) { ls = ls.slice(0, max); ls[max - 1] = ls[max - 1].replace(/\s*\S+$/, '') + '…'; }
    if (sp) pg.pushOperators(setCharacterSpacing(sp));
    ls.forEach((l, i) => { const w = font.widthOfTextAtSize(l, size) + sp * l.length; pg.drawText(l, { x: align === 'center' ? x + (width - w) / 2 : align === 'right' ? x + width - w : x, y: y - i * size * lh, size, font, color }); });
    if (sp) pg.pushOperators(setCharacterSpacing(0));
    return y - ls.length * size * lh; };
  const caps = (pg, t, x, y, o) => txt(pg, String(t || '').toUpperCase(), x, y, { sp: 1.2, ...o });
  const fill = (pg, img, x, y, w, h) => { const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
    pg.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath()); pg.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih }); pg.pushOperators(popGraphicsState()); };
  const fit = (pg, img, x, y, w, h) => { const s = Math.min(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s; pg.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih }); };
  const aiTag = (pg, u, x, y) => { const t = label(u); if (!t) return; const w = F.reg.widthOfTextAtSize(t, 6) + 10; pg.drawRectangle({ x, y, width: w, height: 12, color: INK, opacity: 0.8 }); pg.drawText(t, { x: x + 5, y: y + 3.5, size: 6, font: F.reg, color: WHITE }); };
  const check = (pg, x, y, s = 7, color = INK) => { pg.drawLine({ start: { x, y: y + s * 0.45 }, end: { x: x + s * 0.35, y: y + s * 0.1 }, thickness: 1.2, color }); pg.drawLine({ start: { x: x + s * 0.35, y: y + s * 0.1 }, end: { x: x + s, y: y + s * 0.9 }, thickness: 1.2, color }); };
  const items = (k) => ((S[k] || {}).items || []).filter((it) => it && (it[0] || it[1]));
  const collection = (S.collection && S.collection.title) || (c.title + ' collection');
  let pn = 0;
  const page = (dark) => { const pg = pdf.addPage([W, H]); pn++; if (dark) pg.drawRectangle({ x: 0, y: 0, width: W, height: H, color: INK }); return pg; };
  const brandmark = (pg, x, y, size, onDark) => { let xx = x; if (icon) { const ih = size * 1.25; pg.drawImage(icon, { x, y: y - ih * 0.18, width: ih * icon.width / icon.height, height: ih }); xx += ih * icon.width / icon.height + 4; }
    pg.drawText('FIRMCOP', { x: xx, y, size, font: F.bold, color: onDark ? WHITE : INK }); pg.drawText('SPACES', { x: xx + F.bold.widthOfTextAtSize('FIRMCOP', size) + 3, y: y + size * 0.08, size: size * 0.62, font: F.bold, color: ORANGE }); };
  // white content page: brand and collection in the header, a short heavy rule, page number at the foot
  const content = (num) => { const pg = page(false);
    brandmark(pg, M, H - 26, 7, false);
    const cx = M + 76; pg.drawText('|', { x: cx, y: H - 26, size: 7, font: F.light, color: SOFT }); caps(pg, collection, cx + 8, H - 26, { font: F.reg, size: 6, color: GREY, sp: 0.8, width: 300 });
    if (num) pg.drawText(two(num), { x: W - M - F.semi.widthOfTextAtSize(two(num), 7), y: H - 26, size: 7, font: F.semi, color: INK });
    pg.drawLine({ start: { x: M, y: H - 33 }, end: { x: W - M, y: H - 33 }, thickness: 0.5, color: LINE }); pg.drawRectangle({ x: M, y: H - 34.5, width: 26, height: 3, color: ORANGE });
    pg.drawText(String(pn), { x: W - M - F.reg.widthOfTextAtSize(String(pn), 7), y: 14, size: 7, font: F.reg, color: GREY }); return pg; };
  // section heading in the catalogue's style: big light number, a rule, heavy words then light words
  const heading = (pg, num, title, sub, y) => {
    pg.drawText(two(num), { x: M, y: y - 34, size: 34, font: F.light, color: INK });
    const x = M + F.light.widthOfTextAtSize(two(num), 34) + 12; pg.drawLine({ start: { x, y: y - 44 }, end: { x, y: y + 2 }, thickness: 0.8, color: INK });
    const words = String(title).toUpperCase().split(' '), heavy = words.length > 1 ? words.slice(0, -1).join(' ') : words[0], light = words.length > 1 ? words[words.length - 1] : '';
    const size = 23, tx = x + 12, one = F.bold.widthOfTextAtSize(heavy + ' ', size) + F.light.widthOfTextAtSize(light, size) < W - M - tx;
    if (one) { pg.drawText(heavy, { x: tx, y: y - 22, size, font: F.bold, color: INK }); pg.drawText(light, { x: tx + F.bold.widthOfTextAtSize(heavy + ' ', size), y: y - 22, size, font: F.light, color: INK }); }
    else { txt(pg, heavy, tx, y - 18, { font: F.bold, size: 19, width: W - M - tx, max: 1 }); pg.drawText(light, { x: tx, y: y - 40, size: 19, font: F.light, color: INK }); }
    let yy = one ? y - 40 : y - 56;
    if (sub) yy = caps(pg, sub, tx, yy, { font: F.reg, size: 7, color: GREY, sp: 1.6, width: W - M - tx }) - 4;
    return Math.min(yy, y - 56); };
  const small = (pg, num, title, sub, y) => { pg.drawText(two(num) + '.', { x: M, y, size: 15, font: F.semi, color: INK }); caps(pg, title, M + 30, y, { font: F.reg, size: 15, sp: 0.6, width: W - 2 * M - 30, max: 1 });
    pg.drawRectangle({ x: M, y: y - 9, width: 24, height: 1.4, color: ORANGE }); return sub ? caps(pg, sub, M + 30, y - 16, { font: F.reg, size: 6.5, color: GREY, sp: 1.6 }) - 6 : y - 22; };
  const cols = (pg, list, y, n, o = {}) => { const gap = 14, cw = (W - 2 * M - gap * (n - 1)) / n; let low = y;
    list.forEach((it, i) => { const col = i % n, row = Math.floor(i / n), x = M + col * (cw + gap), top = y - row * (o.rowH || 70);
      if (o.num) { pg.drawText(two(i + 1), { x, y: top - 12, size: 11, font: F.semi, color: ORANGE }); }
      else pg.drawRectangle({ x, y: top, width: 18, height: 2.2, color: INK });
      const tx = o.num ? x + 20 : x, tw = o.num ? cw - 20 : cw;
      let yy = caps(pg, it[0], tx, top - 12, { font: F.semi, size: 7.2, sp: 0.6, width: tw, max: 2 });
      yy = txt(pg, it[1], tx, yy - 3, { font: F.reg, size: 7, color: GREY, width: tw, max: o.max || 4, lh: 1.4 });
      if (o.sep && col < n - 1) pg.drawLine({ start: { x: x + cw + gap / 2, y: top + 2 }, end: { x: x + cw + gap / 2, y: top - (o.rowH || 70) + 12 }, thickness: 0.5, color: LINE });
      low = Math.min(low, yy); });
    return low; };
  const table = (pg, rows, y, o = {}) => { if (!rows || !rows.length) return y; const head = rows[0], body = rows.slice(1), n = head.length, first = o.first || 120, cw = (W - 2 * M - first) / Math.max(1, n - 1), rh = o.rh || 15;
    const dark = o.dark; pg.drawRectangle({ x: M, y: y - rh, width: W - 2 * M, height: rh, color: dark ? INK : MIST });
    head.forEach((h, i) => caps(pg, h, i ? M + first + (i - 1) * cw : M + 6, y - rh + 5, { font: F.semi, size: 6.2, sp: 0.6, color: dark ? WHITE : INK, width: i ? cw : first - 6, align: i ? 'center' : 'left', max: 1 }));
    body.forEach((r, j) => { const top = y - rh * (j + 1);
      if (j % 2 && !dark) pg.drawRectangle({ x: M, y: top - rh, width: W - 2 * M, height: rh, color: hex('#FAFAFA') });
      pg.drawLine({ start: { x: M, y: top - rh }, end: { x: W - M, y: top - rh }, thickness: 0.4, color: LINE });
      r.forEach((v, i) => { const s = String(v || '').trim(), x = i ? M + first + (i - 1) * cw : M + 6, ty = top - rh + 5;
        if (!i) return txt(pg, s, x, ty, { font: F.semi, size: 6.6, width: first - 8, max: 1 });
        if (/^(included|yes|✓)$/i.test(s)) { check(pg, x + cw / 2 - 4, ty - 0.5, 7); return; }
        if (/^included\b/i.test(s) || /^✓/.test(s)) { const t = s.replace(/^(✓\s*)?included\s*[-:·]?\s*/i, '') || 'Included'; const w = F.reg.widthOfTextAtSize(t, 6.2) + 10; check(pg, x + (cw - w) / 2, ty - 0.5, 6.5); pg.drawText(t, { x: x + (cw - w) / 2 + 10, y: ty, size: 6.2, font: F.reg, color: INK }); return; }
        const val = /^(not included|no|-|–)$/i.test(s) ? '–' : s, fs2 = Math.max(4.6, Math.min(6.2, (cw - 6) / Math.max(1, F.reg.widthOfTextAtSize(val, 1))));
        txt(pg, val, x, ty, { font: F.reg, size: fs2, color: /^optional$/i.test(s) ? GREY : INK, width: cw, align: 'center', max: 1 }); });
      for (let i = 1; i < n; i++) pg.drawLine({ start: { x: M + first + (i - 1) * cw, y: top }, end: { x: M + first + (i - 1) * cw, y: top - rh }, thickness: 0.4, color: LINE }); });
    return y - rh * (body.length + 1); };
  const notes = (pg, list, y) => { (list || []).filter(Boolean).forEach((n) => { pg.drawRectangle({ x: M, y: y + 1.5, width: 2.5, height: 2.5, color: ORANGE }); y = txt(pg, n, M + 7, y, { font: F.reg, size: 6.4, color: GREY, width: W - 2 * M - 7 }) - 1; }); return y; };

  // ---------- page types ----------
  const fullPhoto = async (u, label) => { const img = await load(u, 1400); if (!img) return false; const pg = page(true); fill(pg, img, 0, 0, W, H);
    pg.drawRectangle({ x: 0, y: 0, width: W, height: 58, color: DEEP, opacity: 0.72 });
    caps(pg, label, M, 32, { font: F.light, size: 13, sp: 2.4, color: WHITE, width: W - 2 * M });
    caps(pg, 'Firmcop Spaces · Designed + built in Nairobi', M, 18, { font: F.reg, size: 6, sp: 1.6, color: SOFT });
    pg.drawRectangle({ x: M, y: 46, width: 26, height: 2, color: ORANGE }); aiTag(pg, u, W - M - 70, H - M - 12); return true; };
  const divider = (num, title) => { const pg = page(true);
    pg.drawText(two(num), { x: M + 28, y: H / 2 + 22, size: 30, font: F.light, color: WHITE });
    pg.drawRectangle({ x: M + 28, y: H / 2 + 10, width: 30, height: 2, color: ORANGE });
    caps(pg, title, M + 28, H / 2 - 12, { font: F.semi, size: 14, sp: 2.6, color: WHITE, width: 300, lh: 1.5 });
    caps(pg, c.tagline || 'Designed + built in Nairobi', M + 28, 40, { font: F.light, size: 6.5, sp: 2.2, color: SOFT });
    brandmark(pg, W - M - 92, 40, 8, true); };

  // order of sections, numbered as they appear
  const ORDER = [['difference', 'The Firmcop difference'], ['collection', collection], ['fit', 'Find your fit'], ['concepts', 'Concepts'], ['designs', 'Designs + layouts'], ['packages', 'Packages'],
    ['walls', "What's behind the walls"], ['built', 'Built for use'], ['specs', 'Technical specifications'], ['process', 'The Firmcop process'], ['plug', 'Plug + play']]
    .filter(([k]) => on(k) && (k !== 'designs' || designs.length)).map(([k, t], i) => ({ k, n: i + 1, title: (S[k] && S[k].title) || t }));

  // ---------- cover ----------
  { const pg = page(true); const img = cover0 && await load(cover0, 1400); if (img) fill(pg, img, 0, 0, W, H);
    pg.drawRectangle({ x: 0, y: 0, width: 34, height: H, color: INK });
    pg.drawRectangle({ x: 0, y: H - 64, width: 34, height: 3, color: ORANGE });
    pg.pushOperators(setCharacterSpacing(3)); pg.drawText('FIRMCOP', { x: 23, y: H - 150, size: 12, font: F.semi, color: WHITE, rotate: degrees(90) }); pg.pushOperators(setCharacterSpacing(0));
    pg.drawRectangle({ x: 34, y: 0, width: 300, height: 122, color: DEEP, opacity: 0.86 });
    pg.drawLine({ start: { x: 58, y: 40 }, end: { x: 58, y: 100 }, thickness: 0.8, color: ORANGE });
    let y = caps(pg, c.cover_title || c.title, 70, 88, { font: F.bold, size: 19, sp: 1.2, color: WHITE, width: 250, lh: 1.15, max: 2 });
    y = caps(pg, c.tagline || '', 70, y - 6, { font: F.reg, size: 6.5, sp: 2.4, color: SOFT, width: 250 });
    pg.drawLine({ start: { x: 70, y: y - 2 }, end: { x: 160, y: y - 2 }, thickness: 0.5, color: SOFT });
    caps(pg, 'Catalogue · ' + new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), 70, 22, { font: F.reg, size: 5.5, sp: 1.6, color: SOFT });
    if (cover0) aiTag(pg, cover0, W - M - 70, H - M - 12); }

  // ---------- contents ----------
  { const pg = page(true);
    pg.drawSvgPath(`M ${W * 0.62} 0 L ${W * 0.70} 0 L ${W} ${H * 0.58} L ${W} ${H * 0.72} Z`, { x: 0, y: H, color: ORANGE, opacity: 0.9 });
    pg.drawSvgPath(`M ${W * 0.74} 0 L ${W * 0.76} 0 L ${W} ${H * 0.40} L ${W} ${H * 0.44} Z`, { x: 0, y: H, color: SOFT, opacity: 0.35 });
    caps(pg, 'Table of', M + 14, H - 58, { font: F.light, size: 17, sp: 3, color: WHITE });
    caps(pg, 'Contents', M + 14, H - 80, { font: F.semi, size: 19, sp: 4, color: WHITE });
    pg.drawLine({ start: { x: M + 14, y: H - 90 }, end: { x: M + 140, y: H - 90 }, thickness: 0.6, color: ORANGE });
    ORDER.forEach((s, i) => { const y = H - 118 - i * 20.5; pg.drawText(two(s.n), { x: M + 14, y, size: 7.5, font: F.semi, color: ORANGE });
      pg.drawText('|', { x: M + 30, y, size: 7.5, font: F.light, color: SOFT }); caps(pg, s.title, M + 40, y, { font: F.reg, size: 7.5, sp: 1.1, color: WHITE, width: 270, max: 1 }); });
    pg.drawLine({ start: { x: M + 14, y: 36 }, end: { x: W * 0.6, y: 36 }, thickness: 0.5, color: GREY });
    caps(pg, (S.collection && S.collection.sub) || c.tagline || '', M + 14, 24, { font: F.reg, size: 6, sp: 1.8, color: SOFT, width: W * 0.6 - M, max: 1 }); }

  // ---------- sections ----------
  let ph = 0; const photoBefore = new Set(['difference', 'fit', 'concepts', 'packages', 'built', 'process']);
  for (const s of ORDER) {
    const d = S[s.k] || {};
    if (photoBefore.has(s.k) && photoPages[ph]) { if (await fullPhoto(photoPages[ph], collection)) { /* placed */ } ph++; }
    divider(s.n, s.title);
    if (s.k === 'difference') { const pg = content(s.n); const y = heading(pg, s.n, d.title, d.sub, H - 70); cols(pg, items('difference').slice(0, 4), y - 40, 4, { sep: true, rowH: 120, max: 6 }); }
    else if (s.k === 'collection' || s.k === 'built') { const pg = content(s.n); let y = heading(pg, s.n, d.title, d.sub, H - 66);
      if (d.text) y = txt(pg, d.text, M + 56, y - 4, { font: F.reg, size: 8.2, color: GREY, width: W - 2 * M - 56, max: 4 }) - 10;
      const list = items(s.k); cols(pg, list.slice(0, 6), Math.min(y, H - 190), 3, { sep: true, rowH: list.length > 3 ? 72 : 110, num: s.k === 'built', max: list.length > 3 ? 3 : 5 }); }
    else if (s.k === 'concepts') { const pg = content(s.n); let y = heading(pg, s.n, d.title, d.sub, H - 66);
      if (d.text) y = txt(pg, d.text, M, y - 4, { font: F.reg, size: 8, color: GREY, max: 2 }) - 8;
      caps(pg, 'Explore the possibilities', M, y, { font: F.semi, size: 6.5, sp: 1.8 }); pg.drawLine({ start: { x: M + F.semi.widthOfTextAtSize('EXPLORE THE POSSIBILITIES', 6.5) + 1.8 * 25 + 8, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.5, color: LINE });
      cols(pg, items('concepts').slice(0, 9), y - 14, 3, { sep: true, rowH: Math.min(64, (y - 40) / 3), max: 2 }); }
    else if (s.k === 'fit') { const pg = content(0);
      pg.drawRectangle({ x: M, y: H - 78, width: W - 2 * M, height: 34, color: INK });
      pg.drawText(two(s.n), { x: M + 10, y: H - 67, size: 15, font: F.semi, color: WHITE }); pg.drawText('|', { x: M + 36, y: H - 67, size: 15, font: F.light, color: SOFT });
      caps(pg, d.title, M + 46, H - 67, { font: F.light, size: 14, sp: 1, color: WHITE, width: 220, max: 1 });
      caps(pg, d.sub || '', W - M - 200, H - 62, { font: F.semi, size: 5.8, sp: 1, color: WHITE, width: 192, align: 'right', max: 2 });
      const sizes = (d.sizes || []).filter((z) => z && z[0]).slice(0, 5), maxL = Math.max(...sizes.map((z) => Number(z[2]) || 1), 1);
      const rows = sizes.length > 3 ? [sizes.slice(0, 2), sizes.slice(2)] : [sizes];
      rows.forEach((row, ri) => { const cw = (W - 2 * M) / row.length, top = H - 96 - ri * 150;
        row.forEach((z, i) => { const x = M + i * cw + 8, L = Number(z[2]) || 0, Wd = Number(z[3]) || 0, n = Math.max(1, Number(z[4]) || 1), area = L * Wd;
          pg.drawText(z[0], { x, y: top - 10, size: 12, font: F.bold, color: INK }); caps(pg, z[1], x, top - 22, { font: F.reg, size: 5.6, sp: 0.8, color: GREY, width: cw - 16, max: 2 });
          const scale = Math.min((cw - 40) / maxL * (rows.length > 1 && ri === 0 ? 1 : 1), 74 / Math.max(Wd, 1)), bw = L * scale, bh = Wd * scale, bx = x + 16, by = top - 50 - bh;
          for (let m = 0; m < n; m++) { const mh = bh / n, my = by + m * mh; pg.drawRectangle({ x: bx, y: my, width: bw, height: mh - 0.8, color: hex('#2A2D31') });
            for (let r = 3; r < bw - 2; r += 3) pg.drawLine({ start: { x: bx + r, y: my + 1.5 }, end: { x: bx + r, y: my + mh - 2.3 }, thickness: 0.35, color: hex('#3B3F44') }); }
          pg.drawLine({ start: { x: bx, y: top - 42 }, end: { x: bx + bw, y: top - 42 }, thickness: 0.5, color: GREY });
          txt(pg, L.toFixed(1) + ' m', bx, top - 39, { font: F.reg, size: 5.8, color: GREY, width: bw, align: 'center' });
          pg.drawLine({ start: { x: bx - 6, y: by }, end: { x: bx - 6, y: by + bh }, thickness: 0.5, color: GREY });
          pg.drawText(Wd.toFixed(1) + ' m', { x: bx - 9, y: by + bh / 2 - 8, size: 5.8, font: F.reg, color: GREY, rotate: degrees(90) });
          const chip = `${n} container${n > 1 ? 's' : ''}   |   about ${Math.round(area)} m²`, cwid = F.semi.widthOfTextAtSize(chip.toUpperCase(), 5.8) + 0.6 * chip.length + 14;
          pg.drawRectangle({ x: bx, y: by - 20, width: cwid, height: 13, color: MIST }); caps(pg, chip, bx + 7, by - 15.5, { font: F.semi, size: 5.8, sp: 0.6, width: cwid }); });
        if (ri === 0 && rows.length > 1) pg.drawLine({ start: { x: M, y: top - 146 }, end: { x: W - M, y: top - 146 }, thickness: 0.5, color: LINE }); }); }
    else if (s.k === 'designs') {
      for (let i = 0; i < designs.length; i += 2) { const pg = content(s.n); let y = small(pg, s.n, d.title, i === 0 ? d.sub : '', H - 58);
        if (i === 0 && d.text) y = txt(pg, d.text, M + 30, y, { font: F.reg, size: 6.8, color: GREY, width: W - 2 * M - 30, max: 2 }) - 4;
        const top = y - 4;
        if (!designs[i + 1]) { const dd = designs[i], iw = (W - 2 * M) * 0.58, ih = Math.min(iw * 3 / 4, top - 40), x2 = M + iw + 18, w2 = W - M - x2;
          const im = await load(dd.pic, 900); if (im) fill(pg, im, M, top - ih, iw, ih); else pg.drawRectangle({ x: M, y: top - ih, width: iw, height: ih, color: MIST }); aiTag(pg, dd.pic, M + 6, top - 18);
          let ty = caps(pg, dd.name, x2, top - 10, { font: F.semi, size: 9.5, sp: 0.8, width: w2, max: 2 }); ty = txt(pg, dd.summary || '', x2, ty - 3, { font: F.reg, size: 7.2, color: GREY, width: w2, max: 5 });
          (Array.isArray(dd.features) ? dd.features : []).map((f) => typeof f === 'string' ? f : f && (f.label || f.text || f.name)).filter(Boolean).slice(0, 4).forEach((f) => { pg.drawRectangle({ x: x2, y: ty + 1.5, width: 2.5, height: 2.5, color: ORANGE }); ty = txt(pg, f, x2 + 7, ty, { font: F.reg, size: 6.8, width: w2 - 7, max: 1 }); });
          ty = txt(pg, dd.price ? 'From ' + kes(dd.price) + ' excl. VAT' : 'Price on request', x2, ty - 6, { font: F.semi, size: 9, color: dd.price ? ORANGE : GREY, width: w2 }) - 2;
          ty = txt(pg, 'firmcop.com/designs/' + dd.slug, x2, ty, { font: F.reg, size: 5.8, color: GREY, width: w2, max: 2 });
          if (dd.plan) { const pl = await load(dd.plan, 700); if (pl) { const ph2 = Math.max(60, ty - 6 - (top - ih)); pg.drawRectangle({ x: x2, y: top - ih, width: w2, height: ph2, color: WHITE, borderColor: LINE, borderWidth: 0.5 }); fit(pg, pl, x2 + 3, top - ih + 3, w2 - 6, ph2 - 12); caps(pg, 'Floor plan', x2 + 4, top - ih + ph2 - 8, { font: F.reg, size: 5, sp: 0.8, color: GREY }); } }
          caps(pg, 'Pictures marked AI illustration or 3D render show the design idea. Prices exclude VAT and delivery.', M, 14, { font: F.reg, size: 4.8, sp: 0.6, color: GREY, width: 360 }); continue; }
        const cw = (W - 2 * M - 22) / 2, ih = Math.min(cw * 2 / 3, y - 150);
        for (let k = 0; k < 2 && designs[i + k]; k++) { const dd = designs[i + k], x = M + k * (cw + 22);
          const im = await load(dd.pic, 900); if (im) fill(pg, im, x, top - ih, cw, ih); else pg.drawRectangle({ x, y: top - ih, width: cw, height: ih, color: MIST });
          aiTag(pg, dd.pic, x + 6, top - 18);
          let ty = caps(pg, dd.name, x, top - ih - 14, { font: F.semi, size: 8, sp: 0.8, width: cw - (dd.plan ? 78 : 0), max: 2 });
          ty = txt(pg, dd.summary || '', x, ty - 2, { font: F.reg, size: 6.8, color: GREY, width: cw - (dd.plan ? 78 : 0), max: 3, lh: 1.4 });
          const feats = (Array.isArray(dd.features) ? dd.features : []).map((f) => typeof f === 'string' ? f : f && (f.label || f.text || f.name)).filter(Boolean).slice(0, 3);
          feats.forEach((f) => { pg.drawRectangle({ x, y: ty + 1.5, width: 2.5, height: 2.5, color: ORANGE }); ty = txt(pg, f, x + 7, ty, { font: F.reg, size: 6.4, width: cw - 7 - (dd.plan ? 78 : 0), max: 1 }); });
          pg.drawText(dd.price ? 'From ' + kes(dd.price) + ' excl. VAT' : 'Price on request', { x, y: 40, size: 8, font: F.semi, color: dd.price ? ORANGE : GREY });
          pg.drawText('firmcop.com/designs/' + dd.slug, { x, y: 30, size: 5.8, font: F.reg, color: GREY });
          if (dd.plan) { const pl = await load(dd.plan, 700); if (pl) { pg.drawRectangle({ x: x + cw - 72, y: 30, width: 72, height: top - ih - 40, color: WHITE, borderColor: LINE, borderWidth: 0.5 }); fit(pg, pl, x + cw - 70, 32, 68, top - ih - 44); caps(pg, 'Floor plan', x + cw - 72, 22, { font: F.reg, size: 5, sp: 0.8, color: GREY, width: 72, align: 'right' }); } }
          if (k === 0 && designs[i + 1]) pg.drawLine({ start: { x: x + cw + 11, y: top }, end: { x: x + cw + 11, y: 28 }, thickness: 0.5, color: LINE }); }
        caps(pg, 'Pictures marked AI illustration or 3D render show the design idea. Prices exclude VAT and delivery.', M, 14, { font: F.reg, size: 4.8, sp: 0.6, color: GREY, width: 360 }); } }
    else if (s.k === 'packages') { const pg = content(s.n); let y = heading(pg, s.n, d.title, d.sub, H - 66);
      if (d.text) y = txt(pg, d.text, M, y - 2, { font: F.reg, size: 7.6, color: GREY, max: 2 }) - 8;
      const rows = (d.rows || []).filter((r) => r && r.length > 1), rh = Math.min(16, (y - 50) / Math.max(rows.length, 1));
      y = table(pg, rows, y, { rh, first: 170 }); notes(pg, d.notes, y - 10); }
    else if (s.k === 'walls') { const pg = content(0); caps(pg, two(s.n) + '.  ' + d.title, M, H - 58, { font: F.semi, size: 15, sp: 0.4, width: W - 2 * M, max: 1 });
      pg.drawRectangle({ x: M, y: H - 67, width: 24, height: 1.4, color: ORANGE }); caps(pg, d.sub || '', M + 30, H - 74, { font: F.reg, size: 6.5, sp: 1.6, color: GREY });
      const list = items('walls').slice(0, 6), cw = (W - 2 * M - 10) / 2, rh = (H - 120) / 3;
      for (let i = 0; i < list.length; i++) { const it = list[i], x = M + (i % 2) * (cw + 10), top = H - 88 - Math.floor(i / 2) * rh, hh = rh - 6;
        pg.drawRectangle({ x, y: top - hh, width: cw, height: hh, color: MIST });
        const im = it[2] ? await load(it[2], 500) : null, tw = im ? cw * 0.48 : cw - 20;
        if (im) { fill(pg, im, x + cw * 0.52, top - hh, cw * 0.48, hh); aiTag(pg, it[2], x + cw * 0.52 + 4, top - 16); }
        pg.drawText(two(i + 1), { x: x + 10, y: top - 26, size: 20, font: F.light, color: INK });
        let ty = caps(pg, it[0], x + 10, top - 42, { font: F.semi, size: 7.4, sp: 0.6, width: tw - 10, max: 1 });
        txt(pg, it[1], x + 10, ty - 2, { font: F.reg, size: 6.6, color: GREY, width: tw - 10, max: 4, lh: 1.4 }); } }
    else if (s.k === 'specs') { const pg = content(s.n); let y = heading(pg, s.n, d.title, d.sub, H - 62);
      const rows = (d.rows || []).filter((r) => r && r.length > 1), rh = Math.min(15, (y - 70) / Math.max(rows.length, 1));
      y = table(pg, rows, y - 4, { rh, first: 112, dark: true }); caps(pg, 'Notes', M, y - 12, { font: F.semi, size: 6.4, sp: 1 }); notes(pg, d.notes, y - 22); }
    else if (s.k === 'process') { const pg = content(0); const y0 = small(pg, s.n, d.title, d.sub, H - 58); const list = items('process').slice(0, 6), rh = (y0 - 26) / Math.max(list.length, 1);
      list.forEach((it, i) => { const top = y0 - i * rh;
        pg.drawText(two(i + 1), { x: M, y: top - rh + 14, size: Math.min(28, rh * 0.62), font: F.light, color: INK });
        pg.drawLine({ start: { x: M + 46, y: top - 4 }, end: { x: M + 46, y: top - rh + 10 }, thickness: 0.6, color: LINE });
        let ty = caps(pg, it[0], M + 56, top - 12, { font: F.semi, size: 7.6, sp: 1, width: 300, max: 1 });
        ty = txt(pg, it[1], M + 56, ty - 1, { font: F.reg, size: 6.6, color: GREY, width: it[2] ? 270 : W - 2 * M - 56, max: 3, lh: 1.35 });
        if (it[2]) { pg.drawRectangle({ x: M + 338, y: top - rh + 12, width: 2, height: rh - 18, color: ORANGE }); txt(pg, it[2], M + 346, top - 14, { font: F.reg, size: 6.4, color: INK, width: W - 2 * M - 346, max: 4, lh: 1.35 }); }
        if (i < list.length - 1) pg.drawLine({ start: { x: M, y: top - rh + 4 }, end: { x: W - M, y: top - rh + 4 }, thickness: 0.5, color: LINE }); }); }
    else if (s.k === 'plug') { const pg = content(0); let y = small(pg, s.n, d.title, d.sub, H - 58);
      caps(pg, 'What does plug + play mean?', M, y - 4, { font: F.semi, size: 6.8, sp: 0.8 }); txt(pg, d.text || '', M, y - 15, { font: F.reg, size: 6.8, color: GREY, width: 250, max: 5 });
      pg.drawLine({ start: { x: M + 262, y: y - 2 }, end: { x: M + 262, y: y - 60 }, thickness: 0.5, color: LINE });
      caps(pg, 'When it arrives, the building is already built.', M + 274, y - 4, { font: F.semi, size: 6.8, sp: 0.8, width: W - 2 * M - 274 }); txt(pg, 'What is left? Set it down, connect the site services, and get ready to open.', M + 274, y - 24, { font: F.reg, size: 6.8, color: GREY, width: W - 2 * M - 274, max: 3 });
      const row = (label, steps, top) => { pg.drawText(label[0], { x: M, y: top, size: 13, font: F.bold, color: INK }); pg.drawText(label[1], { x: M + F.bold.widthOfTextAtSize(/-$/.test(label[0]) ? label[0] : label[0] + ' ', 13), y: top, size: 13, font: F.light, color: INK });
        caps(pg, steps.map((x) => x[0]).join('  +  '), M, top - 11, { font: F.reg, size: 5.8, sp: 1.4, color: GREY, width: W - 2 * M, max: 1 }); pg.drawLine({ start: { x: M, y: top - 18 }, end: { x: W - M, y: top - 18 }, thickness: 0.5, color: LINE });
        const cw = (W - 2 * M) / steps.length; steps.forEach((st2, i) => { const x = M + i * cw; pg.drawText(two(i + 1), { x, y: top - 50, size: 24, font: F.light, color: INK });
          pg.drawLine({ start: { x: x + 34, y: top - 26 }, end: { x: x + 34, y: top - 64 }, thickness: 0.5, color: LINE });
          const ty = caps(pg, st2[0], x + 40, top - 30, { font: F.semi, size: 6.6, sp: 0.8, width: cw - 46, max: 1 }); txt(pg, st2[1], x + 40, ty - 1, { font: F.reg, size: 6, color: GREY, width: cw - 46, max: 4, lh: 1.35 }); }); };
      row(['SINGLE', 'MODULE'], (d.single || []).slice(0, 4), y - 86); row(['MULTI-', 'MODULE'], (d.multi || []).slice(0, 4), y - 186); }
  }

  // ---------- back cover ----------
  { const pg = page(true); const last = pool.length > 1 ? pool[pool.length - 1] : cover0, img = last && await load(last, 1400); if (img) fill(pg, img, 0, 0, W, H);
    pg.drawRectangle({ x: W * 0.24, y: H - 96, width: W * 0.52, height: 62, color: INK, opacity: 0.94 });
    const bw = F.bold.widthOfTextAtSize('FIRMCOP', 26) + 6 + F.bold.widthOfTextAtSize('SPACES', 11); pg.drawText('FIRMCOP', { x: (W - bw) / 2, y: H - 70, size: 26, font: F.bold, color: WHITE }); pg.drawText('SPACES', { x: (W - bw) / 2 + F.bold.widthOfTextAtSize('FIRMCOP', 26) + 6, y: H - 69, size: 11, font: F.bold, color: ORANGE });
    caps(pg, c.tagline || 'Modular · Modern · Ready', W * 0.24, H - 86, { font: F.reg, size: 6, sp: 3, color: SOFT, width: W * 0.52, align: 'center' });
    pg.drawRectangle({ x: 0, y: 0, width: W, height: 96, color: DEEP, opacity: 0.9 });
    brandmark(pg, M + 40, 66, 10, true);
    caps(pg, 'Call / WhatsApp  ' + phone, M + 40, 46, { font: F.reg, size: 8, sp: 1, color: WHITE });
    txt(pg, email + '   ·   www.firmcop.com   ·   ' + addr, M + 40, 32, { font: F.reg, size: 6.4, color: SOFT, width: W - 2 * M - 40 });
    caps(pg, 'Prices, packages and specifications are confirmed in your quote.', M + 40, 18, { font: F.reg, size: 5, sp: 0.8, color: GREY, width: W - 2 * M - 40 });
    if (last) aiTag(pg, last, W - M - 70, H - M - 12); }

  const bytes = await pdf.save();
  const got = await Promise.all([...cache.values()]);
  return { bytes, pages: pdf.getPageCount(), designs: designs.length, cover: cover0 ? mediaPath(cover0) : null, images: { loaded: got.filter(Boolean).length, asked: got.length } };
}
