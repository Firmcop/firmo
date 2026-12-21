// Watermarked photos: /api/wm?p=<path in the media bucket>&w=<width>[&f=jpg]   (or ?g=<Google Drive file id> for stock photos)
// Every photo the public site shows goes through here. The clean original stays in storage; visitors, link
// previews and social posts get a copy with the Firmcop Spaces logo, www.firmcop.com and the phone number (+254 714 521 170) in the bottom-right corner
// (white on dark corners, Matte Black on bright ones; Dec 2026). Nothing is placed over the middle of the picture.
// Thumbnails under 300 px are left unmarked. Ownership is also written into the file (EXIF copyright).
// Results are cached by the CDN for a year: bump WM_V in site-sales/overlay.py when the mark changes.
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
  const w = Math.max(80, Math.min(2500, Math.round(Number(q.get('w')) || 1200)));
  const jpg = q.get('f') === 'jpg';
  const g = String(q.get('g') || ''); // or a photo from Google Drive (container stock Sheet), by file id
  if (g ? !/^[A-Za-z0-9_-]{20,80}$/.test(g) : (!OK_PATH.test(p) || p.includes('..'))) { res.statusCode = 400; return res.end('bad path'); }
  try {
    // Supabase sizes the original at full quality; the only compression is our one encode below
    const src = g ? 'https://drive.google.com/thumbnail?id=' + g + '&sz=w' + w
      : CFG.url + '/storage/v1/render/image/public/media/' + p.split('/').map(encodeURIComponent).join('/') + '?width=' + w + '&quality=100';
    const r = await fetch(src, { redirect: 'follow' });
    if (g && !/^image\//.test(r.headers.get('content-type') || '')) { res.statusCode = 404; res.setHeader('Cache-Control', 'public, max-age=300'); return res.end('not shared'); }
    if (!r.ok) { res.statusCode = r.status === 404 ? 404 : 502; res.setHeader('Cache-Control', 'public, max-age=60'); return res.end('not found'); }
    const input = sharp(Buffer.from(await r.arrayBuffer()), { failOn: 'none' }).rotate();
    const { data: base, info } = await input.toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, plan = /-plan\.(jpe?g|png|webp)$/i.test(p);
    const marks = [];
    if (W >= 300) { // bottom-right corner: white on dark corners, Matte Black on bright ones
      const km = await sharp(layer('wm-corner-light.png')).metadata(); // logo cube 130 px tall in the layer, with 24 px soft edge
      // the site shows photos in 4:3 and 3:2 frames that crop to fill (object-fit: cover), so a tall photo loses its top and bottom and a very wide one its sides.
      // Place the mark at the bottom right of the centred area every frame keeps, so it is never cropped off.
      const sW = Math.min(W, Math.round(H * 4 / 3)), sH = Math.min(H, Math.round(W / 1.5)), x0 = Math.round((W - sW) / 2), y0 = Math.round((H - sH) / 2);
      const k = Math.max(sW * 0.055, sH * 0.045) / 130, cw = Math.round(km.width * k), chh = Math.round(km.height * k), m = Math.max(4, Math.round(sW * 0.025 - 24 * k));
      const left = Math.max(0, x0 + sW - cw - m), top = Math.max(0, y0 + sH - chh - Math.max(m, Math.round(sH * 0.045 - 24 * k))); // a little above the bottom edge of that area
      const st = await sharp(base).extract({ left, top, width: Math.min(cw, W - left), height: Math.min(chh, H - top) }).stats();
      const lum = 0.2126 * st.channels[0].mean + 0.7152 * st.channels[1].mean + 0.0722 * st.channels[2].mean;
      marks.push({ input: await sharp(layer(lum > 140 || plan ? 'wm-corner-dark.png' : 'wm-corner-light.png')).resize({ width: cw }).toBuffer(), left, top });
    }
    let out = sharp(base).composite(marks).withExif({ IFD0: { Copyright: 'Copyright Firmcop - www.firmcop.com', Artist: 'Firmcop Spaces' } });
    out = jpg ? out.jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: '4:4:4' }) : out.webp({ quality: 90, smartSubsample: true });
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
