// ---------- Edit, hide and delete designs and products (added by site-sales/overlay.py) ----------
// A bar at the top of every product drawer: whether it is on the website, Hide / Show (Approve for new designs), and Delete.
// Delete first shows what links to the product (projects, blog posts, investment listings), removes those links, and for a
// design that was on the website adds a redirect from its old page to /designs so visitors and Google do not hit a dead page.
// Also: category and status filters on Designs, and the website label (Photo, 3D render...) of each picture in the Photos tab.
const PD_KINDS = [['', 'Label: automatic'], ['Photo|exterior', 'Photo, outside'], ['Photo|interior', 'Photo, inside'], ['3D render|exterior', '3D render, outside'],
  ['3D render|interior', '3D render, inside'], ['Floor plan|plan', 'Floor plan or drawing'], ['AI illustration|exterior', 'AI illustration']];
const pdIsDesign = (p) => ['building', 'design'].includes(p.kind);
// a category and everything under it
function pdCatIds(id) { const out = [id]; for (let i = 0; i < out.length; i++) CATS.filter((c) => c.parent_id === out[i]).forEach((c) => out.push(c.id)); return out; }
function pdCatOptions() { return CATS.filter((c) => (c.scopes || []).includes('collection')).map((c) => [c.id, catPath(c.id)]).sort((a, b) => a[1].localeCompare(b[1])).map(([id, l]) => `<option value="${esc(id)}">${esc(l)}</option>`).join(''); }

function productBar(d, p, reload, rerender) {
  const des = pdIsDesign(p), bar = document.createElement('div');
  bar.className = 'tools pbar'; bar.style.cssText = 'margin:10px 0 0;align-items:center;flex-wrap:wrap';
  bar.innerHTML = (p.published ? '<span class="pill yes">On the website</span><button type="button" class="btn sm line" data-hide>Hide from the website</button>'
    : des ? '<span class="pill due">Waiting for approval: hidden from the website</span><button type="button" class="btn sm" data-approve>Approve and publish</button>'
      : '<span class="pill">Hidden from the website</span><button type="button" class="btn sm" data-approve>Show on the website</button>')
    + '<span style="flex:1"></span><button type="button" class="btn sm line danger" data-pdel>Delete…</button><div class="pdel wide" hidden style="flex-basis:100%"></div>';
  d.el.prepend(bar);
  const setPub = async (b, v, msg) => { b.disabled = true; const r = await guard(api('catalog_products?id=eq.' + p.id, { method: 'PATCH', body: { published: v }, headers: { Prefer: 'return=representation' } }), msg); if (r) Object.assign(p, r[0]); reload(); rerender(); };
  const ap = $('[data-approve]', bar); if (ap) ap.onclick = () => setPub(ap, true, des ? 'Approved: it is now on the website' : 'It is on the website now');
  const hd = $('[data-hide]', bar); if (hd) hd.onclick = () => setPub(hd, false, 'Hidden: it is off the website and kept here');
  $('[data-pdel]', bar).onclick = async (e) => {
    const box = $('.pdel', bar); if (!box.hidden) { box.hidden = true; return; }
    e.target.disabled = true; const s = encodeURIComponent(p.slug);
    const [works, posts, inv] = await Promise.all([api('works?select=id,title,product_slugs&product_slugs=cs.{' + s + '}').catch(() => []),
      api('blog_posts?select=id,title,related_products&related_products=cs.{' + s + '}').catch(() => []), api('investment_opportunities?select=id,name&product_slug=eq.' + s).catch(() => [])]);
    e.target.disabled = false;
    const links = [].concat(works.map((x) => 'project “' + x.title + '”'), posts.map((x) => 'blog post “' + x.title + '”'), inv.map((x) => 'investment listing “' + x.name + '”'));
    box.hidden = false;
    box.innerHTML = `<div class="card" style="margin:8px 0 0;border-color:#C0392B"><p style="margin:0 0 6px"><b>Delete “${esc(p.name)}” for good?</b> This cannot be undone.</p>
      <p class="small" style="margin:0 0 6px">Its photo list, captions, options and price rules are deleted with it. The picture files stay in the Media library.${p.published && des ? ' Its page on the website will send visitors to the Designs list.' : ''}</p>
      ${links.length ? `<p class="small" style="margin:0 0 6px">It is linked from ${links.map(esc).join(', ')}. Those links will be removed.</p>` : ''}
      <p class="small muted" style="margin:0 0 8px">${p.published ? 'To take it off the website but keep it, use "Hide from the website" instead.' : 'It is already hidden from the website; keeping it costs nothing.'}</p>
      <div class="tools"><button type="button" class="btn sm danger" data-yes>Delete for good</button>${p.published ? '<button type="button" class="btn sm line" data-hide2>Hide instead</button>' : ''}<button type="button" class="btn sm line" data-no>Cancel</button></div></div>`;
    $('[data-no]', box).onclick = () => { box.hidden = true; };
    const h2 = $('[data-hide2]', box); if (h2) h2.onclick = () => setPub(h2, false, 'Hidden: it is off the website and kept here');
    $('[data-yes]', box).onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        await Promise.all([].concat(
          works.map((x) => api('works?id=eq.' + x.id, { method: 'PATCH', body: { product_slugs: (x.product_slugs || []).filter((y) => y !== p.slug) } })),
          posts.map((x) => api('blog_posts?id=eq.' + x.id, { method: 'PATCH', body: { related_products: (x.related_products || []).filter((y) => y !== p.slug) } })),
          inv.map((x) => api('investment_opportunities?id=eq.' + x.id, { method: 'PATCH', body: { product_slug: null } }))));
        await api('catalog_products?id=eq.' + p.id, { method: 'DELETE' });
        if (p.published && des) await api('seo_redirects', { method: 'POST', body: { source_path: '/designs/' + p.slug, destination_path: '/designs', status_code: 301, active: true, notes: 'Design “' + p.name + '” deleted ' + new Date().toISOString().slice(0, 10) } }).catch(() => {});
        toast('Deleted “' + p.name + '”'); d.close(); reload(); if (typeof refreshCounts === 'function') refreshCounts();
      } catch (ex) { toast(ex.message, true); ev.target.disabled = false; }
    };
  };
}

// Photos tab: what each picture is, which sets its label on the website (saved in catalog_products.image_kinds)
function productKindsMedia(box, p, media) {
  if (!pdIsDesign(p)) return;
  const kinds = p.image_kinds || {};
  box.querySelectorAll('tr[data-id]').forEach((tr) => {
    const x = media.find((mm) => mm.id === tr.dataset.id); if (!x || x.kind === 'model') return;
    const cap = tr.querySelector('[data-k=caption]'); if (!cap) return;
    const k = kinds[x.url], cur = k ? k.label + '|' + k.view : '';
    cap.insertAdjacentHTML('afterend', `<select data-ik aria-label="Website label for this picture" style="display:block;margin-top:4px;width:100%;min-height:32px;font-size:12.5px">${PD_KINDS.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
    tr.querySelector('[data-ik]').onchange = async (e) => {
      const next = Object.assign({}, p.image_kinds || {});
      if (e.target.value) { const [label, view] = e.target.value.split('|'); next[x.url] = { label, view }; } else delete next[x.url];
      const r = await guard(api('catalog_products?id=eq.' + p.id, { method: 'PATCH', body: { image_kinds: next }, headers: { Prefer: 'return=representation' } }), 'Label saved');
      if (r) Object.assign(p, r[0]);
    };
  });
}
