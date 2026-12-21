#!/usr/bin/env python3
"""Sales-site overlay: puts the Firmcop sales pages on top of a built Studio folder.

Run after build_site.py (it calls this at the end):  python3 site-sales/overlay.py <studio dir>
Safe to run twice. Every patch must match exactly once (or already be applied), so a changed
upstream file fails loudly instead of silently shipping a half-patched site.
"""
import json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'studio'))

PAGES = ['3d-studio.html', 'home.html', 'designs.html', 'design.html', 'projects.html', 'project.html', 'quote.html', 'how-we-build.html', 'faq.html', 'solutions.html', 'links.html', 'brand.html', 'invoice.html', 'unsubscribe.html', 'careers.html', 'catalogues.html']
ASSETS = ['fc-sales.css', 'fc-sales.js']
for f in PAGES + ASSETS:
    shutil.copy(os.path.join(HERE, f), os.path.join(OUT, f))
os.makedirs(os.path.join(OUT, 'api'), exist_ok=True)
for _f in ['sales-page.js', '_brands.js', 'brochure.js', 'catalogue.js', 'logo.js']: shutil.copy(os.path.join(HERE, 'api', _f), os.path.join(OUT, 'api', _f))
os.makedirs(os.path.join(OUT, 'brand'), exist_ok=True)  # Firmcop Spaces logo and icons
for _f in os.listdir(os.path.join(HERE, 'brand')): shutil.copy(os.path.join(HERE, 'brand', _f), os.path.join(OUT, 'brand', _f))


def patch(fn, pairs):
    fp = os.path.join(OUT, fn)
    t = open(fp, encoding='utf-8').read()
    for a, b in pairs:
        if b in t:
            continue  # already applied
        n = t.count(a)
        if n != 1:
            raise SystemExit(f'overlay: {fn}: expected 1 match, found {n}: {a[:70]!r}')
        t = t.replace(a, b)
    open(fp, 'w', encoding='utf-8').write(t)


# existing pages that use the shared header get the sales header, palette and footer
patch('atelier.html', [('<div class="sec" id="body"><div class="grid">', '<div class="sec" id="body"><!--SSR--><div class="grid">'),
                       ("scope: 'atelier', page: 'atelier.html',", "scope: 'atelier', page: '/atelier',"),
                       # the browser keeps the titles the server wrote (api/sales-page.js atelier())
                       ("if (ATL) { document.title = 'Materials · Firmcop';", "if (ATL) { if (!window.FC_ROUTE || window.FC_ROUTE.kind !== 'atelier') document.title = 'Materials, fittings and furniture · Firmcop Kenya';"),
                       ("    document.title = c.name + ' · Firmcop';", "    document.title = c.name + (ATL ? ' · Materials' : '') + ' · Firmcop';")])
for fn in ['atelier.html', 'blog.html', 'invest.html', 'product.html', 'work.html', '404.html', 'collection.html']:
    patch(fn, [('<link rel="stylesheet" href="fc-pages.css">', '<link rel="stylesheet" href="fc-pages.css">\n<link rel="stylesheet" href="fc-sales.css">'),
               ('<script src="fc-site.js"></script>', '<script src="fc-site.js"></script>\n<script src="fc-sales.js"></script>')])

# routes
vp = os.path.join(OUT, 'vercel.json')
v = json.load(open(vp))
BRAND_PAGES = {'/containers': 'containers', '/a-frames': 'aframes', '/pods-cabins': 'cabins', '/steel': 'steel'}  # see api/_brands.js
STATIC = {'/': 'home', '/designs': 'designs', '/projects': 'projects', '/quote': 'quote', '/how-we-build': 'how-we-build', '/faq': 'faq', '/solutions': 'solutions', '/links': 'links'}
new_rw = [{'source': p, 'destination': f'/api/sales-page?kind=static&slug={s}'} for p, s in STATIC.items()] + [
    {'source': '/designs/:slug', 'destination': '/api/sales-page?kind=design&slug=:slug'},
    {'source': '/atelier', 'destination': '/api/sales-page?kind=atelier'},  # Materials: server-written title, heading and item list per ?c= category
] + [{'source': p, 'destination': f'/api/sales-page?kind=brand&slug={k}'} for p, k in BRAND_PAGES.items()] + [
    {'source': '/projects/:slug', 'destination': '/api/sales-page?kind=project&slug=:slug'},
    {'source': '/invoice/:token', 'destination': '/invoice.html'},  # proforma invoices for containers for sale (private links)
    {'source': '/unsubscribe', 'destination': '/unsubscribe.html'},  # link in every email
    {'source': '/careers', 'destination': '/careers.html'},
    {'source': '/careers/:slug', 'destination': '/careers.html'},
    {'source': '/catalogues', 'destination': '/catalogues.html'},
    {'source': '/catalogues/:file', 'destination': 'https://llzifrmwczpejiagqltx.supabase.co/storage/v1/object/public/media/catalogues/:file'},  # PDFs built by /api/catalogue
]
drop = {'/', '/collection', '/collection/:slug', '/works', '/works/:slug'} | {r['source'] for r in new_rw}
v['rewrites'] = new_rw + [r for r in v['rewrites'] if r['source'] not in drop]
new_rd = [
    ('/Main.dc.html', '/', True), ('/home.html', '/', True),
    ('/collection', '/designs', True), ('/collection.html', '/designs', True), ('/collection/:slug', '/designs/:slug', True), ('/Catalog.dc.html', '/designs', True),
    ('/DesignDetail.dc.html', '/designs/design-container-one-bed-40', True), ('/design.html', '/designs', True), ('/product.html', '/designs', False),
    ('/works', '/projects', True), ('/works/:slug', '/projects/:slug', True), ('/Projects.dc.html', '/projects', True), ('/work.html', '/projects', True),
    ('/projects.html', '/projects', True), ('/project.html', '/projects', True), ('/designs.html', '/designs', True),
    ('/quote.html', '/quote', True), ('/how-we-build.html', '/how-we-build', True), ('/faq.html', '/faq', True), ('/faqs', '/faq', True), ('/solutions.html', '/solutions', True), ('/links.html', '/links', True),
    ('/how', '/how-we-build', True), ('/Store.dc.html', '/atelier', False), ('/Team.dc.html', '/how-we-build', False), ('/brand.html', '/', True), ('/aframes', '/a-frames', True), ('/a-frame', '/a-frames', True), ('/cabins', '/pods-cabins', True), ('/pods', '/pods-cabins', True), ('/steel-structures', '/steel', True), ('/container', '/containers', True), ('/get-a-quote', '/quote', True), ('/materials', '/atelier', False), ('/atelier.html', '/atelier', True),
]
new_rd += [('/3d-studio.html', '/3d-studio', True), ('/careers.html', '/careers', True), ('/catalogues.html', '/catalogues', True), ('/invest.html', '/invest', True)]  # one address per page (Search Console duplicates)
src = {r[0] for r in new_rd}
v['redirects'] = [{'source': a, 'destination': b, 'permanent': p} for a, b, p in new_rd] + [r for r in v.get('redirects', []) if r['source'] not in src]
for _r in v['redirects']:  # no redirect chains: old addresses go straight to the clean ones
    _r['destination'] = {'/3d-studio.html': '/3d-studio', '/atelier.html': '/atelier'}.get(_r['destination'], _r['destination'])
