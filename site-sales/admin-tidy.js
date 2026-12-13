// ---------- A calmer admin: the menu in a few groups, and a dashboard that shows only what needs attention ----------
// (added by site-sales/overlay.py; the views themselves are unchanged)
const NAV_GROUPS = [
  ['', ['dashboard']],
  ['Sales', ['leads', 'quotes', 'stock', 'orders', 'builds']],
  ['Website', ['collection', 'quickdesign', 'works', 'quickwork', 'clients', 'prices', 'blog', 'library']],
  ['Marketing', ['social', 'emails', 'catalogues', 'subscribers', 'seo']],
  ['People', ['careers']],
  ['More', ['catalogue', 'opps', 'designs', 'projects', 'aframe', 'media', 'ai', 'settings', 'team']],
];
const NAV_LABEL = { works: 'Projects', quickwork: 'New project from photos', quickdesign: 'New design from photos', collection: 'Designs', designs: '3D design reviews', catalogue: 'Materials shop', orders: 'Materials orders', opps: 'Invest' };
const NAV_KEY = 'fc-admin-nav';
function navHtml() {
  const by = Object.fromEntries(NAV.map((n) => [n[0], n])), placed = new Set(NAV_GROUPS.flatMap((g) => g[1]));
  const groups = NAV_GROUPS.map(([t, ks]) => [t, t === 'More' ? ks.concat(NAV.map((n) => n[0]).filter((k) => !placed.has(k) && k !== 'quickwork' && k !== 'quickdesign')) : ks]);
  let open = {}; try { open = JSON.parse(localStorage.getItem(NAV_KEY) || '{}'); } catch (e) { /* private mode */ }
  const item = (k) => { const n = by[k]; if (!n) return ''; const [, l, c] = n;
    return `<button type="button" data-v="${k}"><span>${esc(NAV_LABEL[k] || l)}</span>${c ? `<span class="badge" data-c="${c}" hidden></span>` : ''}</button>`; };
  return '<a href="#" role="button" class="navtog" aria-expanded="false">Menu</a><div class="navbody">' + groups.map(([t, ks]) => !t ? ks.map(item).join('')
    : `<details class="ng" data-g="${esc(t)}"${open[t] === false || (t === 'More' && open[t] !== true) ? '' : ' open'}><summary><span>${esc(t)}</span><span class="gdot" hidden></span></summary>${ks.map(item).join('')}</details>`).join('') + '</div>';
}
(function navCss() { if (document.getElementById('nav-css')) return; const s = document.createElement('style'); s.id = 'nav-css';
  s.textContent = `nav.side details.ng{margin-top:10px}nav.side details.ng>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:6px 10px;font:600 11px/1.2 ui-monospace,Menlo,monospace;letter-spacing:.16em;text-transform:uppercase;color:#8F877A;border-radius:4px}
nav.side details.ng>summary::-webkit-details-marker{display:none}nav.side details.ng>summary::after{content:'+';font-size:14px;color:#8F877A}nav.side details.ng[open]>summary::after{content:'−'}
nav.side details.ng>summary:hover{color:#fff}nav.side details.ng>summary .gdot{margin-left:auto;margin-right:8px;width:8px;height:8px;border-radius:50%;background:var(--brass2)}
nav.side details.ng[open]>summary .gdot{display:none}
.navtog{display:none!important}@media (max-width:860px){aside{flex-direction:row!important;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px!important}nav.side{flex-direction:column!important;overflow:visible!important;order:2;width:auto}nav.side .navbody{display:none}nav.side.open{width:100%;order:3}nav.side.open .navbody{display:block}nav.side button{width:100%!important}nav.side .navtog{display:flex!important;align-items:center;justify-content:center;border:1px solid #3A352E;border-radius:4px;color:#fff;text-decoration:none;padding:8px 16px;min-height:42px}nav.side.open .navtog{margin-left:auto}aside .me{display:none!important}aside:has(nav.side.open) .me{display:flex!important;order:4;width:100%}}
.dash-h{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:22px}.dash-h h1{margin:0}.dash-h p{margin:4px 0 0}
.todo{display:grid;gap:8px;margin:0 0 26px;max-width:860px}.todo button{display:flex;align-items:center;gap:14px;width:100%;text-align:left;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--brass2);border-radius:6px;padding:12px 16px;cursor:pointer;font:inherit;color:inherit}
.todo button:hover{border-color:var(--brass)}.todo .n{font:700 22px/1 Georgia,serif;min-width:38px}.todo .l{flex:1}.todo .go{color:var(--brass);font-weight:600;white-space:nowrap}
.allclear{max-width:860px;margin:0 0 26px;padding:16px 18px;background:var(--okbg);color:var(--ok);border-radius:6px;font-weight:600}
.dash-g{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px;max-width:1100px}@media (max-width:900px){.dash-g{grid-template-columns:1fr}}
.quick{display:grid;gap:8px}.quick button{text-align:left;justify-content:flex-start}
.dash-foot{margin-top:18px;color:var(--muted);font-size:13.5px}`;
  document.head.appendChild(s); })();
