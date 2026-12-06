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
  S.useOf = (catSlug) => (S.USES.find((u) => u.cats.includes(catSlug)) || {}).key || '';
  S.useLabel = (k) => (S.USES.find((u) => u.key === k) || {}).label || '';
  S.typeLabel = (k) => (S.TYPES.find((t) => t.key === k) || {}).label || '';

  // ---------- addresses ----------
  S.designUrl = (slug) => '/designs/' + encodeURIComponent(slug);
  S.projectUrl = (slug) => '/projects/' + encodeURIComponent(slug);
  S.quoteUrl = (o) => '/quote' + (o && o.design ? '?design=' + encodeURIComponent(o.design) : o && o.project ? '?project=' + encodeURIComponent(o.project) : '');
  S.designsUrl = (o) => { const u = new URLSearchParams(); if (o && o.use) u.set('use', o.use); if (o && o.type) u.set('type', o.type); const q = u.toString(); return '/designs' + (q ? '?' + q : ''); };
  S.projectsUrl = (o) => '/projects' + (o && o.use ? '?use=' + encodeURIComponent(o.use) : '');
  S.studioUrl = (designSlug) => '/3d-studio' + (designSlug ? '?design=' + encodeURIComponent(designSlug) : '');
  FC.link = Object.assign(FC.link || {}, { product: (p) => (p.kind === 'building' || p.kind === 'design') ? S.designUrl(p.slug) : '/atelier/' + encodeURIComponent(p.slug), work: (slug) => S.projectUrl(slug) });

  // ---------- images: say what they are ----------
  S.imgKind = (u) => /-plan\.(jpe?g|png|webp)/i.test(u) ? 'plan' : /-inside\.(jpe?g|png|webp)/i.test(u) ? 'interior' : 'exterior';
  S.isAI = (u) => /\/library\/ai-photos\//.test(u || '');
  S.imgLabel = (u, realPhotos) => realPhotos ? 'Photo' : /unsplash\.com/.test(u) ? 'Stock photo' : S.isAI(u) ? 'AI illustration' : S.imgKind(u) === 'plan' ? 'Floor plan' : '3D render';
  S.pic = (u, w, alt, opts) => {
    opts = opts || {};
    if (!u) return '<span class="noimg" aria-hidden="true"></span>';
    const src = FC.img(u, w), src2 = FC.img(u, Math.min(w * 2, 2000));
    return `<img src="${esc(src)}" srcset="${esc(src)} ${w}w, ${esc(src2)} ${Math.min(w * 2, 2000)}w" sizes="${esc(opts.sizes || '(max-width:700px) 100vw, 33vw')}" alt="${esc(alt || '')}" ${opts.eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${opts.style ? ` style="${opts.style}"` : ''}>`;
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
  const PROD_COLS = 'id,slug,name,kind,category_id,summary,description,features,cover_url,images,design_slug,featured,sort,lead_time_weeks,unit,price_mode,base_price';
  let designsPromise = null;
  S.designs = function () {
    if (designsPromise) return designsPromise;
    designsPromise = Promise.all([FC.cats('collection'), FC.rest('catalog_products?select=' + PROD_COLS + '&published=eq.true&kind=in.(building,design)&order=sort.asc,name.asc'), S.engine()])
      .then(([cats, rows, pkg]) => rows.map((p) => S.shapeDesign(p, cats, pkg)));
    return designsPromise;
  };
  S.shapeDesign = function (p, cats, pkg) {
    const cat = cats.find((c) => c.id === p.category_id) || null; let root = cat, n = 0;
    while (root && root.parent_id && n++ < 6) root = cats.find((c) => c.id === root.parent_id);
    const imgs = [p.cover_url].concat(p.images || []).filter((u, i, a) => u && a.indexOf(u) === i);
    const rankImg = (u) => (S.isAI(u) ? 1 : 0) + (/unsplash\.com/.test(u) ? 2 : 0);
    const ext = imgs.filter((u) => S.imgKind(u) === 'exterior').sort((a, b) => rankImg(a) - rankImg(b)), int = imgs.filter((u) => S.imgKind(u) === 'interior'), plan = imgs.filter((u) => S.imgKind(u) === 'plan');
    return Object.assign({}, p, { cat, catSlug: cat ? cat.slug : '', root: root ? root.slug : '', use: S.useOf(cat ? cat.slug : ''),
      imgs, ext, int, plan, cover: ext[0] || imgs[0] || '',
      // only the drawn 3D designs have a layout of their own; imported products point at stand-in layouts, so their sizes would be wrong
      facts: p.kind === 'design' ? S.factsFor(pkg, p.design_slug) : null });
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
        <div class="foot"><span class="est">Request a project estimate</span><span class="go" aria-hidden="true">View design →</span></div></div></a>`;
  };
  S.projectCard = (w) => `<a class="dcard" href="${S.projectUrl(w.slug)}">
      <div class="ph">${S.pic(w.cover, 640, '', { sizes: '(max-width:700px) 100vw, 400px' })}<span class="badge${w.concept ? '' : ' real'}">${w.concept ? 'Concept · render' : 'Completed'}</span></div>
      <div class="bd"><span class="use">${esc(S.useLabel(w.use))}${w.location ? ' · ' + esc(w.location) : ''}</span><h3>${esc(w.name)}</h3>
        ${w.story || w.brief ? `<p class="facts">${esc(String(w.brief || w.story).slice(0, 150))}${String(w.brief || w.story).length > 150 ? '…' : ''}</p>` : ''}
        <div class="foot"><span>${w.concept ? 'Concept design' : 'Built by Firmcop'}</span><span class="go" aria-hidden="true">${w.concept ? 'View concept' : 'View project'} →</span></div></div></a>`;

  // ---------- header ----------
  const chev = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  const ACTIVE = { 'collection.html': 'designs', 'designs': 'designs', 'product.html': 'designs', '3d-studio.html': 'designs', 'Projects.dc.html': 'projects', 'projects': 'projects', 'work.html': 'projects', 'solutions': 'solutions', 'how': 'how', 'quote': 'quote', 'atelier.html': 'materials', '/blog': 'blog', '/invest': 'invest', 'home': 'home' };
  FC.header = function (el, active) {
    if (!el) return;
    const a = ACTIVE[active] || active || '';
    const cur = (k) => a === k ? ' aria-current="page"' : '';
    el.className = 'fc-head'; el.setAttribute('role', 'banner');
    const util = document.createElement('div'); util.className = 'fc-util';
    util.innerHTML = `<div class="in"><span class="sp"></span><a href="/invest"${cur('invest')}>Invest</a><a href="/atelier"${cur('materials')}>Materials</a><a href="/blog"${cur('blog')}>Blog</a><a href="/my-builds">My Builds</a><a href="#" data-fc-wa>WhatsApp ${esc(FC.settings.contact_phone || '')}</a></div>`;
    if (!document.querySelector('.fc-util')) el.parentNode.insertBefore(util, el);
    if (!document.querySelector('.skip')) { const sk = document.createElement('a'); sk.className = 'skip'; sk.href = '#main'; sk.textContent = 'Skip to content'; document.body.insertBefore(sk, document.body.firstChild); }
    el.innerHTML = `<div class="bar">
      <a class="brand" href="/" aria-label="Firmcop home"><b>FIRMCOP</b><small>Modular &amp; Steel · Kenya</small></a>
      <nav class="main" aria-label="Main">
        <a href="/solutions"${cur('solutions')}>Solutions</a>
        <div class="dd${a === 'designs' ? ' on' : ''}"><button type="button" aria-expanded="false" aria-controls="dd-designs">Designs ${chev}</button>
          <div class="menu" id="dd-designs">
            <a href="/designs"${cur('designs')}>All designs<small>Browse every model</small></a>
            ${S.USES.map((u) => `<a href="${S.designsUrl({ use: u.key })}">${esc(u.label)}<small>${esc(u.sector)}</small></a>`).join('')}
            <hr><a href="/3d-studio">3D Studio<small>Change a layout and see it in 3D</small></a></div></div>
        <a href="/projects"${cur('projects')}>Projects</a>
        <a href="/how-we-build"${cur('how')}>How We Build</a>
      </nav>
      <div class="acts"><a class="btn" href="/quote">Get a Quote</a>
        <button type="button" class="burger" aria-expanded="false" aria-controls="fc-mob" aria-label="Menu"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" stroke-width="2"/></svg></button></div>
    </div>
    <nav class="fc-mob" id="fc-mob" aria-label="Mobile" hidden>
      <a href="/solutions">Solutions</a><a href="/designs">Designs</a>${S.USES.map((u) => `<a class="sub" href="${S.designsUrl({ use: u.key })}">${esc(u.label)}</a>`).join('')}<a class="sub" href="/3d-studio">3D Studio</a>
      <a href="/projects">Projects</a><a href="/how-we-build">How We Build</a><a href="/quote">Get a Quote</a>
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

  // ---------- footer (pages that ask for the shared one) ----------
  function footer() {
    const m = document.querySelector('meta[name="fc-footer"]');
    if (!m || m.content !== 'auto' || window.top !== window || document.documentElement.hasAttribute('data-fc-admin')) return;
    const old = document.getElementById('fc-foot'); if (old) old.remove();
    const f = document.createElement('footer'); f.id = 'fc-foot'; f.className = 'fc-foot';
    const st = FC.settings;
    f.innerHTML = `<div class="in">
      <div><p class="brandline">FIRMCOP</p><p style="margin:0 0 12px;max-width:340px">Modular buildings and steel structures, designed and fabricated in our Nairobi yard and installed across Kenya.</p>
        <p style="margin:0" data-f="addr">${esc(st.contact_address || '')}</p><p style="margin:6px 0 0"><a href="tel:${esc(String(st.contact_phone || '').replace(/\s/g, ''))}" data-f="tel">${esc(st.contact_phone || '')}</a><a href="mailto:${esc(st.contact_email || '')}" data-f="mail">${esc(st.contact_email || '')}</a></p></div>
      <div><h2>Designs</h2><a href="/designs">All designs</a>${S.USES.map((u) => `<a href="${S.designsUrl({ use: u.key })}">${esc(u.label)}</a>`).join('')}<a href="/3d-studio">3D Studio</a></div>
      <div><h2>Company</h2><a href="/projects">Projects</a><a href="/how-we-build">How We Build</a><a href="/solutions">Solutions</a><a href="/blog">Blog</a><a href="/invest">Invest</a><a href="/atelier">Materials</a></div>
      <div><h2>Talk to us</h2><a href="/quote">Get a Quote</a><a href="#" data-fc-wa>WhatsApp us</a><a href="#" data-fc-lead="visit">Book a yard visit</a><a href="/my-builds">My Builds</a></div></div>
      <div class="base"><span>© ${new Date().getFullYear()} Firmcop${st.founded_year ? ' · Established ' + esc(st.founded_year) : ''}</span><span style="display:flex;gap:14px;align-items:center">${FC.staffLink('#BDB8B0')}</span></div>`;
    document.body.appendChild(f);
    FC.ready.then((s) => {
      const q = (k) => f.querySelector(`[data-f="${k}"]`);
      if (s.contact_address) q('addr').textContent = s.contact_address;
      if (s.contact_phone) { q('tel').textContent = s.contact_phone; q('tel').href = 'tel:' + String(s.contact_phone).replace(/\s/g, ''); }
      if (s.contact_email) { q('mail').textContent = s.contact_email; q('mail').href = 'mailto:' + s.contact_email; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', footer); else footer();
})();