v.setdefault('functions', {})['api/sales-page.js'] = {'includeFiles': '{home,designs,design,projects,project,quote,how-we-build,faq,solutions,links,brand,atelier,404}.html'}
open(vp, 'w').write(json.dumps(v, indent=2) + '\n')

# the sitemap lists the new addresses
patch('api/sitemap.js', [
    ("[['/', '1.0'], ['/containers', '0.9'], ['/a-frames', '0.9'], ['/pods-cabins', '0.9'], ['/steel', '0.9'], ['/designs', '0.9'], ['/projects', '0.9'], ['/solutions', '0.8'], ['/how-we-build', '0.8'], ['/quote', '0.8'], ['/atelier', '0.7'], ['/3d-studio', '0.7'], ['/blog', '0.7'], ['/invest', '0.6']]",
     "[['/', '1.0'], ['/containers', '0.9'], ['/a-frames', '0.9'], ['/pods-cabins', '0.9'], ['/steel', '0.9'], ['/designs', '0.9'], ['/projects', '0.9'], ['/solutions', '0.8'], ['/how-we-build', '0.8'], ['/quote', '0.8'], ['/atelier', '0.7'], ['/3d-studio', '0.7'], ['/blog', '0.7'], ['/catalogues', '0.7'], ['/careers', '0.5'], ['/invest', '0.6']]"),  # catalogues + careers added later
    ("[['/', '1.0'], ['/collection', '0.9'], ['/atelier', '0.8'], ['/works', '0.8'], ['/3d-studio', '0.8'], ['/blog', '0.8'], ['/invest', '0.8']]",
     "[['/', '1.0'], ['/containers', '0.9'], ['/a-frames', '0.9'], ['/pods-cabins', '0.9'], ['/steel', '0.9'], ['/designs', '0.9'], ['/projects', '0.9'], ['/solutions', '0.8'], ['/how-we-build', '0.8'], ['/quote', '0.8'], ['/atelier', '0.7'], ['/3d-studio', '0.7'], ['/blog', '0.7'], ['/catalogues', '0.7'], ['/careers', '0.5'], ['/invest', '0.6']]"),
    ("if ((c.scopes || []).includes('collection')) add('/collection?c=' + encodeURIComponent(c.slug), null, '0.7'); else if",
     "if ((c.scopes || []).includes('collection')) return; if"),
    ("prods.forEach((p) => add((BUILDING[p.kind] ? '/collection/' : '/atelier/')", "['homes', 'offices', 'retail', 'steel'].forEach((u) => add('/designs?use=' + u, null, '0.8'));\n  prods.forEach((p) => add((BUILDING[p.kind] ? '/designs/' : '/atelier/')"),
    ("add('/works/' + encodeURIComponent(w.slug)", "add('/projects/' + encodeURIComponent(w.slug)"),
    ("<image:image><image:loc>${x(i)}</image:loc>", "<image:image><image:loc>${x(/^https?:/.test(i) ? i : s.base + i)}</image:loc>"),  # Google wants full image addresses
])
# old-site redirects go straight to the new addresses (no double hop)
patch('api/go.js', [("[/^\\/products\\/.+/, '/collection'], [/^\\/gallery\\/.+/, '/works'], [/^\\/leasing\\/.+/, '/collection?c=container-dry'], [/^\\/industries\\/.+/, '/collection']",
                     "[/^\\/products\\/.+/, '/designs'], [/^\\/gallery\\/.+/, '/projects'], [/^\\/leasing\\/.+/, '/designs?use=offices&type=containers'], [/^\\/industries\\/.+/, '/solutions']")])
