#!/usr/bin/env python3
"""Sales-site overlay: puts the Firmcop sales pages on top of a built Studio folder.

Run after build_site.py (it calls this at the end):  python3 site-sales/overlay.py <studio dir>
Safe to run twice. Every patch must match exactly once (or already be applied), so a changed
upstream file fails loudly instead of silently shipping a half-patched site.
"""
import json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'studio'))

PAGES = ['home.html', 'designs.html', 'design.html', 'projects.html', 'project.html', 'quote.html', 'how-we-build.html', 'solutions.html', 'links.html', 'brand.html']
ASSETS = ['fc-sales.css', 'fc-sales.js']
for f in PAGES + ASSETS:
    shutil.copy(os.path.join(HERE, f), os.path.join(OUT, f))
os.makedirs(os.path.join(OUT, 'api'), exist_ok=True)
for _f in ['sales-page.js', '_brands.js']: shutil.copy(os.path.join(HERE, 'api', _f), os.path.join(OUT, 'api', _f))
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
for fn in ['atelier.html', 'blog.html', 'invest.html', 'product.html', 'work.html', '404.html', 'collection.html']:
    patch(fn, [('<link rel="stylesheet" href="fc-pages.css">', '<link rel="stylesheet" href="fc-pages.css">\n<link rel="stylesheet" href="fc-sales.css">'),
               ('<script src="fc-site.js"></script>', '<script src="fc-site.js"></script>\n<script src="fc-sales.js"></script>')])

# routes
vp = os.path.join(OUT, 'vercel.json')
v = json.load(open(vp))
BRAND_PAGES = {'/containers': 'containers', '/a-frames': 'aframes', '/pods-cabins': 'cabins', '/steel': 'steel'}  # see api/_brands.js
STATIC = {'/': 'home', '/designs': 'designs', '/projects': 'projects', '/quote': 'quote', '/how-we-build': 'how-we-build', '/solutions': 'solutions', '/links': 'links'}
new_rw = [{'source': p, 'destination': f'/api/sales-page?kind=static&slug={s}'} for p, s in STATIC.items()] + [
    {'source': '/designs/:slug', 'destination': '/api/sales-page?kind=design&slug=:slug'},
] + [{'source': p, 'destination': f'/api/sales-page?kind=brand&slug={k}'} for p, k in BRAND_PAGES.items()] + [
    {'source': '/projects/:slug', 'destination': '/api/sales-page?kind=project&slug=:slug'},
]
drop = {'/', '/collection', '/collection/:slug', '/works', '/works/:slug'} | {r['source'] for r in new_rw}
v['rewrites'] = new_rw + [r for r in v['rewrites'] if r['source'] not in drop]
new_rd = [
    ('/Main.dc.html', '/', True), ('/home.html', '/', True),
    ('/collection', '/designs', True), ('/collection.html', '/designs', True), ('/collection/:slug', '/designs/:slug', True), ('/Catalog.dc.html', '/designs', True),
    ('/DesignDetail.dc.html', '/designs/design-container-one-bed-40', True), ('/design.html', '/designs', True), ('/product.html', '/designs', False),
    ('/works', '/projects', True), ('/works/:slug', '/projects/:slug', True), ('/Projects.dc.html', '/projects', True), ('/work.html', '/projects', True),
    ('/projects.html', '/projects', True), ('/project.html', '/projects', True), ('/designs.html', '/designs', True),
    ('/quote.html', '/quote', True), ('/how-we-build.html', '/how-we-build', True), ('/solutions.html', '/solutions', True), ('/links.html', '/links', True),
    ('/how', '/how-we-build', True), ('/brand.html', '/', True), ('/aframes', '/a-frames', True), ('/a-frame', '/a-frames', True), ('/cabins', '/pods-cabins', True), ('/pods', '/pods-cabins', True), ('/steel-structures', '/steel', True), ('/container', '/containers', True), ('/get-a-quote', '/quote', True), ('/materials', '/atelier', False),
]
src = {r[0] for r in new_rd}
v['redirects'] = [{'source': a, 'destination': b, 'permanent': p} for a, b, p in new_rd] + [r for r in v.get('redirects', []) if r['source'] not in src]
v.setdefault('functions', {})['api/sales-page.js'] = {'includeFiles': '{home,designs,design,projects,project,quote,how-we-build,solutions,links,brand,404}.html'}
open(vp, 'w').write(json.dumps(v, indent=2) + '\n')

