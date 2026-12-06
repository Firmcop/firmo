// ---------- Starting prices: the only prices the public site shows (added by site-sales/overlay.py) ----------
VIEWS.prices = async (m) => {
  const rows = await api('catalog_products?select=id,slug,name,kind,base_price,price_from_kes,price_scope,price_approved_at,category:catalog_categories(name)&published=eq.true&kind=in.(building,design)&order=name.asc&limit=400');
  const shown = rows.filter((r) => r.price_approved_at && r.price_from_kes), admin = ME.role === 'admin';
  const tr = (r) => `<tr data-slug="${esc(r.slug)}" style="cursor:pointer"><td><b>${esc(r.name)}</b><br><span class="small muted">${esc(r.category ? r.category.name : r.kind)}</span></td>
    <td class="n">${r.price_approved_at && r.price_from_kes ? '<b>' + kes(r.price_from_kes) + '</b>' : '<span class="muted small">Request an estimate</span>'}</td>
    <td class="small">${esc(r.price_scope || '')}</td><td class="small">${r.price_approved_at ? when(r.price_approved_at) : ''}</td>
    <td class="n small muted">${r.base_price ? kes(r.base_price) : ''}</td></tr>`;
  m.innerHTML = `<div class="top"><div><p class="eb">Website</p><h1>Starting prices</h1></div><div class="tools"><input class="q" type="search" placeholder="Search designs" aria-label="Search designs"></div></div>
    <p class="muted" style="margin-top:0">A design shows a price on the website only after an admin approves it here, always with what the price includes. Every other design shows "Request a project estimate". The engine estimate on the right is internal and never shown.</p>
    ${admin ? '' : '<p class="card small" style="background:#FFF6E5;border-color:#E9C98A">Only an admin can approve or change starting prices.</p>'}
    <div class="tiles"><div class="tile"><b style="font-size:26px">${shown.length}</b><br><span class="small muted">designs with a published price</span></div><div class="tile"><b style="font-size:26px">${rows.length - shown.length}</b><br><span class="small muted">showing "Request an estimate"</span></div></div>
    <div class="tablewrap"><table><thead><tr><th>Design</th><th class="n">Price on the website</th><th>What it includes</th><th>Approved</th><th class="n">Engine estimate (internal)</th></tr></thead><tbody id="ptb">${rows.map(tr).join('')}</tbody></table></div>`;
  $('.q', m).oninput = (e) => { const q = e.target.value.toLowerCase(); m.querySelectorAll('#ptb tr').forEach((x) => { x.hidden = q && !x.textContent.toLowerCase().includes(q); }); };
  m.querySelectorAll('#ptb tr').forEach((x) => x.onclick = () => {
    const r = rows.find((y) => y.slug === x.dataset.slug), on = !!(r.price_approved_at && r.price_from_kes);
    drawer(r.name, 'Starting price', `<form class="f" id="pf">
      <label class="fl">Starting price (KES)<input name="price" inputmode="numeric" value="${on ? esc(String(Math.round(r.price_from_kes))) : ''}" placeholder="e.g. 1980000" ${admin ? '' : 'disabled'}></label><span></span>
      <label class="fl wide">What the starting price includes<textarea name="scope" rows="3" ${admin ? '' : 'disabled'} placeholder="e.g. The building as shown, fabricated in our Utawala yard with standard finishes, doors, windows and wiring. Delivery, foundations, connections and VAT are priced for your site.">${esc(r.price_scope || '')}</textarea><span class="small muted">Shown under the price on the design page. Say what is in and what is priced separately.</span></label>
      ${r.base_price ? `<p class="small muted wide" style="margin:0">Engine estimate for reference (not shown): ${kes(r.base_price)}</p>` : ''}
      ${admin ? `<div class="wide tools"><button class="btn" type="submit">${on ? 'Save and keep published' : 'Approve and publish'}</button>${on ? '<button class="btn line" type="button" id="prm">Remove price</button>' : ''}</div>` : ''}</form>`, (d) => {
      const f = $('#pf', d.el); if (!f || !admin) return;
      f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true;
        try { const n = Number(String(f.price.value).replace(/[^\d.]/g, '')); if (!n) throw new Error('Enter the starting price in Kenya shillings');
          await rpc('site_set_starting_price', { _slug: r.slug, _price: n, _scope: f.scope.value }); toast('Published: from ' + kes(n)); d.close(); VIEWS.prices(m); }
        catch (ex) { toast(String(ex.message).replace(/^(price|scope): /, ''), true); } b.disabled = false; };
      if ($('#prm', d.el)) $('#prm', d.el).onclick = async (e) => { if (!confirmInline(e.target, 'Remove from the website?')) return;
        try { await rpc('site_set_starting_price', { _slug: r.slug, _price: null, _scope: null }); toast('Price removed: the design shows "Request an estimate" again'); d.close(); VIEWS.prices(m); } catch (ex) { toast(ex.message, true); } };
    });
  });
};
