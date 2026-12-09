// Firmcop website server for your own hosting (Truehost cPanel "Setup Node.js App", or a VPS).
// Does what Vercel did: reads vercel.json for redirects, headers and rewrites, serves the site files,
// runs the /api functions, and keeps a disk cache of what they return (watermarked photos, pages) so
// visitors get stored copies instead of the server rebuilding them each time.
// Start: node server.js   (port from PORT, default 3000). Needs Node 18 or newer.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const ROOT = __dirname, PORT = Number(process.env.PORT) || 3000;
const CACHE = process.env.FC_CACHE_DIR || path.join(ROOT, '.cache');
const CACHE_MAX_MB = Number(process.env.FC_CACHE_MAX_MB) || 1500;
const CONF = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
fs.mkdirSync(CACHE, { recursive: true });

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'application/javascript; charset=utf-8', json: 'application/json; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
  txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8', pdf: 'application/pdf', woff: 'font/woff', woff2: 'font/woff2', glb: 'model/gltf-binary',
  gltf: 'model/gltf+json', mp4: 'video/mp4', webmanifest: 'application/manifest+json' };
// files that are part of the build, not the website
const HIDDEN = /^\/(api|node_modules|\.cache|\.git|tmp)(\/|$)|^\/(server\.js|package(-lock)?\.json|vercel\.json|README\.md)$|\.(py|md|log|env)$|\/\./;

// ---------- vercel.json patterns: /a/:slug, /:path*, /(.*) ----------
function compile(src) {
  const keys = [];
  const re = src.replace(/\./g, '\\.').replace(/:(\w+)\*/g, (_, k) => { keys.push(k); return '(.*)'; }).replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
  const rx = new RegExp('^' + re + '/?$');
  return (p) => { const m = rx.exec(p); if (!m) return null; const o = {}; keys.forEach((k, i) => { try { o[k] = decodeURIComponent(m[i + 1] || ''); } catch (e) { o[k] = m[i + 1] || ''; } }); return o; };
}
const fill = (dest, params) => dest.replace(/:(\w+)\*?/g, (_, k) => (k in params ? params[k].split('/').map(encodeURIComponent).join('/') : ''));
const REDIRECTS = (CONF.redirects || []).map((r) => ({ ...r, m: compile(r.source) }));
const REWRITES = (CONF.rewrites || []).map((r) => ({ ...r, m: compile(r.source) }));
const HEADERS = (CONF.headers || []).map((r) => ({ ...r, m: compile(r.source.replace('/(.*)', '/:all*')) }));

// ---------- /api functions ----------
const FN = {};
function handler(name) {
  if (!/^[a-z][\w-]*$/.test(name)) return null;
  if (!(name in FN)) { const f = path.join(ROOT, 'api', name + '.js'); FN[name] = fs.existsSync(f) ? require(f) : null; }
  return FN[name];
}
// run a function and collect what it answers, so it can be cached and replayed
function runFn(fn, req, url) {
  return new Promise((resolve) => {
    const out = { status: 200, headers: {}, chunks: [] };
    const res = {
      get statusCode() { return out.status; }, set statusCode(v) { out.status = v; },
      setHeader(k, v) { out.headers[k.toLowerCase()] = v; return res; }, getHeader(k) { return out.headers[k.toLowerCase()]; },
      removeHeader(k) { delete out.headers[k.toLowerCase()]; }, hasHeader(k) { return k.toLowerCase() in out.headers; },
      writeHead(s, h) { out.status = s; if (h) for (const k in h) out.headers[k.toLowerCase()] = h[k]; return res; },
      write(c) { if (c != null) out.chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); return true; },
      end(c) { if (c != null && typeof c !== 'function') res.write(c); resolve(out); },
      status(s) { out.status = s; return res; }, send(b) { res.end(typeof b === 'object' && !Buffer.isBuffer(b) ? JSON.stringify(b) : b); },
      json(b) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(b)); },
      redirect(a, b) { out.status = typeof a === 'number' ? a : 307; res.setHeader('Location', typeof a === 'number' ? b : a); res.end(); },
    };
    const fake = Object.create(req); fake.url = url.pathname + url.search; fake.query = Object.fromEntries(url.searchParams);
    Promise.resolve().then(() => fn(fake, res)).catch((e) => { console.error('[api]', url.pathname, e); out.status = 500; out.chunks = [Buffer.from('Server error')]; resolve(out); });
    setTimeout(() => resolve({ status: 504, headers: {}, chunks: [Buffer.from('Timed out')] }), 60000).unref();
  });
}

