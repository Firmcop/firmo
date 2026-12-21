// /sitemap.xml: every public page, built live from the Collection, the Atelier, Works and the blog.
const L = require('./_lib.js');
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BUILDING = { building: 1, design: 1 };
module.exports = async (req, res) => {
  const s = L.site(req, await L.settings());
  const [prods, cats, works, posts, bcats, ovs, invs] = await Promise.all([
    L.rest('catalog_products?select=slug,kind,cover_url,images,category_id,updated_at&published=eq.true&limit=5000').catch(() => []),
    L.rest('catalog_categories?select=id,parent_id,slug,scopes,published&published=eq.true').catch(() => []),
    L.rest('works?select=slug,images,updated_at&published=eq.true').catch(() => []),
    L.rest('blog_posts?select=slug,category,cover_url,updated_at&noindex=eq.false&order=published_at.desc&limit=5000').catch(() => []),
    L.rest('blog_categories?select=slug').catch(() => []),
    L.rest('seo_overrides?select=path&noindex=eq.true').catch(() => []),
    L.rest('investment_opportunities?select=slug,media,image_url,updated_at&published=eq.true').catch(() => []),
  ]);
  const hidden = new Set(ovs.map((o) => o.path)), day = (d) => (d ? new Date(d) : new Date()).toISOString().slice(0, 10);
  const urls = [];
  // Materials: a category page only when something is in it; an item page only once it has a picture (thin pages hurt the whole site)
  const under = (id) => { const o = [id]; for (let i = 0; i < o.length; i++) cats.forEach((y) => { if (y.parent_id === o[i]) o.push(y.id); }); return o; };
  const catHas = (c) => { const ids = under(c.id); return prods.some((p) => !BUILDING[p.kind] && ids.includes(p.category_id)); };
  prods.splice(0, prods.length, ...prods.filter((p) => BUILDING[p.kind] || p.cover_url || (p.images || []).length));
  const add = (p, lastmod, pri, imgs) => { if (hidden.has(p.split('?')[0])) return; urls.push(`  <url><loc>${x(s.base + p)}</loc><lastmod>${day(lastmod)}</lastmod><priority>${pri}</priority>${(imgs || []).filter(Boolean).slice(0, 5).map((i) => `<image:image><image:loc>${x(/^https?:/.test(i) ? i : s.base + i)}</image:loc></image:image>`).join('')}</url>`); };
  [['/', '1.0'], ['/containers', '0.9'], ['/a-frames', '0.9'], ['/pods-cabins', '0.9'], ['/steel', '0.9'], ['/designs', '0.9'], ['/projects', '0.9'], ['/solutions', '0.8'], ['/how-we-build', '0.8'], ['/quote', '0.8'], ['/atelier', '0.7'], ['/3d-studio', '0.7'], ['/blog', '0.7'], ['/catalogues', '0.7'], ['/careers', '0.5'], ['/invest', '0.6']].forEach(([p, pr]) => add(p, null, pr));
  add('/faq', null, '0.7'); // site-sales/faq.html
  cats.forEach((c) => { if ((c.scopes || []).includes('collection')) return; if ((c.scopes || []).includes('atelier') && catHas(c)) add('/atelier?c=' + encodeURIComponent(c.slug), null, '0.5'); });
  ['homes', 'offices', 'retail', 'steel'].forEach((u) => add('/designs?use=' + u, null, '0.8'));
  prods.forEach((p) => add((BUILDING[p.kind] ? '/designs/' : '/atelier/') + encodeURIComponent(p.slug), p.updated_at, BUILDING[p.kind] ? '0.8' : '0.5', [L.img(p.cover_url, 1200)]));
  works.forEach((w) => add('/projects/' + encodeURIComponent(w.slug), w.updated_at, '0.7', (w.images || []).map((i) => L.img(i, 1200))));
  bcats.filter((c) => posts.some((p) => p.category === c.slug)).forEach((c) => add('/blog/category/' + encodeURIComponent(c.slug), null, '0.5'));
  invs.forEach((o) => add('/invest/' + encodeURIComponent(o.slug), o.updated_at, '0.7', (o.media || []).filter((m) => m && m.type !== 'video' && m.url).slice(0, 8).map((m) => L.img(m.url, 1200)).concat(o.image_url && !(o.media || []).length ? [L.img(o.image_url, 1200)] : [])));
  posts.forEach((p) => add('/blog/' + encodeURIComponent(p.slug), p.updated_at, '0.7', [L.img(p.cover_url, 1200)]));
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=1800, stale-while-revalidate=86400');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`);
};