# the sitemap lists the new addresses
patch('api/sitemap.js', [
    ("[['/', '1.0'], ['/collection', '0.9'], ['/atelier', '0.8'], ['/works', '0.8'], ['/3d-studio', '0.8'], ['/blog', '0.8'], ['/invest', '0.8']]",
     "[['/', '1.0'], ['/containers', '0.9'], ['/a-frames', '0.9'], ['/pods-cabins', '0.9'], ['/steel', '0.9'], ['/designs', '0.9'], ['/projects', '0.9'], ['/solutions', '0.8'], ['/how-we-build', '0.8'], ['/quote', '0.8'], ['/atelier', '0.7'], ['/3d-studio', '0.7'], ['/blog', '0.7'], ['/invest', '0.6']]"),
    ("if ((c.scopes || []).includes('collection')) add('/collection?c=' + encodeURIComponent(c.slug), null, '0.7'); else if",
     "if ((c.scopes || []).includes('collection')) return; if"),
    ("prods.forEach((p) => add((BUILDING[p.kind] ? '/collection/' : '/atelier/')", "['homes', 'offices', 'retail', 'steel'].forEach((u) => add('/designs?use=' + u, null, '0.8'));\n  prods.forEach((p) => add((BUILDING[p.kind] ? '/designs/' : '/atelier/')"),
    ("add('/works/' + encodeURIComponent(w.slug)", "add('/projects/' + encodeURIComponent(w.slug)"),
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
            " + row('Brand', esc(({ containers: 'Containers', aframes: 'A-Frames', cabins: 'Pods & Cabins', steel: 'Steel Structures' })[c.brand] || '')) + row('Site', c.site_undecided ? 'Not decided yet' : esc(c.site || '')) + row('Budget', esc(c.budget || '')) + row('Timing', esc(c.timing || '')); })()}</dl>")
LEAD_CHANNELS = ("const LEAD_CHANNELS = [['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['pinterest', 'Pinterest'], ['phone', 'Phone call'], ['walk_in', 'Walk-in or yard visit'], ['referral', 'Referral'], ['website', 'Website'], ['google', 'Google'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['email', 'Email'], ['other', 'Other']];\n"
                 "const LEAD_KINDS = ['quote', 'visit', ")
SOCIAL_JS = ('// >>> social (site-sales/admin-social.js)\n' + open(os.path.join(HERE, 'admin-social.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-prices.js'), encoding='utf-8').read()
             + '\n' + open(os.path.join(HERE, 'admin-quickwork.js'), encoding='utf-8').read() + '\n// <<< social')
_ap = os.path.join(OUT, 'admin.html'); _at = open(_ap, encoding='utf-8').read()
_at2 = re.sub(r'\n// >>> social \(site-sales/admin-social\.js\)\n.*?\n// <<< social', '', _at, flags=re.S)  # an older copy is replaced, not doubled
if _at2 != _at: open(_ap, 'w', encoding='utf-8').write(_at2)
patch('admin.html', [("['leads', 'Leads', 'leads_new'], ", "['leads', 'Leads', 'leads_new'], ['social', 'Social'], "),
                     ("['collection', 'Collection'], ", "['collection', 'Collection'], ['prices', 'Starting prices'], "),
                     ("['works', 'Works'], ", "['quickwork', 'New project'], ['works', 'Works'], "),
                     ("newLabel: 'Add a project', canDelete: true,", "newLabel: 'Add a project', canDelete: true, extraTools: '<a class=\"btn line\" href=\"#quickwork\">Quick add with photos</a>',"),
                     ("\n})();\n</script>", "\n" + SOCIAL_JS + "\n})();\n</script>"),
                     ("const LEAD_KINDS = ['visit', ", "const LEAD_KINDS = ['quote', 'visit', "),
                     ("const LEAD_KINDS = ['quote', 'visit', ", LEAD_CHANNELS),
                     ("fields: [{ k: 'kind', label: 'Type', type: 'select', options: LEAD_KINDS }, ", "fields: [{ k: 'kind', label: 'Type', type: 'select', options: LEAD_KINDS }, { k: 'channel', label: 'Where from', type: 'select', options: LEAD_CHANNELS }, "),
                     ("{ k: 'kind', label: 'Type', fmt: (v) => esc(v.replace('_', ' ')) },", "{ k: 'kind', label: 'Type', fmt: (v) => esc(v.replace('_', ' ')) }, { k: 'channel', label: 'From', fmt: (v) => esc(String(v || '').replace('_', ' ')) },"),
                     ("<dt>Message</dt><dd>${esc(r.message || '')}</dd></dl>", LEAD_CTX)])
print('sales overlay applied to', OUT)
