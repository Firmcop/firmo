// /api/brochure?brand=containers|aframes|cabins|steel  ->  a PDF brochure built from the published designs of that brand.
// Cover (brand, hero photo, contact), two designs per page (photo with the Firmcop watermark, summary, key points, price or
// "price on request", link), and a closing page on how to order. AI images are labelled, stock photos are left out.
// Rebuilt from the catalogue on each cache miss, so it follows the designs as staff change them (CDN cache: 6 hours).
const { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = require('pdf-lib');
const fs = require('fs');
const path = require('path');
const L = require('./_lib.js');
const B = require('./_brands.js');

const W = 595.28, H = 841.89, M = 42;                       // A4 portrait, points
const ORANGE = rgb(0.949, 0.392, 0.098), INK = rgb(0.094, 0.102, 0.114), GREY = rgb(0.416, 0.431, 0.459), MIST = rgb(0.945, 0.949, 0.953), WHITE = rgb(1, 1, 1);
const isAI = (u) => /\/library\/ai-photos\/|library\/ai-photos\//.test(u || '');
const isStock = (u) => /unsplash\.com|pexels\.com/.test(u || '');
const kind = (u) => /-plan\.(jpe?g|png|webp)/i.test(u) ? 'plan' : /-inside\.(jpe?g|png|webp)/i.test(u) ? 'interior' : 'exterior';
// Helvetica only covers Latin-1: swap the usual typographic characters and drop anything else it cannot draw
const safe = (s) => String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/–/g, '-').replace(/—/g, ' - ').replace(/…/g, '...')
  .replace(/ /g, ' ').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