# admin: quote requests are a lead type, and the lead page shows what the buyer chose
LEAD_CTX = ("<dt>Message</dt><dd>${esc(r.message || '')}</dd>"
            "${(() => { const c = r.context || {}; const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';"
            " const ref = c.ref_slug ? `<a href=\"/${c.source === 'project' ? 'projects' : 'designs'}/${encodeURIComponent(c.ref_slug)}\" target=\"_blank\" rel=\"noopener\">${esc(c.ref_name || c.ref_slug)}</a>` : '';"
            " const src = r.channel ? esc(String(r.channel).replace('_', ' ')) + (c.utm && c.utm.campaign ? ' · ' + esc(c.utm.campaign) : '') + (c.utm && c.utm.content ? ' · ' + esc(c.utm.content) : '') : '';"
            " return row('Where from', src) + row('Quote for', c.source ? esc(c.source === 'design' ? 'A design' : c.source === 'project' ? 'A similar project' : 'Custom brief') : '') + row(c.source === 'project' ? 'Project' : 'Design', ref)"
            " + row('Brand', esc(({ containers: 'Containers', aframes: 'A-Frames', cabins: 'Pods & Cabins', steel: 'Steel Structures' })[c.brand] || '')) + row('Site', c.site_undecided ? 'Not decided yet' : esc(c.site || '')) + row('Budget', esc(c.budget || '')) + row('Timing', esc(c.timing || '')) + row('Files', Array.isArray(c.files) && c.files.length ? c.files.map((f) => `<button type=\"button\" class=\"btn line\" style=\"min-height:34px;padding:0 10px;margin:0 6px 6px 0;font-size:13px\" data-qfile=\"${esc(f.path)}\">${esc(f.name || 'File')}${f.size ? ' · ' + (f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') : ''}</button>`).join('') : ''); })()}</dl>")
LEAD_CHANNELS = ("const LEAD_CHANNELS = [['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['pinterest', 'Pinterest'], ['phone', 'Phone call'], ['walk_in', 'Walk-in or yard visit'], ['referral', 'Referral'], ['website', 'Website'], ['google', 'Google'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['email', 'Email'], ['other', 'Other']];\n"
                 "const LEAD_KINDS = ['quote', 'visit', ")
