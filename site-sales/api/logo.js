// /api/logo  POST { url }  (staff only: Authorization: Bearer <staff token>)
// Gets a client's logo from a link and keeps our own copy, so the website never depends on someone else's server.
// The link can be the logo file itself, or a page on the client's website: then the logo is looked for in the page
// (an image named or classed "logo", then the touch icon, then the share picture). Every logo is turned into a
// see-through PNG (SVGs too, so no script can ride along), trimmed, at most 800 px wide, and saved to media/clients/.
const sharp = require('sharp');
const crypto = require('crypto');
const CFG = require('./_cfg.js');

const MAX = 4e6;
const okHost = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !/^(localhost|.*\.local|.*\.internal|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(x.hostname) ? x : null; } catch (e) { return null; } };
async function get(u, accept) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(u, { redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; FirmcopLogoFetcher/1.0; +https://www.firmcop.com)', accept } });
    if (!r.ok) throw new Error('That link answered ' + r.status);
    if (!okHost(r.url)) throw new Error('That link moved somewhere we cannot use');
    const len = Number(r.headers.get('content-length') || 0); if (len > MAX) throw new Error('That file is too big (over 4 MB)');
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > MAX) throw new Error('That file is too big (over 4 MB)');
    return { buf, type: (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), url: r.url };
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'That link took too long to answer' : e.message); } finally { clearTimeout(t); }
}
// the best logo picture a web page offers
function findInPage(html, base) {
  const abs = (s) => { try { return new URL(s.replace(/&amp;/g, '&'), base).href; } catch (e) { return null; } };
  const attr = (tag, a) => { const m = tag.match(new RegExp('\\s' + a + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')); return m ? (m[2] || m[3] || m[4] || '') : ''; };
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const logoImg = imgs.find((t) => /logo/i.test(attr(t, 'src') + ' ' + attr(t, 'class') + ' ' + attr(t, 'alt') + ' ' + attr(t, 'id')) && attr(t, 'src') && !/^data:/.test(attr(t, 'src')));
  const links = html.match(/<link\b[^>]*>/gi) || [];
  const touch = links.find((t) => /apple-touch-icon/i.test(attr(t, 'rel')));
  const icon = links.filter((t) => /(^|\s)icon(\s|$)/i.test(attr(t, 'rel'))).sort((a, b) => (parseInt(attr(b, 'sizes')) || 0) - (parseInt(attr(a, 'sizes')) || 0))[0];
  const og = (html.match(/<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*>/i) || [])[0];
  return [logoImg && abs(attr(logoImg, 'src')), touch && abs(attr(touch, 'href')), icon && abs(attr(icon, 'href')), og && abs(attr(og, 'content'))].filter(Boolean);
}

module.exports = async (req, res) => {
  const fail = (code, msg) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: msg })); };
  if (req.method !== 'POST') return fail(405, 'Use POST');
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(401, 'Sign in first');
  const staff = await fetch(CFG.url + '/rest/v1/rpc/ds_is_staff', { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: '{}' }).then((r) => r.ok ? r.json() : false).catch(() => false);
  if (staff !== true) return fail(403, 'Only Firmcop staff can do this');
  let body = req.body; if (!body || typeof body !== 'object') { let raw = ''; for await (const ch of req) raw += ch; try { body = JSON.parse(raw || '{}'); } catch (e) { body = {}; } }
  const link = okHost(String(body.url || '').trim()); if (!link) return fail(400, 'Paste a link that starts with https://');
  try {
    let got = await get(link.href, 'image/*,text/html;q=0.8'), from = got.url;
    if (/text\/html/.test(got.type) || /^\s*<!doctype html|^\s*<html/i.test(got.buf.slice(0, 200).toString())) {
      const cands = findInPage(got.buf.toString('utf8').slice(0, 600000), got.url).filter((u) => okHost(u));
      if (!cands.length) return fail(422, 'No logo found on that page. Right-click the logo, copy the image address, and paste that instead.');
      let last = null; got = null;
      for (const u of cands.slice(0, 4)) { try { const g = await get(u, 'image/*'); if (/^image\//.test(g.type) || /\.svg(\?|$)/i.test(u)) { got = g; from = g.url; break; } } catch (e) { last = e; } }
      if (!got) return fail(422, 'Found a logo on that page but could not download it' + (last ? ' (' + last.message + ')' : '') + '. Try the image address instead.');
    }
    const svg = /svg/.test(got.type) || /^\s*(<\?xml[^>]*>\s*)?<svg/i.test(got.buf.slice(0, 300).toString());
    if (!svg && !/^image\/(png|jpe?g|webp|gif|x-icon|vnd\.microsoft\.icon|avif)$/.test(got.type)) return fail(415, 'That link is not a picture (' + (got.type || 'unknown type') + ')');
    let img = sharp(got.buf, svg ? { density: 300 } : {}).ensureAlpha();
    const meta = await img.metadata(); if (!meta.width) return fail(415, 'That picture could not be read');
    const png = await sharp(await img.png().toBuffer()).trim({ threshold: 4 }).resize({ width: 800, height: 400, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
    const out = await sharp(png).metadata();
    const name = (link.hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'logo') + '-' + crypto.randomBytes(4).toString('hex') + '.png';
    const up = await fetch(`${CFG.url}/storage/v1/object/media/clients/${name}`, { method: 'POST', body: png,
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + token, 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' } });
    if (!up.ok) return fail(502, 'Got the logo but could not save it (' + up.status + ')');
    res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ url: `${CFG.url}/storage/v1/object/public/media/clients/${name}`, from, width: out.width, height: out.height, small: out.width < 120 }));
  } catch (e) { return fail(502, String(e.message || e)); }
};