// ---------- disk cache (honours s-maxage and stale-while-revalidate, like a CDN) ----------
const fresh = {}, busy = {};
function cacheRule(h) {
  const cc = String(h['cache-control'] || ''); if (/no-store|private/.test(cc)) return null;
  const s = /s-maxage=(\d+)/.exec(cc) || /max-age=(\d+)/.exec(cc); const ttl = s ? Number(s[1]) : 0; if (!ttl) return null;
  const swr = /stale-while-revalidate=(\d+)/.exec(cc); return { ttl, swr: swr ? Number(swr[1]) : 0 };
}
const keyFile = (k) => path.join(CACHE, crypto.createHash('sha1').update(k).digest('hex'));
function cacheGet(k) {
  try { const f = keyFile(k), meta = JSON.parse(fs.readFileSync(f + '.json', 'utf8')); return { ...meta, body: fs.readFileSync(f + '.bin') }; } catch (e) { return null; }
}
function cachePut(k, out, rule) {
  try { const f = keyFile(k), body = Buffer.concat(out.chunks);
    fs.writeFileSync(f + '.bin', body); fs.writeFileSync(f + '.json', JSON.stringify({ status: out.status, headers: out.headers, at: Date.now(), ttl: rule.ttl, swr: rule.swr }));
  } catch (e) { console.error('[cache]', e.message); }
}
// keep the cache under its size limit: drop the oldest files first (checked every 30 minutes)
function trim() {
  try { const files = fs.readdirSync(CACHE).filter((f) => f.endsWith('.bin')).map((f) => { const p = path.join(CACHE, f), s = fs.statSync(p); return { p, t: s.mtimeMs, n: s.size }; });
    let total = files.reduce((a, f) => a + f.n, 0); files.sort((a, b) => a.t - b.t);
    for (const f of files) { if (total < CACHE_MAX_MB * 1048576) break; total -= f.n; fs.rmSync(f.p, { force: true }); fs.rmSync(f.p.replace(/\.bin$/, '.json'), { force: true }); }
  } catch (e) { /* ignore */ }
}
setInterval(trim, 30 * 60000).unref(); trim();

async function api(name, req, res, url, extra) {
  const fn = handler(name); if (!fn) return notFound(req, res);
  const k = (req.headers.host || '') + '/' + name + url.search, now = Date.now(), cacheable = req.method === 'GET' || req.method === 'HEAD';
  if (cacheable) {
    const hit = cacheGet(k);
    if (hit) {
      const age = (now - hit.at) / 1000;
      if (age < hit.ttl) return send(res, req, hit.status, hit.headers, hit.body, extra, 'HIT');
      if (age < hit.ttl + hit.swr) { if (!busy[k]) { busy[k] = runFn(fn, req, url).then((o) => { const r = cacheRule(o.headers); if (r && o.status === 200) cachePut(k, o, r); }).finally(() => { delete busy[k]; }); } return send(res, req, hit.status, hit.headers, hit.body, extra, 'STALE'); }
    }
  }
  // several visitors asking for the same new photo at once: build it once
  const run = cacheable ? (fresh[k] || (fresh[k] = runFn(fn, req, url).finally(() => { delete fresh[k]; }))) : runFn(fn, req, url);
  const out = await run, rule = cacheable && out.status === 200 && cacheRule(out.headers);
  if (rule && !busy[k]) cachePut(k, out, rule);
  return send(res, req, out.status, out.headers, Buffer.concat(out.chunks), extra, rule ? 'MISS' : 'BYPASS');
}