SOCIAL_JS = ('// >>> social (site-sales/admin-social.js)\n' + open(os.path.join(HERE, 'admin-social.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-prices.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-quickwork.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-quickdesign.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-productedit.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-stock.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-emails.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-tidy.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-seo.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-careers.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-catalogues.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-aiphotos.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-clients.js'), encoding='utf-8').read() + '\n// <<< social')
_ap = os.path.join(OUT, 'admin.html'); _at = open(_ap, encoding='utf-8').read()
_at2 = re.sub(r'\n// >>> social \(site-sales/admin-social\.js\)\n.*?\n// <<< social', '', _at, flags=re.S)  # an older copy is replaced, not doubled
if _at2 != _at: open(_ap, 'w', encoding='utf-8').write(_at2)
_at3 = open(_ap, encoding='utf-8').read()  # designs: the old approve-only bar became productBar (admin-productedit.js)
_old_bar = re.compile(r"    if \(!isNew && !p\.published && \['building', 'design'\]\.includes\(p\.kind\)\) \{ // designs saved from New design from photos wait for approval\n.*?\n    \}\n", re.S)
if _old_bar.search(_at3): open(_ap, 'w', encoding='utf-8').write(_old_bar.sub('', _at3))
_at4 = open(_ap, encoding='utf-8').read()  # menu: undo repeated 'New design' / 'Starting prices' entries left by an older build step
_at5 = re.sub(r"(\['prices', 'Starting prices'\], )+", "['prices', 'Starting prices'], ", _at4.replace("['quickdesign', 'New design'], ", ''))
if _at5 != _at4: open(_ap, 'w', encoding='utf-8').write(_at5)
patch('admin.html', [("['leads', 'Leads', 'leads_new'], ", "['leads', 'Leads', 'leads_new'], ['social', 'Social'], "),
                     ("['collection', 'Collection'], ", "['collection', 'Collection'], ['prices', 'Starting prices'], "),
                     ("['prices', 'Starting prices'], ", "['prices', 'Starting prices'], ['stock', 'Container stock'], "),
                     ("['social', 'Social'], ", "['social', 'Social'], ['emails', 'Emails'], "),
                     ("['emails', 'Emails'], ", "['emails', 'Emails'], ['careers', 'Careers'], "),
                     ("['careers', 'Careers'], ", "['careers', 'Careers'], ['catalogues', 'Catalogues'], "),
                     ("['catalogues', 'Catalogues'], ", "['catalogues', 'Catalogues'], ['clients', 'Clients'], "),
                     # New design from photos or renders (admin-quickdesign.js): menu, a button on Designs, and approval like projects
                     ("['prices', 'Starting prices'], ['stock', 'Container stock'], ", "['prices', 'Starting prices'], ['stock', 'Container stock'], ['quickdesign', 'New design'], "),
                     ('<button class="btn" type="button" id="newb">Add a building</button>', '<a class="btn line" href="#quickdesign">New design from photos (AI)</a><button class="btn" type="button" id="newb">Add a building</button>'),
                     ("<td>${[!p.published ? pill('hidden') : '',", "<td>${[!p.published ? '<span class=\"pill due\">waiting for approval</span>' : '',"),
                     ("    d.el.querySelectorAll('[data-pt]').forEach((b) => b.onclick = () => render(b.dataset.pt));\n    const box = $('#pb', d.el);\n",
                      "    d.el.querySelectorAll('[data-pt]').forEach((b) => b.onclick = () => render(b.dataset.pt));\n    const box = $('#pb', d.el);\n    if (!isNew) productBar(d, p, reload, () => render(tab)); // on the website or hidden, hide / approve, delete\n"),
                     # edit, hide and delete designs; category and status filters on Designs (admin-productedit.js)
                     ('<select class="f" id="cd" aria-label="Design">', '<select class="f" id="cc" aria-label="Category"><option value="">All categories</option>${pdCatOptions()}</select><select class="f" id="cs" aria-label="Status"><option value="">Any status</option><option value="live">On the website</option><option value="hidden">Hidden or waiting</option></select><select class="f" id="cd" aria-label="Design">'),
                     ("const tb = $('tbody', m), st = { q: '', d: '' };", "const tb = $('tbody', m), st = { q: '', d: '', c: '', s: '' };"),
                     ("    if (st.d === 'none') q.push('design_slug=is.null');", "    if (st.c) q.push('category_id=in.(' + pdCatIds(st.c).join(',') + ')'); if (st.s) q.push('published=is.' + (st.s === 'live'));\n    if (st.d === 'none') q.push('design_slug=is.null');"),
                     ("const o = () => editProduct(rows[+tr.dataset.i], load, 'design');", "const o = () => editProduct(rows[+tr.dataset.i], load, 'details');"),
                     ("  $('#cd', m).onchange = (e) => { st.d = e.target.value; load(); };", "  $('#cd', m).onchange = (e) => { st.d = e.target.value; load(); };\n  $('#cc', m).onchange = (e) => { st.c = e.target.value; load(); }; $('#cs', m).onchange = (e) => { st.s = e.target.value; load(); };"),
                     ("p.is_placeholder ? '<span class=\"pill\">placeholder</span>' : ''].join(' ')}</td></tr>`;", "p.is_placeholder ? '<span class=\"pill\">placeholder</span>' : ''].join(' ')} <span class=\"btn sm line\" aria-hidden=\"true\">Edit</span></td></tr>`;"),
                     ("Open one to edit its details, price, photos and options, and to upload or develop its 3D design.", "Click a design to edit its name, category, words, photos and their labels, price and options, or its 3D design. You can hide it or delete it from there too."),
                     ('<nav class="side" aria-label="Admin sections">${NAV.map(([k, l, c]) => `<button type="button" data-v="${k}"><span>${l}</span>${c ? `<span class="badge" data-c="${c}" hidden></span>` : \'\'}</button>`).join(\'\')}</nav>',
                      '<nav class="side" aria-label="Admin sections">${navHtml()}</nav>'),  # grouped menu, see admin-tidy.js
                     ("['works', 'Works'], ", "['quickwork', 'New project'], ['works', 'Works'], "),
                     ("newLabel: 'Add a project', canDelete: true,", "newLabel: 'Add a project', canDelete: true, extraTools: '<a class=\"btn line\" href=\"#quickwork\">Quick add with photos</a>',"),
                     ("\n})();\n</script>", "\n" + SOCIAL_JS + "\n})();\n</script>"),
                     ("const LEAD_KINDS = ['visit', ", "const LEAD_KINDS = ['quote', 'visit', "),
                     ("const LEAD_KINDS = ['quote', 'visit', ", LEAD_CHANNELS),
                     ("fields: [{ k: 'kind', label: 'Type', type: 'select', options: LEAD_KINDS }, ", "fields: [{ k: 'kind', label: 'Type', type: 'select', options: LEAD_KINDS }, { k: 'channel', label: 'Where from', type: 'select', options: LEAD_CHANNELS }, "),
                     ("{ k: 'kind', label: 'Type', fmt: (v) => esc(v.replace('_', ' ')) },", "{ k: 'kind', label: 'Type', fmt: (v) => esc(v.replace('_', ' ')) }, { k: 'channel', label: 'From', fmt: (v) => esc(String(v || '').replace('_', ' ')) },"),
                     ("<dt>Message</dt><dd>${esc(r.message || '')}</dd></dl>", LEAD_CTX),
                     # "Read the photos" buttons (admin-aiphotos.js) on projects and designs
                     ("    const del = $('[data-del]', box); del.onclick = async () => { if (!confirmInline(del, 'Delete for good?')) return; await guard(api('works?id=eq.' + r.id",
                      "    aiPhotosWorkDetails(box, r);\n    const del = $('[data-del]', box); del.onclick = async () => { if (!confirmInline(del, 'Delete for good?')) return; await guard(api('works?id=eq.' + r.id"),
                     ("  const cap = $('#wcap', box); if (cap) cap.onclick = () => save(caps(), 'Captions saved');\n",
                      "  const cap = $('#wcap', box); if (cap) cap.onclick = () => save(caps(), 'Captions saved');\n  aiPhotosWorkGallery(box, gal, r);\n"),
                     ("      const f = $('form', box);\n      if (isNew) f.name.addEventListener",
                      "      const f = $('form', box);\n      if (!isNew && ['building', 'design'].includes(p.kind)) aiPhotosProductDetails(f, p);\n      if (isNew) f.name.addEventListener"),
                     ("        const r = await api('catalog_products?id=eq.' + p.id, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }); p = r[0]; reload(); render('media'); });\n      return;\n",
                      "        const r = await api('catalog_products?id=eq.' + p.id, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }); p = r[0]; reload(); render('media'); });\n      aiPhotosProductMedia(box, p, media, () => render('media'));\n      return;\n"),
                     # projects saved from "New project from photos" wait for approval: show it, and approve in one tap
                     ("{ k: 'published', label: 'On website', fmt: yes }],\n  fields: WORK_FIELDS,",
                      "{ k: 'published', label: 'On website', fmt: (v) => v ? yes(v) : '<span class=\"pill due\">waiting for approval</span>' }],\n  fields: WORK_FIELDS,"),
                     ("extraTools: '<a class=\"btn line\" href=\"#quickwork\">Quick add with photos</a>'",
                      "extraTools: '<a class=\"btn line\" href=\"#quickwork\">New project from photos (AI)</a>'"),
                     ("target=\"_blank\" rel=\"noopener\">Open the project page</a></div>\n    <div class=\"tabs\" role=\"tablist\">",
                      "target=\"_blank\" rel=\"noopener\">Open the project page</a>${r.published ? '' : '<span class=\"pill due\">Waiting for approval: hidden from the website</span><button type=\"button\" class=\"btn sm\" data-approve>Approve and publish</button>'}</div>\n    <div class=\"tabs\" role=\"tablist\">"),
                     ("  d.el.querySelectorAll('[data-wt]').forEach((b) => b.onclick = () => workDetail(r, d, reload, b.dataset.wt));\n",
                      "  d.el.querySelectorAll('[data-wt]').forEach((b) => b.onclick = () => workDetail(r, d, reload, b.dataset.wt));\n  const apv = $('[data-approve]', d.el); if (apv) apv.onclick = async () => { apv.disabled = true; await guard(api('works?id=eq.' + r.id, { method: 'PATCH', body: { published: true } }), 'Approved: it is now on the website'); reload(); workDetail(r, d, reload, tab); };\n"),
                     # web addresses: always lower-case words and dashes, even when someone types a title into the address box
                     ("        if (spec.slugFrom && 'slug' in v && !v.slug) v.slug = slugify(v[spec.slugFrom]);",
                      "        if (spec.slugFrom && 'slug' in v) v.slug = slugify(v.slug || v[spec.slugFrom]);"),
                     ("readForm(e.target, WORK_FIELDS); } catch (ex) { return toast(ex.message, true); } v.slug = v.slug || slugify(v.title);",
                      "readForm(e.target, WORK_FIELDS); } catch (ex) { return toast(ex.message, true); } v.slug = slugify(v.slug || v.title);")])

