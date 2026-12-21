/* Firmcop sales site: header, footer, buyer categories, design and project data, cards and quote links.
   Loaded after fc-site.js on every public page. Source: /site-sales in the repo (copied in by build). */
(function () {
  'use strict';
  const FC = window.FC; if (!FC) return;
  const esc = FC.esc;
  const S = FC.S = {};

  // ---------- buyer needs and construction types ----------
  // Buyers choose by what they need; the catalogue is organised by how it is built. These map one to the other.
  S.USES = [
    { key: 'homes', label: 'Homes & Cabins', sector: 'Residential', blurb: 'Family homes, guest cabins, A-frames and short-stay retreats.',
      cats: ['container-homes', 'cabin-1bed', 'cabin-2bed', 'cabin-3bed', 'cabin-studio', 'cabin-veranda', 'cabin-eco', 'cabin-pods', 'aframe-25', 'aframe-40', 'aframe-50', 'aframe-60', 'aframe-80', 'aframe-combos', 'aframe-pods', 'aframe-clusters'] },
    { key: 'offices', label: 'Offices & Site Facilities', sector: 'Commercial', blurb: 'Site and sales offices, ablutions, clinics, staff housing and storage.',
      cats: ['container-offices', 'container-ablutions', 'container-clinics', 'container-site-camps', 'container-schools', 'container-storage', 'container-dry', 'container-reefers', 'cabin-bunkhouse'] },
    { key: 'retail', label: 'Cafés & Retail', sector: 'Commercial', blurb: 'Container cafés, kitchens, kiosks, shops and showrooms.',
      cats: ['container-kitchens', 'container-kiosks', 'container-retail', 'steel-showrooms'] },
    { key: 'steel', label: 'Steel Buildings', sector: 'Commercial', blurb: 'Warehouses, trusses, mezzanines, canopies, stairs and tanks.',
      cats: ['steel-warehouses', 'steel-trusses', 'steel-mezzanines', 'steel-stairs', 'steel-canopies', 'steel-tanks'] },
  ];
  S.TYPES = [{ key: 'containers', label: 'Container' }, { key: 'aframes', label: 'A-frame' }, { key: 'cabins', label: 'Timber cabin' }, { key: 'steel', label: 'Steel frame' }];
  // the four Firmcop Spaces brands; their pages and words live in api/_brands.js, this is what the menus need
  S.BRANDS = [
    { key: 'containers', path: '/containers', short: 'Containers', name: 'Container Sales & Fabrication', tag: 'Containers', sub: 'Sales, homes, offices, cafés' },
    { key: 'aframes', path: '/a-frames', short: 'A-Frames', name: 'A-Frames', tag: 'A-Frames', sub: 'Getaways, family homes, lodges' },
    { key: 'cabins', path: '/pods-cabins', short: 'Pods & Cabins', name: 'Pods & Cabins', tag: 'Pods & Cabins', sub: 'Pods, garden offices, rental cabins' },
    { key: 'steel', path: '/steel', short: 'Steel', name: 'Steel Structures', tag: 'Steel', sub: 'Warehouses, showrooms, canopies' },
  ];
  S.useOf = (catSlug) => (S.USES.find((u) => u.cats.includes(catSlug)) || {}).key || '';
  S.useLabel = (k) => (S.USES.find((u) => u.key === k) || {}).label || '';
  S.typeLabel = (k) => (S.TYPES.find((t) => t.key === k) || {}).label || '';

  // ---------- addresses ----------
  S.designUrl = (slug) => '/designs/' + encodeURIComponent(slug);
  S.projectUrl = (slug) => '/projects/' + encodeURIComponent(slug);
  S.quoteUrl = (o) => '/quote' + (o && o.design ? '?design=' + encodeURIComponent(o.design) : o && o.project ? '?project=' + encodeURIComponent(o.project) : o && o.brand ? '?brand=' + encodeURIComponent(o.brand) : '');
  S.designsUrl = (o) => { const u = new URLSearchParams(); if (o && o.use) u.set('use', o.use); if (o && o.type) u.set('type', o.type); const q = u.toString(); return '/designs' + (q ? '?' + q : ''); };
  S.projectsUrl = (o) => '/projects' + (o && o.use ? '?use=' + encodeURIComponent(o.use) : '');
  S.studioUrl = (designSlug) => '/3d-studio' + (designSlug ? '?design=' + encodeURIComponent(designSlug) : '');
  FC.link = Object.assign(FC.link || {}, { product: (p) => (p.kind === 'building' || p.kind === 'design') ? S.designUrl(p.slug) : '/atelier/' + encodeURIComponent(p.slug), work: (slug) => S.projectUrl(slug) });

  // ---------- images: say what they are ----------
  // what each design picture is, when staff set it (catalog_products.image_kinds, from New design from photos); else worked out from the address
  S.KINDS = {};
  S.imgKind = (u) => (S.KINDS[u] && S.KINDS[u].view) || (/-plan\.(jpe?g|png|webp)/i.test(u) ? 'plan' : /-inside\.(jpe?g|png|webp)/i.test(u) ? 'interior' : 'exterior');
  S.isAI = (u) => /\/library\/ai-photos\//.test(u || '');
  // full-screen photo viewer: items [{ u, alt, label }], opens at start; arrows, swipe, Esc, thumbnails
  S.lightbox = (items, start) => {
    items = (items || []).filter((x) => x && x.u); if (!items.length) return;
    let dlg = document.getElementById('lbx');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'lbx'; dlg.className = 'lbx'; dlg.setAttribute('aria-label', 'Photo viewer'); document.body.appendChild(dlg); }
    const one = items.length === 1;
    dlg.innerHTML = `<div class="lbx-stage"><img alt=""><span class="lbx-lab"></span></div>
      <button type="button" class="lbx-x" aria-label="Close">✕</button>${one ? '' : '<button type="button" class="lbx-pv" aria-label="Previous photo">‹</button><button type="button" class="lbx-nx" aria-label="Next photo">›</button>'}
      <div class="lbx-bar"><span class="lbx-cap"></span>${one ? '' : '<span class="lbx-cnt"></span>'}</div>
      ${one ? '' : `<div class="lbx-th" role="group" aria-label="Photos">${items.map((x, i) => `<button type="button" data-t="${i}" aria-label="Photo ${i + 1}" style="background-image:url('${FC.esc(FC.img(x.u, 160))}')"></button>`).join('')}</div>`}`;
    const img = dlg.querySelector('.lbx-stage img'), th = [...dlg.querySelectorAll('.lbx-th button')]; let i = 0;
    // as many pixels as the screen has (a Full HD screen gets 1920+), in 320 px steps so the CDN copies are shared
    const LW = Math.min(2500, Math.max(1280, Math.ceil(Math.max(screen.width, screen.height) * Math.min(2, window.devicePixelRatio || 1) / 320) * 320));
    const show = (n) => { i = (n + items.length) % items.length; const x = items[i];
      img.src = FC.img(x.u, LW); img.alt = x.alt || ''; dlg.querySelector('.lbx-lab').textContent = x.label || ''; dlg.querySelector('.lbx-lab').hidden = !x.label;
      dlg.querySelector('.lbx-cap').textContent = x.alt || ''; const c = dlg.querySelector('.lbx-cnt'); if (c) c.textContent = (i + 1) + ' / ' + items.length;
      th.forEach((b, k) => b.setAttribute('aria-current', k === i));
      if (items.length > 1) { const p = new Image(); p.src = FC.img(items[(i + 1) % items.length].u, LW); } };
    dlg.onclick = (e) => { if (e.target.closest('.lbx-x') || e.target === dlg || e.target.classList.contains('lbx-stage')) return dlg.close();
      if (e.target.closest('.lbx-nx')) return show(i + 1); if (e.target.closest('.lbx-pv')) return show(i - 1);
      const t = e.target.closest('[data-t]'); if (t) show(+t.dataset.t); };
    dlg.onkeydown = (e) => { if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1); };
    let sx = null; const st = dlg.querySelector('.lbx-stage');
    st.ontouchstart = (e) => { sx = e.touches[0].clientX; }; st.ontouchend = (e) => { if (sx === null) return; const d = e.changedTouches[0].clientX - sx; if (Math.abs(d) > 40) show(i + (d < 0 ? 1 : -1)); sx = null; };
    dlg.addEventListener('close', () => { document.documentElement.style.overflow = ''; }, { once: true });
    show(start || 0); document.documentElement.style.overflow = 'hidden'; dlg.showModal(); dlg.querySelector('.lbx-x').focus();
  };
  // ---------- clients: "Trusted by" logo strip ----------
  // Fills every [data-fc-clients] element: "" shows every client on the website, a brand key ("steel") only those tagged with it.
  // Only clients staff switched on after confirming permission are readable (database rule). Logos are never watermarked.
  const clientLogo = (u) => { const pre = ((window.FC_SUPA || {}).url || '') + '/storage/v1/object/public/';
    return u && u.indexOf(pre) === 0 && !/\.svg(\?|$)/i.test(u) ? u.replace('/object/public/', '/render/image/public/') + '?width=320&resize=contain&quality=80' : u; };
  const clientHref = (c) => !c.link ? '' : /^https:\/\//.test(c.link) ? c.link : S.projectUrl(c.link);
  let clientsP = null;
  S.clientsFill = function () {
    const els = [...document.querySelectorAll('[data-fc-clients]')]; if (!els.length) return;
    clientsP = clientsP || FC.rest('site_clients?select=name,place,logo_url,link,tags&order=sort.asc,name.asc').catch(() => []);
    clientsP.then((all) => els.forEach((el) => {
      const tag = el.getAttribute('data-fc-clients'), list = (all || []).filter((c) => !tag || (c.tags || []).includes(tag));
      if (!list.length) { el.hidden = true; return; }
      const side = el.getAttribute('data-variant') === 'side';
      const item = (c, dup) => { const href = clientHref(c), ext = /^https:/.test(href);
        const inner = c.logo_url ? `<img src="${esc(clientLogo(c.logo_url))}" alt="${dup ? '' : esc(c.name)}" loading="lazy" decoding="async">` : `<span class="tname"><b>${esc(c.name)}</b>${c.place ? `<small>${esc(c.place)}</small>` : ''}</span>`;
        return `<li${dup ? ' aria-hidden="true"' : ''}>${href ? `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}${dup ? ' tabindex="-1"' : ''} title="${esc(c.name)}">${inner}</a>` : inner}</li>`; };
      const still = side || list.length < 5 || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      el.classList.add('trust'); if (side) el.classList.add('side');
      el.innerHTML = `<div class="${side ? '' : 'wrap'}"><p class="trust-h">${side ? 'Some of our clients' : 'Trusted by'}</p><div class="trust-vp${still ? '' : ' run'}"${still ? '' : ` style="--dur:${Math.max(20, list.length * 4)}s"`}>
        <ul class="trust-row" aria-label="Our clients">${list.map((c) => item(c)).join('')}${still ? '' : list.map((c) => item(c, true)).join('')}</ul></div></div>`;
      el.hidden = false;
    }));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => S.clientsFill()); else S.clientsFill();
  S.imgLabel = (u, realPhotos) => realPhotos ? 'Photo' : S.KINDS[u] && S.KINDS[u].label ? S.KINDS[u].label : /unsplash\.com/.test(u) ? 'Stock photo' : S.isAI(u) ? 'AI illustration' : S.imgKind(u) === 'plan' ? 'Floor plan' : '3D render';
  S.pic = (u, w, alt, opts) => {
    opts = opts || {};
    if (!u) return '<span class="noimg" aria-hidden="true"></span>';
    const src = FC.img(u, w), src2 = FC.img(u, Math.min(w * 2, 2400));
    return `<img src="${esc(src)}" srcset="${esc(src)} ${w}w, ${esc(src2)} ${Math.min(w * 2, 2400)}w" sizes="${esc(opts.sizes || '(max-width:700px) 100vw, 33vw')}" alt="${esc(alt || '')}" ${opts.eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${opts.style ? ` style="${opts.style}"` : ''}>`;
  };

  // ---------- design data: catalogue rows + sizes and rooms from the 3D engine ----------
  const loadScript = (src) => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  let enginePromise = null;
  S.engine = function () {
    if (enginePromise) return enginePromise;
    enginePromise = loadScript('af-engine.js').catch(() => {}).then(() => loadScript('ds-core.js'))
      .then(() => FC.rpc('ds_package').catch(() => fetch('ds-package.json').then((r) => r.json())))
      .then((pkg) => { window.DS.applyPackage(pkg); return pkg; }).catch(() => null);
    return enginePromise;
  };
  S.factsFor = function (pkg, designSlug) {
    if (!pkg || !designSlug || !window.DS) return null;
    const d = (pkg.designs || []).find((x) => x.slug === designSlug); if (!d || !d.layout) return null;
    try {
      const P = d.layout, G = DS.grid(P), R = DS.roomInfo(P, G), pr = DS.PR(P);
      const area = Math.round(R.reduce((a, r) => a + r.area, 0) * 10) / 10;
      return { L: pr.L ? Math.round(pr.L * 100) / 100 : null, W: pr.W ? Math.round(pr.W * 100) / 100 : null, area: area || null,
        beds: R.filter((r) => r.type === 'bed').length, baths: R.filter((r) => r.type === 'bath').length, system: d.system };
    } catch (e) { return null; }
  };
  S.factsText = (f) => {
    if (!f) return [];
    const out = [];
    if (f.area) out.push(f.area + ' m² inside');
    if (f.L && f.W) out.push(f.L.toFixed(1) + ' × ' + f.W.toFixed(1) + ' m footprint');
    if (f.beds) out.push(f.beds + (f.beds === 1 ? ' bedroom' : ' bedrooms')); else if (f.area && f.system !== 'steel') out.push('Studio layout');
    if (f.baths) out.push(f.baths + (f.baths === 1 ? ' bathroom' : ' bathrooms'));
    return out;
  };
  const PROD_COLS = 'id,slug,name,kind,category_id,summary,description,features,cover_url,images,image_kinds,design_slug,featured,sort,lead_time_weeks,unit,price_from_kes,price_scope,price_approved_at';
  let designsPromise = null;
  S.designs = function () {
    if (designsPromise) return designsPromise;
    designsPromise = Promise.all([FC.cats('collection'), FC.rest('catalog_products?select=' + PROD_COLS + '&published=eq.true&kind=in.(building,design)&order=sort.asc,name.asc'), S.engine()])
      .then(([cats, rows, pkg]) => rows.map((p) => S.shapeDesign(p, cats, pkg)));
    return designsPromise;
  };
  S.priceText = (d) => d && d.price ? 'From KES ' + FC.fmt(d.price) : '';
  S.shapeDesign = function (p, cats, pkg) {
    const cat = cats.find((c) => c.id === p.category_id) || null; let root = cat, n = 0;
    while (root && root.parent_id && n++ < 6) root = cats.find((c) => c.id === root.parent_id);
    Object.assign(S.KINDS, p.image_kinds || {});
    const imgs = [p.cover_url].concat(p.images || []).filter((u, i, a) => u && a.indexOf(u) === i);
    const rankImg = (u) => (S.isAI(u) ? 1 : 0) + (/unsplash\.com/.test(u) ? 2 : 0);
    const ext = imgs.filter((u) => S.imgKind(u) === 'exterior').sort((a, b) => rankImg(a) - rankImg(b)), int = imgs.filter((u) => S.imgKind(u) === 'interior'), plan = imgs.filter((u) => S.imgKind(u) === 'plan');
    return Object.assign({}, p, { cat, catSlug: cat ? cat.slug : '', root: root ? root.slug : '', use: S.useOf(cat ? cat.slug : ''),
      imgs, ext, int, plan, cover: ext[0] || imgs[0] || '',
      // only the drawn 3D designs have a layout of their own; imported products point at stand-in layouts, so their sizes would be wrong
      facts: p.kind === 'design' ? S.factsFor(pkg, p.design_slug) : null,
      // a starting price shows only once an admin has approved it, always with what it covers
      price: p.price_approved_at && Number(p.price_from_kes) > 0 ? Number(p.price_from_kes) : null });
  };

  // ---------- projects: completed work, kept apart from concepts ----------
  S.isConcept = (w) => /^concept-/.test(w.slug) || /concept/i.test(w.title || '');
  S.projectUse = (w) => { const t = ((w.title || '') + ' ' + (w.type || '') + ' ' + (w.brief || '')).toLowerCase();
    return /office|ablution|clinic|site|bunk|camp|school|storage|washroom/.test(t) ? 'offices' : /caf[eé]|restaurant|kiosk|shop|retail|mall|kitchen|showroom/.test(t) ? 'retail' : /warehouse|steel|truss|tank|mezzanine/.test(t) ? 'steel' : 'homes'; };
  S.projectTitle = (w) => String(w.title || '').replace(/\s*·\s*Concept$/i, '').replace(/(\d)\s*FT\b/g, '$1 ft');
  let projectsPromise = null;
  S.projects = function () {
    if (projectsPromise) return projectsPromise;
    projectsPromise = FC.rest('works?select=slug,title,type,location,brief,story,outcome,images,design_slug,product_slugs,created_at&published=eq.true&order=created_at.desc')
      .then((rows) => rows.map((w) => Object.assign(w, { concept: S.isConcept(w), use: S.projectUse(w), name: S.projectTitle(w), cover: (w.images || [])[0] || '' })));
    return projectsPromise;
  };

  // ---------- cards ----------
  S.designCard = (d, opts) => {
    const facts = S.factsText(d.facts).slice(0, 3);
    return `<a class="dcard" href="${S.designUrl(d.slug)}">
      <div class="ph">${S.pic(d.cover, 640, '', { sizes: '(max-width:700px) 100vw, 400px', eager: opts && opts.eager })}${d.cover ? `<span class="badge">${esc(S.imgLabel(d.cover))}</span>` : ''}</div>
      <div class="bd"><span class="use">${esc(S.useLabel(d.use) || (d.cat ? d.cat.name : ''))}${d.root ? ' · ' + esc(S.typeLabel(d.root)) : ''}</span>
        <h3>${esc(d.name)}</h3>
        ${facts.length ? `<ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : d.summary ? `<p class="facts">${esc(d.summary)}</p>` : ''}
        <div class="foot">${d.price ? `<span class="est"><b>From KES ${FC.fmt(d.price)}</b></span>` : '<span class="est">Request a project estimate</span>'}<span class="go" aria-hidden="true">View design →</span></div></div></a>`;
  };
  S.projectCard = (w) => `<a class="dcard" href="${S.projectUrl(w.slug)}">
      <div class="ph">${S.pic(w.cover, 640, '', { sizes: '(max-width:700px) 100vw, 400px' })}<span class="badge${w.concept ? '' : ' real'}">${w.concept ? 'Concept · ' + S.imgLabel(w.cover) : 'Completed'}</span></div>
      <div class="bd"><span class="use">${esc(S.useLabel(w.use))}${w.location ? ' · ' + esc(w.location) : ''}</span><h3>${esc(w.name)}</h3>
        ${w.story || w.brief ? `<p class="facts">${esc(String(w.brief || w.story).slice(0, 150))}${String(w.brief || w.story).length > 150 ? '…' : ''}</p>` : ''}
        <div class="foot"><span>${w.concept ? 'Concept design' : 'Built by Firmcop'}</span><span class="go" aria-hidden="true">${w.concept ? 'View concept' : 'View project'} →</span></div></div></a>`;

  // ---------- header ----------
  const chev = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  const ACTIVE = { 'collection.html': 'designs', 'designs': 'designs', 'product.html': 'designs', '3d-studio.html': 'designs', 'Projects.dc.html': 'projects', 'projects': 'projects', 'work.html': 'projects', 'solutions': 'solutions', 'how': 'how', 'quote': 'quote', 'atelier.html': 'materials', '/atelier': 'materials', '/blog': 'blog', '/invest': 'invest', 'home': 'home' };
  FC.header = function (el, active) {
    if (!el) return;
    const a = ACTIVE[active] || active || '';
    const cur = (k) => a === k ? ' aria-current="page"' : '';
    const brand = S.BRANDS.find((b) => 'b-' + b.key === a); // on a brand page the logo carries that brand's name
    el.className = 'fc-head'; el.setAttribute('role', 'banner');
    const util = document.createElement('div'); util.className = 'fc-util';
    util.innerHTML = `<div class="in"><span class="sp"></span><a href="/solutions"${cur('solutions')}>Solutions</a><a href="/how-we-build"${cur('how')}>How We Build</a><a href="/faq"${cur('faq')}>FAQ</a><a href="/invest"${cur('invest')}>Invest</a><a href="/atelier"${cur('materials')}>Materials</a><a href="/blog"${cur('blog')}>Blog</a><a href="/my-builds">My Builds</a><a href="#" data-fc-wa>WhatsApp ${esc(FC.settings.contact_phone || '')}</a></div>`;
    if (!document.querySelector('.fc-util')) el.parentNode.insertBefore(util, el);
    if (!document.querySelector('.skip')) { const sk = document.createElement('a'); sk.className = 'skip'; sk.href = '#main'; sk.textContent = 'Skip to content'; document.body.insertBefore(sk, document.body.firstChild); }
    el.innerHTML = `<div class="bar">
      <a class="brand" href="/" aria-label="Firmcop Spaces home"><img class="ic" src="/brand/firmcop-icon.png" alt="" width="34" height="41"><span class="wm"><b>FIRMCOP</b><small>${esc(brand ? brand.tag : 'Spaces')}</small></span></a>
      <nav class="main" aria-label="Main">
        ${S.BRANDS.map((b) => `<a href="${b.path}"${cur('b-' + b.key)}>${esc(b.short)}</a>`).join('')}
        <span class="sep" aria-hidden="true"></span>
        <div class="dd${a === 'designs' ? ' on' : ''}"><button type="button" aria-expanded="false" aria-controls="dd-designs">Designs ${chev}</button>
          <div class="menu" id="dd-designs">
            <a href="/designs"${cur('designs')}>All designs<small>Browse every model</small></a>
            ${S.USES.map((u) => `<a href="${S.designsUrl({ use: u.key })}">${esc(u.label)}<small>${esc(u.sector)}</small></a>`).join('')}
            <hr><a href="/catalogues"${cur('catalogues')}>Catalogues (PDF)<small>Download one for your kind of building</small></a><a href="/3d-studio">3D Studio<small>Change a layout and see it in 3D</small></a></div></div>
        <a href="/projects"${cur('projects')}>Projects</a>
      </nav>
      <div class="acts"><a class="btn" href="/quote">Get a Quote</a>
        <button type="button" class="burger" aria-expanded="false" aria-controls="fc-mob" aria-label="Menu"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" stroke-width="2"/></svg></button></div>
    </div>
    <nav class="fc-mob" id="fc-mob" aria-label="Mobile" hidden>
      <p class="mlab">Our brands</p><div class="mbrands">${S.BRANDS.map((b, i) => `<a href="${b.path}"${cur('b-' + b.key)}><span>0${i + 1}</span> ${esc(b.short)}</a>`).join('')}</div>
      <a href="/designs">Designs</a>${S.USES.map((u) => `<a class="sub" href="${S.designsUrl({ use: u.key })}">${esc(u.label)}</a>`).join('')}<a class="sub" href="/catalogues">Catalogues (PDF)</a><a class="sub" href="/3d-studio">3D Studio</a>
      <a href="/projects">Projects</a><a href="/solutions">Solutions</a><a href="/how-we-build">How We Build</a><a href="/faq">FAQ</a><a href="/quote">Get a Quote</a>
      <div class="small"><a href="/my-builds">My Builds</a><a href="/invest">Invest</a><a href="/atelier">Materials</a><a href="/blog">Blog</a><a href="#" data-fc-wa>WhatsApp us</a></div></nav>`;
    const dd = el.querySelector('.dd'), btn = dd.querySelector('button'), menu = dd.querySelector('.menu');
    const setOpen = (on) => { btn.setAttribute('aria-expanded', on); menu.classList.toggle('open', on); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(btn.getAttribute('aria-expanded') !== 'true'); });
    dd.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setOpen(false); btn.focus(); } });
    dd.addEventListener('focusout', (e) => { if (!dd.contains(e.relatedTarget)) setOpen(false); });
    document.addEventListener('click', (e) => { if (!dd.contains(e.target)) setOpen(false); });
    const burger = el.querySelector('.burger'), mob = el.querySelector('.fc-mob');
    burger.addEventListener('click', () => { const on = burger.getAttribute('aria-expanded') !== 'true'; burger.setAttribute('aria-expanded', on); mob.hidden = !on; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mob.hidden) { burger.setAttribute('aria-expanded', 'false'); mob.hidden = true; burger.focus(); } });
  };

  (function icons() { // brand icon in the browser tab and on phone home screens
    if (document.querySelector('link[rel="icon"]')) return;
    [['icon', '/brand/icon-32.png', '32x32'], ['icon', '/brand/icon-48.png', '48x48'], ['apple-touch-icon', '/brand/icon-180.png', '180x180']].forEach(([rel, href, sizes]) => { const l = document.createElement('link'); l.rel = rel; l.href = href; l.sizes = sizes; l.type = 'image/png'; document.head.appendChild(l); });
    if (!document.querySelector('meta[name="theme-color"]')) { const m = document.createElement('meta'); m.name = 'theme-color'; m.content = '#181A1D'; document.head.appendChild(m); }
  })();
  // ---------- where visitors came from ----------
  // The first tagged or outside visit in a browser tab is remembered for that tab and sent with any form,
  // so a lead shows which platform and post it came from (leads.channel is worked out on the server).
  const SRC_KEY = 'fc_src';
  (function remember() {
    try {
      const q = new URLSearchParams(location.search), utm = {};
      ['source', 'medium', 'campaign', 'content', 'term'].forEach((k) => { const v = q.get('utm_' + k); if (v) utm[k] = v.slice(0, 120); });
      let ref = '';
      try { const r = document.referrer && new URL(document.referrer); if (r && r.host !== location.host) ref = r.origin + r.pathname.slice(0, 80); } catch (e) {}
      if (!Object.keys(utm).length && !ref) return;
      const had = JSON.parse(sessionStorage.getItem(SRC_KEY) || 'null');
      if (had && !Object.keys(utm).length) return; // keep the first source unless a new tagged link arrives
      sessionStorage.setItem(SRC_KEY, JSON.stringify({ utm: Object.keys(utm).length ? utm : undefined, referrer: ref || undefined, landing: location.pathname.slice(0, 120) }));
    } catch (e) { /* storage blocked: the form still works, the source is just unknown */ }
  })();
  S.attribution = () => { try { return JSON.parse(sessionStorage.getItem(SRC_KEY) || 'null') || {}; } catch (e) { return {}; } };
  // every public form goes through these two functions: add the source to what they send
  const rpc0 = FC.rpc;
  FC.rpc = function (fn, args) {
    if ((fn === 'site_submit_lead' || fn === 'site_submit_quote_request') && args && typeof args === 'object') {
      const a = S.attribution();
      if (a.utm || a.referrer) args = Object.assign({}, args, { _context: Object.assign({}, args._context || {}, a, { referrer: a.referrer || (args._context || {}).referrer || null }) });
    }
    return rpc0.apply(this, [fn, args].concat([].slice.call(arguments, 2)));
  };

  // ---------- profile links and sharing ----------
  S.SOCIAL = [['social_facebook', 'Facebook'], ['social_instagram', 'Instagram'], ['social_tiktok', 'TikTok'], ['social_linkedin', 'LinkedIn'], ['social_youtube', 'YouTube'], ['social_pinterest', 'Pinterest'], ['google_business_url', 'Google']];
  S.socials = (st) => S.SOCIAL.map(([k, label]) => ({ k, label, url: String((st || {})[k] || '').trim() })).filter((x) => /^https:\/\/[^\s"'<>]+$/.test(x.url));
  const tag = (u, src) => u + (u.includes('?') ? '&' : '?') + 'utm_source=' + src + '&utm_medium=share';
  S.shareBar = (url, title) => {
    const full = new URL(url, location.origin).href;
    return `<div class="sharebar" role="group" aria-label="Share"><span class="lab">Share</span>
      <a class="btn line sm" href="https://wa.me/?text=${encodeURIComponent(title + ' ' + tag(full, 'whatsapp'))}" target="_blank" rel="noopener">WhatsApp</a>
      <a class="btn line sm" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(tag(full, 'facebook'))}" target="_blank" rel="noopener">Facebook</a>
      <button class="btn line sm" type="button" data-fc-copy="${esc(tag(full, 'copy'))}">Copy link</button><span class="copied" role="status" aria-live="polite"></span></div>`;
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fc-copy]'); if (!b) return;
    const v = b.getAttribute('data-fc-copy'), out = b.parentNode.querySelector('.copied');
    const ok = () => { if (out) { out.textContent = 'Link copied'; setTimeout(() => (out.textContent = ''), 2500); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(ok, () => { window.prompt('Copy this link', v); });
    else window.prompt('Copy this link', v);
  });

  // ---------- footer (pages that ask for the shared one) ----------
  function footer() {
    const m = document.querySelector('meta[name="fc-footer"]');
    if (!m || m.content !== 'auto' || window.top !== window || document.documentElement.hasAttribute('data-fc-admin')) return;
    const old = document.getElementById('fc-foot'); if (old) old.remove();
    const f = document.createElement('footer'); f.id = 'fc-foot'; f.className = 'fc-foot';
    const st = FC.settings;
    f.innerHTML = `<div class="news"><div><h2>Stock, new builds and offers</h2><p>About once a month. No spam; unsubscribe any time.</p></div>
      <form class="nf" novalidate><label class="vh" for="nf-e">Your email</label><input id="nf-e" name="email" type="email" autocomplete="email" placeholder="Your email" required>
        <input name="website" tabindex="-1" autocomplete="off" class="vh" aria-hidden="true"><button type="submit" class="btn">Subscribe</button><p class="nmsg" role="status" aria-live="polite"></p></form></div>
      <div class="in">
      <div><p class="brandline"><img class="ic" src="/brand/firmcop-icon.png" alt="" width="34" height="41"><span>FIRMCOP</span><i>SPACES</i></p><p style="margin:0 0 12px;max-width:340px">Modular buildings and steel structures, designed and fabricated in our Nairobi yard and installed across Kenya.</p>
        <p style="margin:0" data-f="addr">${esc(st.contact_address || '')}</p><p style="margin:6px 0 0"><a href="tel:${esc(String(st.contact_phone || '').replace(/\s/g, ''))}" data-f="tel">${esc(st.contact_phone || '')}</a><a href="mailto:${esc(st.contact_email || '')}" data-f="mail">${esc(st.contact_email || '')}</a></p></div>
      <div><h2>Brands</h2>${S.BRANDS.map((b) => `<a href="${b.path}">${esc(b.name)}</a>`).join('')}</div>
      <div><h2>Designs</h2><a href="/designs">All designs</a>${S.USES.map((u) => `<a href="${S.designsUrl({ use: u.key })}">${esc(u.label)}</a>`).join('')}<a href="/3d-studio">3D Studio</a></div>
      <div><h2>Company</h2><a href="/projects">Projects</a><a href="/how-we-build">How We Build</a><a href="/solutions">Solutions</a><a href="/faq">FAQ</a><a href="/blog">Blog</a><a href="/invest">Invest</a><a href="/atelier">Materials</a><a href="/catalogues">Catalogues</a><a href="/careers">Careers</a></div>
      <div><h2>Talk to us</h2><a href="/quote">Get a Quote</a><a href="#" data-fc-wa>WhatsApp us</a><a href="#" data-fc-lead="visit">Book a yard visit</a><a href="/my-builds">My Builds</a></div></div>
      <div class="base"><span>© ${new Date().getFullYear()} Firmcop${st.founded_year ? ' · Established ' + esc(st.founded_year) : ''}</span><span style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><span data-f="soc" style="display:contents"></span>${FC.staffLink('#B3B5B8')}</span></div>`;
    document.body.appendChild(f);
    // floating WhatsApp button on every page that has the shared footer; the message says which page they came from
    const oldWa = document.getElementById('fc-wa-fab'); if (oldWa) oldWa.remove();
    const wa = document.createElement('a'); wa.id = 'fc-wa-fab'; wa.className = 'fc-wa-fab'; wa.target = '_blank'; wa.rel = 'noopener';
    wa.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z"/></svg><span class="vh">WhatsApp us</span>';
    const waHref = () => { const n = String(FC.settings.whatsapp_number || FC.settings.contact_phone || '').replace(/\D/g, ''); const pg = location.pathname === '/' || /home\.html$/.test(location.pathname) ? '' : 'firmcop.com' + location.pathname;
      return 'https://wa.me/' + n + '?text=' + encodeURIComponent('Hello Firmcop, I found you on your website' + (pg ? '. I was looking at ' + pg : '') + '.'); };
    wa.href = waHref(); wa.setAttribute('aria-label', 'WhatsApp us'); document.body.appendChild(wa);
    FC.ready.then(() => { wa.href = waHref(); }).catch(() => {});
    f.querySelector('.nf').onsubmit = async (e) => {
      e.preventDefault(); const fm = e.target, msg = fm.querySelector('.nmsg'), b = fm.querySelector('button');
      if (fm.website.value) return;   // bots fill the hidden field
      const em = fm.email.value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { msg.textContent = 'Please check the email address.'; fm.email.focus(); return; }
      b.disabled = true; msg.textContent = 'Signing you up…';
      try { const r = await FC.subscribe(em, 'footer ' + location.pathname); msg.textContent = r && r.already ? 'You are already on the list. Thank you.' : 'Done. Check your inbox for a welcome email.'; fm.email.value = ''; }
      catch (ex) { msg.textContent = String(ex.message || ex).replace(/^\w+: /, ''); } finally { b.disabled = false; }
    };
    FC.ready.then((s) => {
      const q = (k) => f.querySelector(`[data-f="${k}"]`);
      if (s.contact_address) q('addr').textContent = s.contact_address;
      if (s.contact_phone) { q('tel').textContent = s.contact_phone; q('tel').href = 'tel:' + String(s.contact_phone).replace(/\s/g, ''); }
      if (s.contact_email) { q('mail').textContent = s.contact_email; q('mail').href = 'mailto:' + s.contact_email; }
      q('soc').innerHTML = S.socials(s).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener me">${esc(x.label)}</a>`).join('');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', footer); else footer();
})();
