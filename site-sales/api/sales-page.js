// Server-rendered design and project pages: /designs/<slug> and /projects/<slug>.
// Each one is design.html or project.html with its own title, description, canonical link, share image and
// structured data written in, so search engines and WhatsApp previews see the right page.
const L = require('./_lib.js');
const B = require('./_brands.js');
const enc = encodeURIComponent;
const BUILDING = { building: 1, design: 1 };
// a real Firmcop build (Nyahururu container office): the default share image
const HERO = L.CFG.url + '/storage/v1/object/public/media/imported/mvkwsqst-3ojd-1788288139516-mdr9y8ddmc.webp';
const STATIC = {
  home: { tpl: 'home.html', path: '/' }, designs: { tpl: 'designs.html', path: '/designs' }, projects: { tpl: 'projects.html', path: '/projects' },
  quote: { tpl: 'quote.html', path: '/quote' }, 'how-we-build': { tpl: 'how-we-build.html', path: '/how-we-build' }, solutions: { tpl: 'solutions.html', path: '/solutions' },
  faq: { tpl: 'faq.html', path: '/faq', faq: true },
  links: { tpl: 'links.html', path: '/links', noindex: true },
};
// /designs?use=… gets its own title, description, heading and address (the same words as the menus in fc-sales.js S.USES)
const USES = {
  homes: { label: 'Homes & Cabins', h1: 'Home, cabin and A-frame designs', blurb: 'Container homes, A-frame houses, timber cabins and short-stay retreats' },
  offices: { label: 'Offices & Site Facilities', h1: 'Office and site facility designs', blurb: 'Container site offices, ablution blocks, clinics, staff housing and storage' },
  retail: { label: 'Cafés & Retail', h1: 'Café, kiosk and shop designs', blurb: 'Container cafés, kitchens, kiosks, shops and showrooms' },
  steel: { label: 'Steel Buildings', h1: 'Steel building designs', blurb: 'Steel warehouses, roof trusses, mezzanines, canopies, stairs and tanks' },
};
const realExt = (imgs) => (imgs || []).filter((u) => u && !/-(plan|inside)\.(jpe?g|png|webp)/i.test(u)).sort((a, b) => (/ai-photos|unsplash/.test(a) ? 1 : 0) - (/ai-photos|unsplash/.test(b) ? 1 : 0));

