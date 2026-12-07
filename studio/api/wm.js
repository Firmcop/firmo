// Watermarked photos: /api/wm?p=<path in the media bucket>&w=<width>[&f=jpg]
// Every photo the public site shows goes through here. The clean original stays in storage; visitors, link
// previews and social posts get a copy with the Firmcop Spaces mark (option E, Dec 2026):
//   - a faint pressed-in cube with firmcop.com in the middle (survives cropping the corner off)
//   - the logo with firmcop.com in the bottom-right corner, white on dark corners, Matte Black on bright ones
// Floor plans get the corner mark only, so the drawing stays clear. Thumbnails under 300 px skip the corner mark.
// Ownership is also written into the file (EXIF copyright). Results are cached by the CDN for a year.
const fs = require('fs'), path = require('path');
const sharp = require('sharp');
const CFG = require('./_cfg.js');

const LAYER = {};
const layer = (f) => LAYER[f] || (LAYER[f] = [path.join(__dirname, '..', 'brand', f), path.join(process.cwd(), 'brand', f)]
  .map((x) => { try { return fs.readFileSync(x); } catch (e) { return null; } }).find(Boolean));
const OK_PATH = /^[A-Za-z0-9][A-Za-z0-9._\/ %()+-]{0,300}$/;

module.exports = async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const p = String(q.get('p') || '').replace(/^\/+/, '');
  const w = Math.max(80, Math.min(2400, Math.round(Number(q.get('w')) || 1200)));
  const jpg = q.get('f') === 'jpg';
  if (!OK_PATH.test(p) || p.includes('..')) { res.statusCode = 400; return res.end('bad path'); }
  try {
    // Supabase sizes the original; we only add the mark
    const src = CFG.url + '/storage/v1/render/image/public/media/' + p.split('/').map(encodeURIComponent).join('/') + '?width=' + w + '&quality=88';
    const r = await fetch(src);
    if (!r.ok) { res.statusCode = r.status === 404 ? 404 : 502; res.setHeader('Cache-Control', 'public, max-age=60'); return res.end('not found'); }
    const input = sharp(Buffer.from(await r.arrayBuffer()), { failOn: 'none' }).rotate();
    const { data: base, info } = await input.toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, plan = /-plan\.(jpe?g|png|webp)$/i.test(p);
    const marks = [];
    if (!plan) { // centre: cube about a third of the picture's height, never wider than 70% of it
      const ch = Math.round(Math.min(H * 0.4866, W * 0.7 * 865 / 816));
      marks.push({ input: await sharp(layer('wm-centre.png')).resize({ height: ch }).toBuffer(), gravity: 'center' });
    }
    if (W >= 300) { // corner: white on dark corners, Matte Black on bright ones
      const cw = Math.round(W * 0.1696), chh = Math.round(cw * 248 / 490), m = Math.max(4, Math.round(W * 0.025 - cw * 24 / 490));
      const left = Math.max(0, W - cw - m), top = Math.max(0, H - chh - Math.max(m, Math.round(H * 0.045 - chh * 24 / 248))); // kept clear of any strip along the bottom edge
      const st = await sharp(base).extract({ left, top, width: Math.min(cw, W - left), height: Math.min(chh, H - top) }).stats();
      const lum = 0.2126 * st.channels[0].mean + 0.7152 * st.channels[1].mean + 0.0722 * st.channels[2].mean;
      marks.push({ input: await sharp(layer(lum > 165 || plan ? 'wm-corner-dark.png' : 'wm-corner-light.png')).resize({ width: cw }).toBuffer(), left, top });
    }
    let out = sharp(base).composite(marks).withExif({ IFD0: { Copyright: 'Copyright Firmcop - firmcop.com', Artist: 'Firmcop Spaces' } });
    out = jpg ? out.jpeg({ quality: 84, mozjpeg: true }) : out.webp({ quality: 80 });
    const buf = await out.toBuffer();
    res.statusCode = 200;
    res.setHeader('Content-Type', jpg ? 'image/jpeg' : 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400');
    return res.end(buf);
  } catch (e) {
    res.statusCode = 502; res.setHeader('Cache-Control', 'public, max-age=60');
    return res.end('image error');
  }
};