// remember which groups are open; show a dot on a closed group when something inside it needs attention
document.addEventListener('toggle', (e) => { const d = e.target; if (!d.matches || !d.matches('nav.side details.ng')) return;
  let o = {}; try { o = JSON.parse(localStorage.getItem(NAV_KEY) || '{}'); } catch (x) { /* ignore */ } o[d.dataset.g] = d.open; try { localStorage.setItem(NAV_KEY, JSON.stringify(o)); } catch (x) { /* ignore */ } }, true);
document.addEventListener('click', (e) => { const tg = e.target.closest('nav.side .navtog'); if (tg) { e.preventDefault(); const n = tg.parentNode; n.classList.toggle('open'); tg.setAttribute('aria-expanded', n.classList.contains('open')); return; }
  const b = e.target.closest('nav.side .navbody button[data-v]'); if (b && window.innerWidth <= 860) { const n = b.closest('nav.side'); n.classList.remove('open'); const t = n.querySelector('.navtog'); if (t) t.setAttribute('aria-expanded', 'false'); } });
function navDots() { document.querySelectorAll('nav.side details.ng').forEach((d) => { const dot = d.querySelector('.gdot'); if (dot) dot.hidden = ![...d.querySelectorAll('.badge')].some((b) => !b.hidden); });
  const cur = document.querySelector('nav.side button[aria-current=page]'); if (cur && cur.closest('details') && !cur.closest('details').open) cur.closest('details').open = true; }
const _refreshCounts = refreshCounts;
refreshCounts = async function () { const r = await _refreshCounts.apply(this, arguments); try { navDots(); } catch (e) { /* ignore */ } return r; };

VIEWS.dashboard = async (m) => {
  await refreshCounts();
  const c = COUNTS || {}, n = (p) => api(p).then((r) => r.length).catch(() => 0), since = new Date(Date.now() - 7 * 864e5).toISOString();
  const [stockOpen, emailsBad, socialDrafts, leads, units, seoRun, newApps] = await Promise.all([
    n('stock_orders?select=id&status=in.(awaiting_payment,held)'), n('email_outbox?select=id&status=eq.failed&created_at=gte.' + since), n('social_posts?select=id&status=eq.draft'),
    api('leads?select=code,kind,name,status,created_at&order=created_at.desc&limit=6').catch(() => []), api('container_stock?select=qty&show=eq.true').catch(() => []), api('seo_audit_runs?select=high&finished_at=not.is.null&error=is.null&order=started_at.desc&limit=1').then((r) => (r[0] || {}).high || 0).catch(() => 0), n('job_applications?select=id&status=eq.new')]);
  const todo = [['leads', c.leads_new, 'new lead', 'new leads'], ['stock', stockOpen, 'reservation or invoice to follow up', 'reservations and invoices to follow up'], ['quotes', c.quotes_review, 'quote to review', 'quotes to review'],
    ['orders', c.orders_pending, 'materials order pending', 'materials orders pending'], ['builds', c.variations_pending, 'variation waiting for the client', 'variations waiting for the client'],
    ['builds', c.messages_7d, 'client message this week', 'client messages this week'], ['social', socialDrafts, 'social post to approve', 'social posts to approve'], ['emails', emailsBad, 'email that failed this week', 'emails that failed this week'],
    ['careers', newApps, 'new job application', 'new job applications'], ['seo', seoRun, 'important SEO problem on the site', 'important SEO problems on the site'], ['designs', c.designs_review, '3D design to review', '3D designs to review'], ['catalogue', c.review, 'product to check', 'products to check'], ['catalogue', c.low_stock, 'item low on stock', 'items low on stock']].filter((t) => t[1] > 0);
  const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const inYard = units.reduce((a, u) => a + (u.qty || 0), 0);
  m.innerHTML = `<div class="dash-h"><div><p class="eb">${esc(new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${hello}</h1></div>
      <div class="tools"><a class="btn line" href="/" target="_blank" rel="noopener">Open the website</a></div></div>
    <h2 style="font-size:17px;margin:0 0 10px">Needs you</h2>
    ${todo.length ? `<div class="todo">${todo.map(([v, k, one, many]) => `<button type="button" data-go="${v}"><span class="n">${k}</span><span class="l">${esc(k === 1 ? one : many)}</span><span class="go">Open →</span></button>`).join('')}</div>`
      : '<p class="allclear">Nothing is waiting for you. All clear.</p>'}
    <div class="dash-g"><section class="card"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><h2 style="margin:0 0 10px">Latest leads</h2><button type="button" class="btn line sm" data-go="leads">All leads</button></div>
        ${leads.length ? `<table>${leads.map((r) => `<tr><td>${esc(r.name)}<br><span class="small muted">${esc(String(r.kind || '').replace('_', ' '))} · ${when(r.created_at)}</span></td><td style="text-align:right">${pill(r.status)}</td></tr>`).join('')}</table>` : '<p class="muted small">No leads yet.</p>'}</section>
      <section class="card"><h2 style="margin:0 0 10px">Quick actions</h2><div class="quick">
        <button type="button" class="btn line" data-go="stock">Add or update stock</button><button type="button" class="btn line" data-go="quickwork">Add a project with photos</button>
        <button type="button" class="btn line" data-go="social">Write a social post</button><button type="button" class="btn line" data-go="blog">Write a blog post</button></div></section></div>
    <p class="dash-foot">${inYard} unit${inYard === 1 ? '' : 's'} in stock · ${c.works || 0} projects published · ${c.subscribers || 0} newsletter subscribers</p>`;
  m.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
};