const mediaPath = (u) => { const m = String(u || '').match(/\/storage\/v1\/object\/public\/media\/([^?#]+)/); return m ? decodeURIComponent(m[1]) : /^https?:/.test(u) ? null : String(u || '').replace(/^\/+/, ''); };

function wrap(font, text, size, width) {
  const out = []; String(text).split('\n').forEach((para) => {
    let line = ''; para.split(/\s+/).filter(Boolean).forEach((w) => { const t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, size) <= width) line = t; else { if (line) out.push(line); line = w; } });
    out.push(line); });
  return out;
}
function text(page, font, s, x, y, size, color, width, maxLines) {
  let lines = wrap(font, safe(s), size, width || W);
  if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); let last = lines[maxLines - 1]; while (last && font.widthOfTextAtSize(last + '...', size) > width) last = last.replace(/\s*\S+$/, ''); lines[maxLines - 1] = last + '...'; }
  lines.forEach((ln, i) => page.drawText(ln, { x, y: y - i * size * 1.35, size, font, color }));
  return y - lines.length * size * 1.35;
}
async function photo(pdf, base, u, w) {
  const p = mediaPath(u); if (!p) return null;
  try {
    const r = await fetch(`${base}/api/wm?p=${encodeURIComponent(p).replace(/%2F/g, '/')}&w=${w}&f=jpg&v=5`);
    if (!r.ok) return null; return await pdf.embedJpg(Buffer.from(await r.arrayBuffer()));
  } catch (e) { return null; }
}
function cover(page, img, x, y, w, h) {   // fill the box, cropping like object-fit: cover
  const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
  page.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
  page.drawImage(img, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
  page.pushOperators(popGraphicsState());
}
function footer(page, font, s, n) {
  page.drawRectangle({ x: 0, y: 0, width: W, height: 30, color: INK });
  page.drawText(safe(`Firmcop Spaces  ·  ${s.contact_phone || '+254 714 521 170'}  ·  ${s.contact_email || 'info@firmcop.com'}  ·  www.firmcop.com`), { x: M, y: 11, size: 8.5, font, color: WHITE });
  page.drawText(String(n), { x: W - M - 8, y: 11, size: 8.5, font, color: WHITE });
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://x'), key = url.searchParams.get('brand') || 'containers';
  const b = B.byKey(key);
  if (!b) { res.statusCode = 404; return res.end('No such brochure'); }
  try {
    const s = await L.settings(), base = `${req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(req.headers.host || '') ? 'http' : 'https')}://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const [cats, rows] = await Promise.all([
      L.rest('catalog_categories?select=id,slug,parent_id&published=eq.true'),
      L.rest('catalog_products?select=id,slug,name,category_id,summary,features,cover_url,images,lead_time_weeks,unit,price_from_kes,price_scope,price_approved_at,featured,sort&published=eq.true&kind=in.(building,design)&order=featured.desc,sort.asc,name.asc')]);
    const rootOf = (id) => { let c = cats.find((x) => x.id === id), n = 0; while (c && c.parent_id && n++ < 6) c = cats.find((x) => x.id === c.parent_id); return c ? c.slug : ''; };
    const list = rows.filter((p) => rootOf(p.category_id) === b.type).map((p) => {
      const imgs = [p.cover_url].concat(p.images || []).filter((u, i, a) => u && a.indexOf(u) === i && !isStock(u));
      const ext = imgs.filter((u) => kind(u) === 'exterior').sort((a, c) => isAI(a) - isAI(c));
      return Object.assign(p, { pic: ext[0] || imgs[0] || null, price: p.price_approved_at && Number(p.price_from_kes) > 0 ? Number(p.price_from_kes) : null });
    }).filter((p) => p.pic).slice(0, 24);

    const pdf = await PDFDocument.create();
    pdf.setTitle(`Firmcop ${b.name} brochure`); pdf.setAuthor('Firmcop Limited'); pdf.setSubject(b.seo ? b.seo.description || '' : ''); pdf.setCreator('www.firmcop.com');
    const reg = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    let icon = null; try { icon = await pdf.embedPng(fs.readFileSync(path.join(process.cwd(), 'brand', 'firmcop-icon.png'))); } catch (e) { try { icon = await pdf.embedPng(fs.readFileSync(path.join(__dirname, '..', 'brand', 'firmcop-icon.png'))); } catch (x) { /* no icon */ } }
    let pn = 1;

    // ---- cover ----
    const c = pdf.addPage([W, H]);
    c.drawRectangle({ x: 0, y: 0, width: W, height: H, color: INK });
    if (icon) c.drawImage(icon, { x: M, y: H - M - 34, width: 28, height: 28 * icon.height / icon.width });
    c.drawText('FIRMCOP', { x: M + 38, y: H - M - 22, size: 18, font: bold, color: WHITE });
    c.drawText('SPACES', { x: M + 38 + bold.widthOfTextAtSize('FIRMCOP', 18) + 8, y: H - M - 21, size: 9, font: bold, color: ORANGE });
    const hero = b.hero && b.hero.img ? await photo(pdf, base, b.hero.img, 1400) : list[0] ? await photo(pdf, base, list[0].pic, 1400) : null;
    if (hero) { cover(c, hero, 0, H * 0.36, W, H * 0.44); }
    c.drawRectangle({ x: 0, y: H * 0.36 - 6, width: W, height: 6, color: ORANGE });
    c.drawText(safe('Firmcop ' + b.name).toUpperCase(), { x: M, y: H * 0.36 - 44, size: 10, font: bold, color: ORANGE });
    let y = text(c, bold, b.hero ? b.hero.h1 : b.name, M, H * 0.36 - 76, 28, WHITE, W - 2 * M, 3);
    y = text(c, reg, b.hero ? b.hero.lede : '', M, y - 8, 12.5, rgb(0.82, 0.83, 0.85), W - 2 * M, 4);
    if (hero && b.hero && b.hero.label) c.drawText(safe(b.hero.label), { x: M, y: H * 0.36 + 12, size: 8.5, font: reg, color: WHITE });
    c.drawText(safe(`${list.length} design${list.length === 1 ? '' : 's'} inside  ·  ${new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`), { x: M, y: 92, size: 10, font: reg, color: rgb(0.7, 0.71, 0.73) });
    text(c, bold, `${s.contact_phone || '+254 714 521 170'}   ${s.contact_email || 'info@firmcop.com'}   www.firmcop.com`, M, 66, 11, WHITE, W - 2 * M);
    c.drawText(safe(s.contact_address || 'Utawala, Eastern Bypass, Nairobi, Kenya'), { x: M, y: 48, size: 9.5, font: reg, color: rgb(0.7, 0.71, 0.73) });

    // ---- designs, three per page: a 4:3 photo (keeps the watermark in view) with the details beside it ----
    const rowH = (H - 2 * M - 24 - 30) / 3, iw = 250, ih = Math.round(iw * 3 / 4), tx = M + iw + 18, tw = W - M - tx;
    for (let i = 0; i < list.length; i += 3) {
      const pg = pdf.addPage([W, H]); pn++;
      pg.drawText(safe('Firmcop ' + b.name).toUpperCase(), { x: M, y: H - M + 4, size: 8.5, font: bold, color: ORANGE });
      for (let k = 0; k < 3 && list[i + k]; k++) {
        const d = list[i + k], top = H - M - 16 - k * rowH;
        if (k) pg.drawLine({ start: { x: M, y: top + 9 }, end: { x: W - M, y: top + 9 }, thickness: 0.6, color: MIST });
        const im = await photo(pdf, base, d.pic, 900);
        if (im) cover(pg, im, M, top - ih, iw, ih); else pg.drawRectangle({ x: M, y: top - ih, width: iw, height: ih, color: MIST });
        if (isAI(d.pic)) { const t = 'AI illustration', w2 = reg.widthOfTextAtSize(t, 7.5) + 10; pg.drawRectangle({ x: M + 6, y: top - 20, width: w2, height: 14, color: INK, opacity: 0.8 }); pg.drawText(t, { x: M + 11, y: top - 16, size: 7.5, font: reg, color: WHITE }); }
        let ty = text(pg, bold, d.name, tx, top - 14, 14, INK, tw, 2);
        pg.drawText(safe(d.price ? 'From KES ' + Math.round(d.price).toLocaleString('en-KE') + ' excl. VAT' : 'Price on request'), { x: tx, y: ty - 4, size: 10.5, font: bold, color: d.price ? ORANGE : GREY });
        ty = text(pg, reg, d.summary || '', tx, ty - 22, 9.5, GREY, tw, 5) - 4;
        const pts = (Array.isArray(d.features) ? d.features : []).map((f) => typeof f === 'string' ? f : f && (f.label || f.text || f.name)).filter(Boolean);
        if (d.lead_time_weeks) pts.push(`Made in our yard in about ${d.lead_time_weeks} week${d.lead_time_weeks == 1 ? '' : 's'}`);
        pts.slice(0, 4).forEach((f) => { if (ty < top - ih + 22) return; pg.drawRectangle({ x: tx, y: ty - 6, width: 3.5, height: 3.5, color: ORANGE }); ty = text(pg, reg, f, tx + 9, ty - 8, 9, INK, tw - 9, 1); });
        pg.drawText(safe(`firmcop.com/designs/${d.slug}`), { x: tx, y: top - ih + 2, size: 8, font: reg, color: GREY });
      }
      footer(pg, reg, s, pn);
    }

    // ---- closing page ----
    const z = pdf.addPage([W, H]); pn++;
    z.drawText('HOW TO ORDER', { x: M, y: H - M - 6, size: 9, font: bold, color: ORANGE });
    let zy = text(z, bold, 'From your idea to a building on your plot.', M, H - M - 40, 24, INK, W - 2 * M, 2) - 14;
    [['Tell us what you need', 'Call, WhatsApp or fill in the quote form with the use, size and where it will go.'],
      ['Get a quote', 'We send a quote with what is included. You can change the layout and finishes before you confirm.'],
      ['We build it in our yard', 'Your building is made at the Firmcop yard in Utawala, Nairobi.'],
      ['Delivery and installation', 'We deliver and install it on your site. Delivery is quoted for your location.']]
      .forEach(([h, t], i) => { z.drawCircle({ x: M + 12, y: zy - 6, size: 12, color: ORANGE }); z.drawText(String(i + 1), { x: M + 8.5, y: zy - 10, size: 11, font: bold, color: INK });
        text(z, bold, h, M + 36, zy - 2, 13, INK, W - 2 * M - 36); zy = text(z, reg, t, M + 36, zy - 20, 10.5, GREY, W - 2 * M - 36, 3) - 18; });
    z.drawRectangle({ x: M, y: 120, width: W - 2 * M, height: 150, color: MIST });
    z.drawText('Talk to us', { x: M + 20, y: 238, size: 16, font: bold, color: INK });
    text(z, reg, `Phone and WhatsApp: ${s.contact_phone || '+254 714 521 170'}\nEmail: ${s.contact_email || 'info@firmcop.com'}\nYard: ${s.contact_address || 'Utawala, Eastern Bypass, Nairobi, Kenya'}\nWebsite: www.firmcop.com`, M + 20, 212, 11, INK, W - 2 * M - 40);
    text(z, reg, 'Images marked "AI illustration" show the design idea; photos without the label are of buildings we have made. Prices exclude VAT and delivery unless stated.', M, 96, 8.5, GREY, W - 2 * M, 3);
    footer(z, reg, s, pn);

    const bytes = await pdf.save();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Firmcop-${b.short.replace(/[^A-Za-z]+/g, '-')}-brochure.pdf"`);
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.end(Buffer.from(bytes));
  } catch (e) {
    res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('The brochure could not be made just now. Please try again, or WhatsApp us.');
    console.error('brochure', e);
  }
};