// FAQPage structured data from the questions written in faq.html, so the page and the data never disagree
function faqLd(tpl, un) {
  const txt = (h) => un(h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const qs = [...tpl.matchAll(/<details class="qa"><summary>([\s\S]*?)<\/summary><div class="a">([\s\S]*?)<\/div><\/details>/g)];
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qs.map((m) => ({ '@type': 'Question', name: txt(m[1]), acceptedAnswer: { '@type': 'Answer', text: txt(m[2]) } })) };
}
module.exports = async (req, res) => {
  const u = new URL(req.url, 'http://x'), q = u.searchParams;
  const kind = q.get('kind'), slug = (q.get('slug') || '').trim();
  try {
    const set = await L.settings(), s = L.site(req, set);
    if (kind === 'static') { // home, catalogue and info pages: same template, server-written canonical and robots
      const pg = STATIC[slug]; if (!pg) return L.notFound(res, s);
      const ov = (await L.rest('seo_overrides?select=*&path=eq.' + enc(pg.path)).catch(() => []))[0] || {};
      const tpl = L.read(pg.tpl), t = (tpl.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'Firmcop';
      const d = (tpl.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '';
      const un = (x) => x.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      const noindex = !s.index || !!ov.noindex || !!pg.noindex;
      const use = slug === 'designs' && USES[q.get('use')] ? q.get('use') : '';
      if (use) { // a filtered designs page: its own title, heading and address so it is not a copy of /designs
        const x = USES[use], fpath = '/designs?use=' + use;
        const fov = (await L.rest('seo_overrides?select=*&path=eq.' + enc(fpath)).catch(() => []))[0] || {};
        const html = tpl.replace(/(<h1 id="ttl">)[\s\S]*?(<\/h1>)/, `$1${L.esc(x.label)}$2`);
        return L.send(res, 200, L.render(html, { canonical: fov.canonical_url || s.base + fpath, noindex: noindex || !!fov.noindex,
          title: fov.title || `${x.h1} · Built in Kenya · Firmcop`, ogTitle: fov.title || `${x.label} · Firmcop designs`,
          description: fov.description || L.clip(`${x.blurb}, designed and built by Firmcop in our Utawala yard, Nairobi, and installed across Kenya. Browse the designs and ask for an estimate.`, 158),
          image: L.img(HERO, 1200), jsonld: [L.crumbs(s, [['Home', '/'], ['Designs', '/designs'], [x.label, fpath]])] }), { noindex: noindex || !!fov.noindex });
      }
      return L.send(res, 200, L.render(tpl, { canonical: ov.canonical_url || s.base + pg.path, noindex, title: ov.title || un(t), description: ov.description || un(d),
        image: ov.og_image_url ? L.img(ov.og_image_url, 1200) : L.img(HERO, 1200), jsonld: pg.path === '/' ? [L.ORG(s)] : [L.crumbs(s, [['Home', '/'], [un(t).split(' · ')[0], pg.path]])].concat(pg.faq ? [faqLd(tpl, un)] : []),
        body: pg.path === '/' ? B.cardsHtml(L) : undefined }), { noindex });
    }
    if (kind === 'brand') { // /containers, /a-frames, /pods-cabins, /steel: one template, each brand's own words written in
      const b = B.byKey(slug); if (!b) return L.notFound(res, s);
      const ov = (await L.rest('seo_overrides?select=*&path=eq.' + enc(b.path)).catch(() => []))[0] || {};
      const noindex = !s.index || !!ov.noindex, canonical = ov.canonical_url || s.base + b.path;
      const image = ov.og_image_url ? L.img(ov.og_image_url, 1200) : L.img(B.imgUrl(L, b.hero.img), 1200);
      return L.send(res, 200, L.render(L.read('brand.html'), { canonical, noindex, title: ov.title || b.title, ogTitle: ov.title || 'Firmcop ' + b.name, description: ov.description || b.description, image,
        route: { kind: 'brand', key: b.key, type: b.type, works: b.works, name: b.name, short: b.short, tag: b.tag },
        body: B.pageHtml(L, b),
        jsonld: [{ '@context': 'https://schema.org', '@type': 'Brand', name: 'Firmcop ' + b.name, description: b.description, url: canonical, image },
          L.crumbs(s, [['Home', '/'], ['Firmcop ' + b.name, b.path]])] }), { noindex });
    }
    if (kind === 'atelier') return await atelier(req, res, q, s);
    const path = kind === 'design' ? '/designs/' + slug : kind === 'project' ? '/projects/' + slug : null;
    if (!path || !slug) return L.notFound(res, s);
    const ov = (await L.rest('seo_overrides?select=*&path=eq.' + enc(path)).catch(() => []))[0] || {};
    const base = { canonical: ov.canonical_url || s.base + path, noindex: !s.index || !!ov.noindex };
    // the page's main content goes into the HTML itself, so search engines and slow phones see it before the scripts run;
    // the page script then replaces it with the full interactive version
    const isAI = (u) => /library\/ai-photos\//.test(u || '');
    const ssrFig = (u, alt) => u ? `<figure class="ssr-ph"><img src="${L.esc(L.img(u, 900))}" alt="${L.esc(alt)}" width="900" height="675" fetchpriority="high">${isAI(u) ? '<figcaption>AI illustration</figcaption>' : ''}</figure>` : '';
    const rich = (t) => /<[a-z][\s\S]*>/i.test(t || '') ? L.clean(t) : String(t || '').split(/\n\s*\n/).map((x) => `<p>${L.esc(x.trim())}</p>`).join('');
    const withPage = (html, ssr) => ssr ? html.replace(/<div id="page">[^\n]*/, `<div id="page">${ssr}</div>`) : html;
    const done = (tpl, m) => L.send(res, 200, withPage(L.render(L.read(tpl), Object.assign({}, base, m, {
      title: ov.title || m.title, ogTitle: ov.title || m.ogTitle || m.title, description: ov.description || m.description,
      image: ov.og_image_url ? L.img(ov.og_image_url, 1200) : m.image, jsonld: ov.json_ld ? (m.jsonld || []).concat([ov.json_ld]) : m.jsonld,
    })), m.ssr), { noindex: base.noindex });

    if (kind === 'design') {
      const p = (await L.rest('catalog_products?select=slug,name,kind,summary,description,seo_title,seo_description,cover_url,images,updated_at,price_from_kes,price_approved_at,category:catalog_categories(slug,name)&published=eq.true&slug=eq.' + enc(slug)))[0];
      if (!p) return L.gone(res, s, path);
      if (!BUILDING[p.kind]) { res.statusCode = 301; res.setHeader('Location', '/atelier/' + enc(slug)); return res.end(); }
      const desc = p.seo_description || L.clip((p.summary || L.text(p.description) || p.name) + ' Designed and built by Firmcop in Kenya. Request a project estimate.', 158);
      const image = L.img(realExt([p.cover_url].concat(p.images || []))[0] || p.cover_url, 1200);
      const dimg = realExt([p.cover_url].concat(p.images || []))[0] || p.cover_url;
      const dprice = p.price_approved_at && Number(p.price_from_kes) > 0 ? `<p class="ssr-price">From KES ${Number(p.price_from_kes).toLocaleString('en-KE')} <small>excl. VAT</small></p>` : '';
      const ssr = `<div class="dtop ssr">${ssrFig(dimg, p.name)}<div>${p.category ? `<p class="eyebrow">${L.esc(p.category.name)}</p>` : ''}<h1>${L.esc(p.name)}</h1>
        ${p.summary ? `<p class="ssr-lede">${L.esc(p.summary)}</p>` : ''}${dprice}<p><a class="btn" href="/quote?design=${encodeURIComponent(p.slug)}">Get a quote for this design</a></p></div></div>
        ${p.description ? `<section class="ssr-body"><h2>About this design</h2>${rich(p.description)}</section>` : ''}`;
      return done('design.html', { ssr,
        title: p.seo_title || `${p.name} · ${p.category ? p.category.name + ' · ' : ''}Designs · Firmcop`, ogTitle: p.seo_title || p.name, description: desc, image, type: 'product',
        route: { kind: 'design', slug: p.slug },
        jsonld: [image ? { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: desc, image: [image], brand: { '@type': 'Brand', name: 'Firmcop' }, category: p.category ? p.category.name : undefined, url: s.base + path,
            offers: p.price_approved_at && Number(p.price_from_kes) > 0 ? { '@type': 'AggregateOffer', priceCurrency: 'KES', lowPrice: Number(p.price_from_kes), offerCount: 1, url: s.base + path } : undefined } : null,
          L.crumbs(s, [['Home', '/'], ['Designs', '/designs'], [p.name, path]])],
      });
    }
    const w = (await L.rest('works?select=slug,title,type,location,brief,story,outcome,seo_title,seo_description,images,updated_at,created_at&published=eq.true&slug=eq.' + enc(slug)))[0];
    if (!w) return L.gone(res, s, path);
    const concept = /^concept-/.test(w.slug) || /concept/i.test(w.title || '');
    const title = String(w.title || '').replace(/\s*·\s*Concept$/i, '').replace(/(\d)\s*FT\b/g, '$1 ft');
    const desc = w.seo_description || L.clip(w.brief || L.text(w.story) || `${title}: ${concept ? 'a Firmcop concept design' : 'a project built by Firmcop'}${w.location ? ' in ' + w.location : ''}.`, 158);
    const image = L.img((w.images || [])[0], 1200);
    const pimgs = (w.images || []).filter(Boolean);
    const ssr = `<div class="ptop ssr">${ssrFig(pimgs[0], title)}<div><p class="eyebrow">${concept ? 'Concept' : 'Completed project'}${w.location ? ' · ' + L.esc(w.location) : ''}</p><h1>${L.esc(title)}</h1>
      ${w.brief ? `<p class="ssr-lede">${L.esc(w.brief)}</p>` : ''}<p><a class="btn" href="/quote?project=${encodeURIComponent(w.slug)}">Quote a similar project</a></p></div></div>
      ${w.story ? `<section class="ssr-body"><h2>The project</h2>${rich(w.story)}</section>` : ''}${w.outcome ? `<section class="ssr-body"><h2>The result</h2>${rich(w.outcome)}</section>` : ''}`;
    return done('project.html', { ssr,
      title: w.seo_title || `${title}${w.location ? ', ' + w.location : ''} · Projects · Firmcop`, ogTitle: w.seo_title || title, description: desc, image, type: 'article',
      route: { kind: 'project', slug: w.slug },
      jsonld: [{ '@context': 'https://schema.org', '@type': 'CreativeWork', name: title, description: desc, image: image || undefined, locationCreated: w.location ? { '@type': 'Place', name: w.location } : undefined, creator: { '@type': 'Organization', name: 'Firmcop' }, url: s.base + path },
        L.crumbs(s, [['Home', '/'], ['Projects', '/projects'], [title, path]])],
    });
  } catch (e) {
    return L.send(res, 500, L.read('404.html'), { noindex: true, cache: 'no-store' });
  }
};

// /atelier and /atelier?c=<category>: the Materials pages. Each category gets its own title, description, heading,
// address and a plain list of its items in the HTML, so search engines see real words before the page script runs
// (the script then draws the full cards, filters and prices). Prices are left to the script: many items are priced by size.
async function atelier(req, res, q, s) {
  const [cats, prods] = await Promise.all([
    L.rest('catalog_categories?select=id,slug,name,parent_id,description,sort&published=eq.true&scopes=cs.%7Batelier%7D&order=sort.asc,name.asc'),
    L.rest('catalog_products?select=slug,name,summary,category_id,sort&published=eq.true&kind=in.(material,fitting,furniture)&order=sort.asc,name.asc&limit=1000')]);
  const want = (q.get('c') || '').trim(), c = want ? cats.find((x) => x.slug === want) : null;
  const under = (id) => { const out = [id]; for (let i = 0; i < out.length; i++) cats.forEach((x) => { if (x.parent_id === out[i]) out.push(x.id); }); return out; };
  const fam = (x) => { let n = 0; while (x && x.parent_id && n++ < 6) x = cats.find((y) => y.id === x.parent_id); return x; };
  const path = c ? '/atelier?c=' + enc(c.slug) : '/atelier';
  const ov = (await L.rest('seo_overrides?select=*&path=eq.' + enc(path)).catch(() => []))[0] || {};
  const items = c ? prods.filter((p) => under(c.id).includes(p.category_id)) : prods;
  const noindex = !s.index || !!ov.noindex || (!!want && !c) || (!!c && !items.length);   // an unknown or empty category is not a page of its own
  const f = c && fam(c), top = cats.filter((x) => !x.parent_id);
  const eg = [...new Set(items.map((p) => p.name.toLowerCase()))].slice(0, 3).join(', ');
  const title = c ? `${c.name}${f && f.id !== c.id ? ' · ' + f.name : ''} · Materials · Firmcop` : 'Materials, fittings and furniture · Firmcop Kenya';
  const description = L.clip(c ? (c.description || `${c.name} from Firmcop, Nairobi: ${items.length} item${items.length === 1 ? '' : 's'}${eg ? ' including ' + eg : ''}. Made or supplied from our Utawala yard, with prices in KES.`)
    : `Doors, windows, cladding, roofing, finishes and furniture from Firmcop's yard in Utawala, Nairobi. Set the size and finish on each item and see the price in KES.`, 158);
  const lead = c ? (c.description || `${items.length} item${items.length === 1 ? '' : 's'} in ${c.name.toLowerCase()}. Choose the size and finish on each one to see its price.`)
    : 'Doors, windows, cladding, finishes and furniture from our yard. Set the size and finish on each item, see the price, and add it to your cart.';
  const crumbs = [['Home', '/'], ['Materials', '/atelier']].concat(c && f && f.id !== c.id ? [[f.name, '/atelier?c=' + enc(f.slug)]] : []).concat(c ? [[c.name, path]] : []);
  const list = (c ? items : []).slice(0, 120);
  const kids = c ? cats.filter((x) => x.parent_id === c.id) : top;
  const ssr = `<div class="ssr-cat">${kids.length ? `<nav class="chips" aria-label="Categories" style="margin-bottom:18px">${kids.map((k) => `<a class="chip" href="/atelier?c=${enc(k.slug)}">${L.esc(k.name)}</a>`).join('')}</nav>` : ''}
    ${list.length ? `<ul class="ssr-list">${list.map((p) => `<li><a href="/atelier/${enc(p.slug)}">${L.esc(p.name)}</a>${p.summary ? ` <span>${L.esc(L.clip(p.summary, 140))}</span>` : ''}</li>`).join('')}</ul>` : ''}</div>`;
  let html = L.read('atelier.html')
    .replace(/(<nav class="crumbs"[^>]*id="crumbs">)[\s\S]*?(<\/nav>)/, `$1${crumbs.map(([n, u], i) => i === crumbs.length - 1 ? `<span aria-current="page">${L.esc(n)}</span>` : `<a href="${u}">${L.esc(n)}</a><span aria-hidden="true">›</span>`).join('')}$2`)
    .replace(/(<p class="eyebrow" id="eyebrow">)[\s\S]*?(<\/p>)/, `$1${c && f && f.id !== c.id ? L.esc(f.name) : 'Firmcop Materials'}$2`)
    .replace(/(<h1 id="title">)[\s\S]*?(<\/h1>)/, `$1${c ? L.esc(c.name) : 'Materials and furniture, <em style="color:#F26419;font-style:normal">made to your sizes.</em>'}$2`)
    .replace(/(<p class="lead" id="lead">)[\s\S]*?(<\/p>)/, `$1${L.esc(lead)}$2`);
  html = L.render(html, { canonical: ov.canonical_url || s.base + (noindex && want && !c ? '/atelier' : path), noindex, title: ov.title || title, description: ov.description || description,
    image: ov.og_image_url ? L.img(ov.og_image_url, 1200) : L.img(HERO, 1200), body: ssr, route: { kind: 'atelier', c: c ? c.slug : '' },
    jsonld: [L.crumbs(s, crumbs)].concat(list.length ? [{ '@context': 'https://schema.org', '@type': 'ItemList', name: c ? c.name : 'Materials',
      itemListElement: list.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: s.base + '/atelier/' + enc(p.slug) })) }] : []) });
  return L.send(res, 200, html, { noindex });
}