# ---------- Firmcop Spaces brand on the older pages ----------
# The upstream pages (Materials, Blog, Invest, product pages, My Builds, 3D Studio and the shared dialogs and cart in
# fc-site.js) were drawn in the earlier look: serif headings, mono labels, gold and cream. Map them onto the brand:
# Montserrat and Inter, Matte Black, Safety Orange, white and cool greys. Material swatches in the 3D Studio are not touched.
import colorsys
FONT_LINK = 'family=Montserrat:wght@500;600;700;800&family=Inter:wght@400;500;600;700&display=swap'
KEEP = {'#6B4A00', '#FFF1D6', '#C77700', '#4A3616'}  # amber warning notes stay amber
FIXED = {'#C9A46A': '#F26419', '#E3C48F': '#F26419', '#E9C487': '#F26419', '#8A6A33': '#F26419', '#6B4F22': '#55585E',
         '#F2EBDF': '#FFFFFF', '#F4F1EB': '#FFFFFF', '#F7F4EE': '#FFFFFF', '#F6F2EA': '#FFFFFF', '#F4EFE6': '#FFFFFF'}
def _cool(h):
    u = h.upper()
    if u in KEEP: return h
    if u in FIXED: return FIXED[u]
    r, g, b = [int(u[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    H, L, S = colorsys.rgb_to_hls(r, g, b)
    if not (S > 0.06 and 0.04 < H < 0.17) or S > 0.45: return h  # only the warm browns, greys and creams of the old look (brand orange is left alone)
    if L < 0.12: return '#181A1D'
    v = round(L * 255)
    return '#%02X%02X%02X' % (max(0, v - 3), min(255, v - 1), min(255, v + 2))
def reskin(s, ui_vars_only=False):
    s = re.sub(r'family=Cormorant\+Garamond[^"\'\s>]*', FONT_LINK, s)
    for a in ["'Cormorant Garamond'", '"Cormorant Garamond"', 'Cormorant Garamond']: s = s.replace(a, a.replace('Cormorant Garamond', 'Montserrat'))
    for a in ["'IBM Plex Mono'", '"IBM Plex Mono"', 'IBM Plex Mono']: s = s.replace(a, a.replace('IBM Plex Mono', 'Inter'))
    s = re.sub(r"(['\"]?)Manrope\1", lambda m: m.group(1) + 'Inter' + m.group(1), s)
    s = re.sub(r'rgba\(\s*(242,\s*235,\s*223|232,\s*223,\s*208)\s*,', 'rgba(255,255,255,', s)
    if ui_vars_only:  # the 3D Studio: only its theme variables and the old gold, never material colours
        for k, v in {'--brass-hi:#E3C48F': '--brass-hi:#FF8A4C', '--brass-lo:#8A6A33': '--brass-lo:#D9520C', '--brass:#C9A46A': '--brass:#F26419',
                     '--ink:#0D0C0A': '--ink:#181A1D', '--ivory:#F2EBDF': '--ivory:#FFFFFF', '--paper:#F4EFE6': '--paper:#FFFFFF',
                     '--panel:#141210': '--panel:#1B1D21', '--panel2:#1b1815': '--panel2:#202327', '--raise:#221f1b': '--raise:#272A2F'}.items(): s = s.replace(k, v)
        return re.sub(r'#C9A46A\b', '#F26419', s, flags=re.I)
    s = re.sub(r'#[0-9A-Fa-f]{6}\b', lambda m: _cool(m.group(0)), s)
    return re.sub(r'background:#F26419;color:#(?:fff|FFF|FFFFFF)\b', 'background:#F26419;color:#181A1D', s)  # text on orange is black
def rewrite(fn, fx):
    fp = os.path.join(OUT, fn)
    if not os.path.exists(fp): return
    a = open(fp, encoding='utf-8').read(); b = fx(a)
    if b != a: open(fp, 'w', encoding='utf-8').write(b)
for _fn in ['fc-pages.css', 'fc-site.js', 'atelier.html', 'blog.html', 'invest.html', 'product.html', '404.html', 'collection.html', 'work.html', 'Portal.dc.html']:
    rewrite(_fn, reskin)
rewrite('design-studio.html', lambda s: reskin(s, ui_vars_only=True))
# one name everywhere: "Firmcop" (titles said "Firmcop Modular" on some pages); the shop for fittings is "Materials" in every menu
def names(s):
    s = s.replace('Firmcop Modular', 'Firmcop')
    s = s.replace("font-size:20px;letter-spacing:.18em;color:#FFFFFF;margin-right:14px\">FIRMCOP", "font-size:18px;font-weight:800;letter-spacing:.02em;color:#FFFFFF;margin-right:14px\">FIRMCOP")
    for a, b in [("eyebrow: 'The Firmcop Atelier'", "eyebrow: 'Firmcop Materials'"), ("document.title = 'Atelier · Firmcop'", "document.title = 'Materials · Firmcop'"),
                 ('<span>Atelier</span>', '<span>Materials</span>'), ("home: 'Atelier'", "home: 'Materials'"), ("isBuilding ? 'Collection' : 'Atelier'", "isBuilding ? 'Designs' : 'Materials'"),
                 ("listName = scope === 'collection' ? 'Collection' : 'Atelier'", "listName = scope === 'collection' ? 'Designs' : 'Materials'"),
                 ("eyebrow: 'Atelier'", "eyebrow: 'Materials'"), ('Browse the Atelier', 'Browse Materials'), ('my Atelier order', 'my materials order'), ("label: 'Atelier'", "label: 'Materials'"),
                 ('<em style="color:#F26419">', '<em style="color:#F26419;font-style:normal">'),
                 ('<a class="btn" href="/collection">The Collection</a>', '<a class="btn" href="/designs">Designs</a>'), ('<a class="btn line" href="/works">Works</a>', '<a class="btn line" href="/projects">Projects</a>')]:
        s = s.replace(a, b)
    return s
# product data for Google: only pages with a picture say they are a Product (a priced Product without one is a broken shop listing)
patch('api/page.js', [("        jsonld: [{ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: desc, image: image ? [image] : undefined, brand: { '@type': 'Brand', name: 'Firmcop' }, category: p.category && p.category.name, offers: offer },",
                      "        // Google treats a Product with a price as a shop listing, and a listing must have a picture: items without one only get breadcrumbs\n        jsonld: [image ? { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: desc, image: [image], brand: { '@type': 'Brand', name: 'Firmcop' }, category: p.category && p.category.name, offers: offer } : null,"),
                     ("        jsonld: [{ '@context': 'https://schema.org', '@type': 'Product', name: o.name, description: desc, image: ph.slice(0, 6).map((x) => L.img(x.url, 1200)), brand: { '@type': 'Brand', name: 'Firmcop' }, category: 'Investment property: ' + (o.sector || ''), offers: offer },",
                      "        jsonld: [image ? { '@context': 'https://schema.org', '@type': 'Product', name: o.name, description: desc, image: (ph.length ? ph.slice(0, 6).map((x) => L.img(x.url, 1200)) : [image]).map((u) => (u && u[0] === '/' ? s.base + u : u)), brand: { '@type': 'Brand', name: 'Firmcop' }, category: 'Investment property: ' + (o.sector || ''), offers: offer } : null,")])
# the item page's own script used to add a second Product (with an empty picture list): the server's copy is enough
patch('product.html', [("    const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify(ld); document.head.appendChild(s);",
                       "    if (false) console.log(ld); // the server writes this page's product data (api/page.js), only when there is a picture: a second copy here would be a shop listing without one")])
for _fn in ['atelier.html', 'product.html', 'blog.html', 'invest.html', '404.html', 'collection.html', 'work.html', 'fc-site.js', 'api/page.js', 'design-studio.html']:
    rewrite(_fn, names)
# My Builds: brand logo and today's menu in its own header
PORTAL_HEAD = ('<a href="/" aria-label="Firmcop Spaces home" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:#FFFFFF;min-height:56px;line-height:1">'
               '<img src="/brand/firmcop-icon.png" alt="" width="34" height="41" style="height:34px;width:auto">'
               '<span style="display:flex;flex-direction:column;gap:3px"><b style="font-family:\'Montserrat\',sans-serif;font-weight:800;font-size:18px;letter-spacing:.02em">FIRMCOP</b>'
               '<small style="font-family:\'Montserrat\',sans-serif;font-weight:700;font-size:8.5px;letter-spacing:.34em;text-transform:uppercase;background:#F26419;color:#181A1D;padding:2px 0 1px;text-align:center">Spaces</small></span></a>\n'
               '<nav class="nav" aria-label="Main" style="display:flex;flex-wrap:wrap;gap:0 24px;flex:1 1 auto;font-size:15px">\n'
               '<a href="/containers">Containers</a>\n<a href="/a-frames">A-Frames</a>\n<a href="/pods-cabins">Pods &amp; Cabins</a>\n<a href="/steel">Steel</a>\n'
               '<a href="/designs">Designs</a>\n<a href="/projects">Projects</a>\n<a href="/atelier">Materials</a>\n'
               '<a href="Portal.dc.html" aria-current="page" style="color:#FFFFFF;box-shadow:inset 0 -2px 0 #F26419">My Builds</a>\n</nav>')
def portal(s):
    s = re.sub(r'<a href="Main\.dc\.html" style="display:flex;flex-direction:column;justify-content:center;text-decoration:none;color:#FFFFFF;min-height:56px;line-height:1">.*?</nav>', lambda m: PORTAL_HEAD, s, count=1, flags=re.S)
    if 'fc-brand-portal' not in s:
        s = s.replace('</head>', '<style id="fc-brand-portal">/* Firmcop Spaces type on My Builds */\n'
                      'h1,h2,h3{font-family:Montserrat,system-ui,sans-serif!important;font-weight:700!important;font-style:normal!important;text-transform:none!important;letter-spacing:-.01em!important}\n'
                      'h1 em,h1 i,h1 span{font-style:normal!important}\n'
                      'header nav.nav a{text-transform:none!important;letter-spacing:.01em!important;font-weight:600}\n'
                      '@media (max-width:760px){header nav.nav{display:none!important}}\n</style>\n</head>', 1)
    return s.replace('<title>My build</title>', '<title>My Builds · Firmcop</title>')
rewrite('Portal.dc.html', portal)


# ---------- watermarked photos (option E): every public photo from our storage goes through /api/wm ----------
shutil.copy(os.path.join(HERE, 'api', 'wm.js'), os.path.join(OUT, 'api', 'wm.js'))
_pk = os.path.join(OUT, 'package.json')
_pj = json.load(open(_pk)) if os.path.exists(_pk) else {'name': 'firmcop-site', 'private': True}
_pj.setdefault('dependencies', {})['sharp'] = '0.34.5'
_pj['dependencies']['pdf-lib'] = '1.17.1'   # /api/brochure
_pj['dependencies']['@pdf-lib/fontkit'] = '1.1.1'   # /api/catalogue embeds Montserrat
# own hosting (Truehost): server.js does Vercel's routing and caching; 'npm start' runs it
shutil.copy(os.path.join(HERE, 'server.js'), os.path.join(OUT, 'server.js'))
_pj['main'] = 'server.js'; _pj['scripts'] = {'start': 'node server.js'}; _pj['engines'] = {'node': '>=18'}
open(_pk, 'w').write(json.dumps(_pj, indent=2) + '\n')
v = json.load(open(vp)); v.setdefault('functions', {})['api/wm.js'] = {'includeFiles': 'brand/wm-*.png', 'memory': 1024, 'maxDuration': 20}
v['functions']['api/brochure.js'] = {'includeFiles': 'brand/firmcop-icon.png', 'memory': 1024, 'maxDuration': 60}
v['functions']['api/logo.js'] = {'memory': 1024, 'maxDuration': 30}
v['functions']['api/catalogue.js'] = {'includeFiles': 'brand/{firmcop-icon.png,montserrat-*.ttf}', 'memory': 1024, 'maxDuration': 60}
open(vp, 'w').write(json.dumps(v, indent=2) + '\n')
for _fn in ['fc-site.js', 'api/_lib.js']:  # take the version off first, so the patches below match on every run
    rewrite(_fn, lambda s: re.sub(r"\+ '&w=' \+ w \+ '&v=\d+';", "+ '&w=' + w;", s))
patch('fc-site.js', [(
    "if (CFG.url && u.indexOf(pre) === 0) return CFG.url + '/storage/v1/render/image/public/' + u.slice(pre.length).split('?')[0] + '?width=' + w + '&quality=' + q;",
    "if (CFG.url && u.indexOf(pre) === 0) { const rest = u.slice(pre.length).split('?')[0];\n"
    "      // public pages show the watermarked copy; staff screens (admin) see the clean original\n"
    "      if (/^media\\//.test(rest) && !document.documentElement.hasAttribute('data-fc-admin')) return '/api/wm?p=' + encodeURIComponent(rest.slice(6)).replace(/%2F/g, '/') + '&w=' + w;\n"
    "      return CFG.url + '/storage/v1/render/image/public/' + rest + '?width=' + w + '&quality=' + q; }")])
patch('api/_lib.js', [
    ("  if (u.indexOf(pre) === 0) return CFG.url + '/storage/v1/render/image/public/' + u.slice(pre.length).split('?')[0] + '?width=' + w + '&quality=75';",
     "  if (u.indexOf(pre) === 0) { const rest = u.slice(pre.length).split('?')[0]; // our photos: the watermarked copy\n"
     "    if (/^media\\//.test(rest)) return '/api/wm?p=' + encodeURIComponent(rest.slice(6)).replace(/%2F/g, '/') + '&w=' + w;\n"
     "    return CFG.url + '/storage/v1/render/image/public/' + rest + '?width=' + w + '&quality=75'; }"),
    ("function render(tpl, m) {\n  let h = tpl;",
     "function render(tpl, m) {\n  let h = tpl;\n"
     "  // link previews need a full address and a JPEG: make watermarked image links absolute on this site\n"
     "  const origin = (() => { try { return new URL(m.canonical).origin; } catch (e) { return ''; } })();\n"
     "  const absImg = (u) => (u && u.indexOf('/api/wm?') === 0 ? origin + u + '&f=jpg' : u);\n"
     "  m = Object.assign({}, m, { image: absImg(m.image), jsonld: (m.jsonld || []).map((j) => j && JSON.parse(JSON.stringify(j).replace(/\"\\/api\\/wm\\?([^\"]*)\"/g, (x, qs) => JSON.stringify(origin + '/api/wm?' + qs + '&f=jpg')))) });"),
])

WM_V = '6'  # bump when the watermark changes: the CDN keeps each image for a year
for _fn in ['fc-site.js', 'api/_lib.js']:
    rewrite(_fn, lambda s: re.sub(r"\+ '&w=' \+ w( \+ '&v=\d+')?;", "+ '&w=' + w + '&v=" + WM_V + "';", s))

if os.path.exists(os.path.join(OUT, 'api', 'stock.js')): os.remove(os.path.join(OUT, 'api', 'stock.js'))  # stock now lives in admin (container_stock)
# ---- Search Console: one address per page, nothing thin in the sitemap ----
patch('api/sitemap.js', [
    ("L.rest('catalog_products?select=slug,kind,cover_url,updated_at&", "L.rest('catalog_products?select=slug,kind,cover_url,images,category_id,updated_at&"),
    ("L.rest('catalog_categories?select=slug,scopes,published&", "L.rest('catalog_categories?select=id,parent_id,slug,scopes,published&"),
    ("  const urls = [];\n", "  const urls = [];\n  // Materials: a category page only when something is in it; an item page only once it has a picture (thin pages hurt the whole site)\n  const under = (id) => { const o = [id]; for (let i = 0; i < o.length; i++) cats.forEach((y) => { if (y.parent_id === o[i]) o.push(y.id); }); return o; };\n  const catHas = (c) => { const ids = under(c.id); return prods.some((p) => !BUILDING[p.kind] && ids.includes(p.category_id)); };\n  prods.splice(0, prods.length, ...prods.filter((p) => BUILDING[p.kind] || p.cover_url || (p.images || []).length));\n"),
    ("(c.scopes || []).includes('atelier')) add('/atelier?c='", "(c.scopes || []).includes('atelier') && catHas(c)) add('/atelier?c='"),
])
patch('api/page.js', [
    ("res.setHeader('Location', '/' + scope + '/' + enc(slug));", "res.setHeader('Location', '/' + (scope === 'collection' ? 'designs' : scope) + '/' + enc(slug));"),
    ("      return done('product.html', {", "      if (scope === 'atelier' && !image) base.noindex = true; // a Materials item without a picture stays out of Google until it has one\n      return done('product.html', {"),
])
patch('invest.html', [('<a href="/works/${esc(work.slug)}">', '<a href="/projects/${esc(work.slug)}">')])
# pages served as plain files: a canonical address; staff tools: never in Google
for _fn, _canon in [('3d-studio.html', '/3d-studio'), ('careers.html', '/careers'), ('catalogues.html', '/catalogues')]:
    rewrite(_fn, lambda t, c=_canon: t if 'rel="canonical"' in t else t.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<link rel="canonical" href="https://www.firmcop.com' + c + '">' + ('<script>(function(){var m=location.pathname.match(/^\\/careers\\/[\\w-]+$/);if(m)document.querySelector(\'link[rel=canonical]\').href=\'https://www.firmcop.com\'+m[0];})();</script>' if c == '/careers' else ''), 1))
for _fn in ['2x4.html', 'studio.html', 'design-manager.html', 'design-studio.html', 'tools.html', 'Portal.dc.html']:
    rewrite(_fn, lambda t: t if 'name="robots"' in t else (t.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1) if '<meta charset="utf-8">' in t else t.replace('<title>', '<meta name="robots" content="noindex">\n<title>', 1)))
# links on the Materials pages go straight to the clean addresses (no "Page with redirect" in Search Console)
def _clean_links(t):
    for a, b in [('href="Main.dc.html"', 'href="/"'), ('href="3d-studio.html"', 'href="/3d-studio"'), ("'3d-studio.html?design='", "'/3d-studio?design='"), (": '3d-studio.html';", ": '/3d-studio';"),
                 ('<a href="collection.html">Browse the collection</a>', '<a href="/designs">Browse the designs</a>'),
                 ("const listPage = (k) => (k === 'building' || k === 'design') ? 'collection.html' : 'atelier.html';", "const listPage = (k) => (k === 'building' || k === 'design') ? '/designs' : '/atelier';")]:
        t = t.replace(a, b)
    return t
for _fn in ['atelier.html', 'product.html']: rewrite(_fn, _clean_links)
# a page that has gone (deleted design, removed product): follow the redirect left for it, only then 404
patch('api/_lib.js', [
    ("const ORG = (s) =>", "async function gone(res, s, path) {\n  try {\n    const r = (await rest('seo_redirects?select=destination_path,status_code&active=eq.true&source_path=eq.' + encodeURIComponent(path) + '&limit=1'))[0];\n    if (r) { res.statusCode = r.status_code || 301; res.setHeader('Location', r.destination_path); res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600'); return res.end(); }\n  } catch (e) { /* fall through */ }\n  return notFound(res, s);\n}\nconst ORG = (s) =>"),
    ("module.exports = { CFG, rest, settings, site, esc, text, clip, img, clean, read, render, send, notFound, ORG, crumbs };", "module.exports = { CFG, rest, settings, site, esc, text, clip, img, clean, read, render, send, notFound, gone, ORG, crumbs };"),
])
patch('api/page.js', [
    ("      if (!p) return L.notFound(res, s);\n      const scope = BUILDING", "      if (!p) return L.gone(res, s, pathOf);\n      const scope = BUILDING"),
    ("if (!w) return L.notFound(res, s);", "if (!w) return L.gone(res, s, pathOf);"),
    ("      if (!p) return L.notFound(res, s);\n      const c = p.category", "      if (!p) return L.gone(res, s, pathOf);\n      const c = p.category"),
])

# ---- the FAQ page in the sitemap (its own line, so the address list patched above still matches on a re-run) ----
patch('api/sitemap.js', [("['/invest', '0.6']].forEach(([p, pr]) => add(p, null, pr));", "['/invest', '0.6']].forEach(([p, pr]) => add(p, null, pr));\n  add('/faq', null, '0.7'); // site-sales/faq.html")])
# ---- quote attachments (db/site/330_quote_attachments.sql): show the files on a quote lead, open each with a signed link ----
patch('admin.html', [
    ("VIEWS.leads = (m) => listView(m, {", "// quote attachments are private: open each one with a 10-minute signed link\ndocument.addEventListener('click', async (e) => {\n  const b = e.target.closest && e.target.closest('[data-qfile]'); if (!b) return;\n  e.preventDefault(); const w = window.open('', '_blank');\n  try { const cfg = window.FC_SUPA, t = await FC.auth.token();\n    const r = await fetch(cfg.url + '/storage/v1/object/sign/quote-files/' + b.dataset.qfile, { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });\n    const j = await r.json(); if (!r.ok || !j.signedURL) throw new Error(j.message || 'The file could not be opened');\n    if (w) w.location = cfg.url + '/storage/v1' + j.signedURL; else window.open(cfg.url + '/storage/v1' + j.signedURL, '_blank', 'noopener');\n  } catch (ex) { if (w) w.close(); toast(ex.message, true); }\n});\n" + "VIEWS.leads = (m) => listView(m, {"),
])

print('sales overlay applied to', OUT)