function send(res, req, status, headers, body, extra, cache) {
  const h = { ...extra, ...headers };
  // browsers get the browser part of the cache rule; s-maxage was for the shared cache, which is us
  if (h['cache-control']) h['cache-control'] = String(h['cache-control']).replace(/,?\s*s-maxage=\d+/, '').replace(/,?\s*stale-while-revalidate=\d+/, '').replace(/^,\s*/, '') || 'public, max-age=0';
  if (cache) h['x-fc-cache'] = cache;
  if (!h['content-length'] && body) h['content-length'] = body.length;
  res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : body);
}
// pass a request through to another site (files kept in Supabase storage), streaming the answer
async function proxy(req, res, target, extra) {
  try { const r = await fetch(target, { method: req.method === 'HEAD' ? 'HEAD' : 'GET' });
    const h = { ...extra }; for (const k of ['content-type', 'content-length', 'cache-control', 'etag', 'last-modified']) { const v = r.headers.get(k); if (v) h[k] = v; }
    res.writeHead(r.status, h); if (req.method === 'HEAD' || !r.body) return res.end();
    const { Readable } = require('stream'); Readable.fromWeb(r.body).pipe(res);
  } catch (e) { res.writeHead(502); res.end('Not available just now'); }
}
function staticFile(p) {
  if (HIDDEN.test(p)) return null;
  const f = path.join(ROOT, path.normalize(decodeURIComponent(p)).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(ROOT + path.sep)) return null;
  try { const s = fs.statSync(f); return s.isFile() ? { f, s } : null; } catch (e) { return null; }
}
function serveFile(req, res, hit, extra) {
  const ext = path.extname(hit.f).slice(1).toLowerCase(), etag = '"' + hit.s.size.toString(16) + '-' + Math.floor(hit.s.mtimeMs).toString(16) + '"';
  const h = { 'content-type': TYPES[ext] || 'application/octet-stream', etag, 'last-modified': hit.s.mtime.toUTCString(),
    'cache-control': /^(html|json|txt|xml)$/.test(ext) ? 'public, max-age=0, must-revalidate' : 'public, max-age=86400', ...extra };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  h['content-length'] = hit.s.size; res.writeHead(200, h);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(hit.f).pipe(res);
}
function notFound(req, res) {
  let body = 'Not found', type = 'text/plain; charset=utf-8';
  try { body = fs.readFileSync(path.join(ROOT, '404.html')); type = TYPES.html; } catch (e) { /* plain text */ }
  res.writeHead(404, { 'content-type': type, 'cache-control': 'public, max-age=0' }); res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')), p = url.pathname;
    // on firmcop.com, send www. and plain http to the one address search engines should index
    const canon = process.env.FC_CANONICAL_HOST, proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0];
    if (canon && req.headers.host && (req.headers.host !== canon || proto === 'http')) { res.writeHead(301, { location: 'https://' + canon + req.url }); return res.end(); }
    const extra = {};
    for (const r of HEADERS) if (r.m(p)) for (const x of r.headers) extra[x.key.toLowerCase()] = x.value;
    for (const r of REDIRECTS) { const m = r.m(p); if (m) { res.writeHead(r.permanent ? 308 : 307, { location: fill(r.destination, m) + (r.destination.includes('?') ? '' : url.search), ...extra }); return res.end(); } }
    if (p.startsWith('/api/')) return api(p.slice(5).replace(/\.js$/, '').replace(/\/$/, ''), req, res, url, extra);
    const file = p !== '/' && staticFile(p); if (file) return serveFile(req, res, file, extra);
    for (const r of REWRITES) {
      const m = r.m(p); if (!m) continue;
      if (/^https?:\/\//.test(r.destination)) return proxy(req, res, fill(r.destination, m) + url.search, extra);  // e.g. /catalogues/<file>.pdf from storage
      const d = new URL(fill(r.destination, m), 'http://x'); url.searchParams.forEach((v, k) => { if (!d.searchParams.has(k)) d.searchParams.set(k, v); });
      if (d.pathname.startsWith('/api/')) return api(d.pathname.slice(5), req, res, d, extra);
      const f = staticFile(d.pathname); if (f) return serveFile(req, res, f, extra);
    }
    return notFound(req, res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('Server error'); }
});
server.listen(PORT, () => console.log('Firmcop site on port ' + PORT));
