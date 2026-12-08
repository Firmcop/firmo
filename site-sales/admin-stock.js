// ---------- Stock for sale: containers as they are and ready-made units, a photo folder per unit, reservations and invoices (added by site-sales/overlay.py) ----------
// Buyers on /containers reserve (deposit holds the unit 24 h once confirmed here) or buy; each gets a proforma invoice.
const STK_STATUS = { awaiting_payment: ['Awaiting payment', '#FFF1D6', '#6B4A00'], held: ['Deposit in · held', '#E4F2E8', '#1E5B33'], paid: ['Paid', '#E4F2E8', '#1E5B33'], expired: ['Expired', '#EEEFF0', '#55585E'], cancelled: ['Cancelled', '#EEEFF0', '#55585E'] };
const stkPath = (u) => String(u || '').replace(/^.*\/storage\/v1\/object\/public\/media\//, '');
const stkThumb = (p) => (window.FC_SUPA || {}).url + '/storage/v1/render/image/public/media/' + p + '?width=240&quality=60';
VIEWS.stock = async (m) => {
  const [units, orders, sets] = await Promise.all([
    api('container_stock?select=*&order=sort.asc,size.asc'),
    api('stock_orders?select=*&order=created_at.desc&limit=200'),
    api("site_settings?select=key,value&or=(key.like.shop_*,key.eq.erp_last_sync)").then((r) => Object.fromEntries(r.map((x) => [x.key, x.value]))).catch(() => ({}))]);
  let sync = {}; try { sync = JSON.parse(sets.erp_last_sync || '{}'); } catch (e) { /* not synced yet */ }
  const erp = units.filter((u) => u.source === 'erp' && u.qty > 0), gone = units.filter((u) => u.source === 'erp' && u.qty < 1), manual = units.filter((u) => u.source !== 'erp');
  const grp = {}; erp.forEach((u) => { const k = [u.size, u.type, u.condition].join(' · '); (grp[k] = grp[k] || []).push(u); });
  const ago = (t) => { const mn = Math.round((Date.now() - new Date(t)) / 60000); return mn < 1 ? 'just now' : mn < 60 ? mn + ' min ago' : when(t); };
  const held = (u) => orders.filter((o) => o.stock_id === u.id && o.status === 'held' && new Date(o.hold_until) > new Date()).reduce((a, o) => a + o.qty, 0);
  const open = orders.filter((o) => o.status === 'awaiting_payment' || o.status === 'held');
  const badge = (st) => { const s = STK_STATUS[st] || [st, '#EEE', '#333']; return `<span class="small" style="background:${s[1]};color:${s[2]};padding:3px 8px;border-radius:3px;font-weight:600;white-space:nowrap">${esc(s[0])}</span>`; };
  m.innerHTML = `<div class="top"><div><p class="eb">Website · Containers for sale</p><h1>Stock for sale</h1></div><div class="tools"><button class="btn" id="snew">Add a container</button><button class="btn" id="snewu">Add a ready-made unit</button><button class="btn line" id="ssync">Sync from Portal now</button><button class="btn line" id="sset">Invoice settings</button></div></div>
    <p class="muted" style="margin-top:0;max-width:820px">What is listed here shows on the Containers page: containers as they are, and finished units ready to go (a studio house, an office, stalls). Buyers can <b>reserve</b> (they pay a ${esc(sets.shop_deposit_pct || '10')}% deposit; once you confirm it the unit is held for 24 hours) or <b>buy now</b>. Each gets a proforma invoice. Confirm payments below; a unit marked paid comes off stock. Holds and unpaid invoices lapse on their own.</p>
    <h2 style="font-size:18px;margin:18px 0 8px">Reservations and invoices ${open.length ? `<span class="small muted">· ${open.length} open</span>` : ''}</h2>
    ${orders.length ? `<div class="tablewrap"><table><thead><tr><th>Invoice</th><th>Buyer</th><th>Unit</th><th class="n">Due now</th><th class="n">Total</th><th>Status</th><th></th></tr></thead><tbody>
      ${orders.map((o) => `<tr data-o="${esc(o.id)}"><td><b>${esc(o.code)}</b><br><span class="small muted">${o.kind === 'reserve' ? 'Reserve' : 'Buy'} · ${when(o.created_at)}</span></td>
        <td>${esc(o.name)}<br><a class="small" href="tel:${esc(o.phone)}">${esc(o.phone)}</a>${o.company ? '<br><span class="small muted">' + esc(o.company) + (o.kra_pin ? ' · ' + esc(o.kra_pin) : '') + '</span>' : ''}</td>
        <td class="small">${esc(o.qty > 1 ? o.qty + ' × ' : '')}${esc(o.item_name)}${o.site ? '<br><span class="muted">to ' + esc(o.site) + '</span>' : ''}</td>
        <td class="n">${kes(o.due_now)}</td><td class="n">${kes(o.total)}${o.vat ? '<br><span class="small muted">incl. VAT</span>' : ''}</td>
        <td>${badge(o.status === 'held' && new Date(o.hold_until) < new Date() ? 'expired' : o.status)}${o.status === 'held' ? '<br><span class="small muted">until ' + when(o.hold_until) + '</span>' : ''}</td>
        <td style="white-space:nowrap"><a class="btn line sm" href="/invoice/${esc(o.token)}" target="_blank" rel="noopener">Invoice</a>
          ${o.status === 'awaiting_payment' || o.status === 'expired' ? (o.kind === 'reserve' ? '<button class="btn sm" data-a="deposit">Deposit received</button>' : '') + '<button class="btn sm" data-a="paid">Paid in full</button>' : ''}
          ${o.status === 'held' ? '<button class="btn sm" data-a="paid">Paid in full</button><button class="btn line sm" data-a="extend">+24 h</button>' : ''}
          ${o.status !== 'paid' && o.status !== 'cancelled' ? '<button class="btn line sm" data-a="cancel">Cancel</button>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No reservations or invoices yet.</p>'}
    <h2 style="font-size:18px;margin:24px 0 4px">Containers from the yard <span class="small muted">· from the Portal ERP</span></h2>
    <p class="small" style="margin:0 0 10px;color:${sync.error ? '#8A1C1C' : 'var(--muted)'}">${sync.at ? (sync.error ? 'Last sync failed ' + ago(sync.at) + ': ' + esc(sync.error) : 'Updated ' + ago(sync.at) + ' · ' + (sync.in_feed || 0) + ' available containers in the ERP · syncs every 15 minutes.') : 'Not synced yet.'}
      The ERP decides which containers are for sale (available, Firmcop-owned, in the yard), with their numbers, size and grade. You set the price and photos here. A container sold or moved in the ERP leaves the website at the next sync.</p>
    ${erp.length ? `<div class="tablewrap"><table><thead><tr><th>Container</th><th>Photos</th><th class="n">Price, excl. VAT (KES)</th><th>Status</th></tr></thead><tbody id="etb">
      ${Object.entries(grp).map(([k, us]) => `<tr class="grph"><td colspan="4" style="background:var(--bg,#F4F1EA)"><b>${esc(k)}</b> <span class="small muted">· ${us.length} container${us.length === 1 ? '' : 's'} · ${us.filter((u) => u.price_kes).length} priced</span>
          <span style="float:right;display:inline-flex;gap:6px;align-items:center"><input class="gp" inputmode="numeric" placeholder="Price for all ${us.length}" style="width:150px" data-ids="${esc(us.map((u) => u.id).join(','))}"><button class="btn line sm" data-a="gprice">Set for all</button></span></td></tr>
        ${us.map((u) => `<tr data-u="${esc(u.id)}"><td><code style="font-weight:700">${esc(u.container_no)}</code></td><td style="cursor:pointer" data-a="edit">${u.photos.length ? `<img src="${esc(stkThumb(u.photos[0]))}" alt="" style="width:52px;height:39px;object-fit:cover;border-radius:3px;vertical-align:middle"> <span class="small muted">${u.photos.length}</span>` : '<button class="btn line sm" data-a="edit">Add photos</button>'}</td>
          <td class="n"><input class="up" inputmode="numeric" value="${u.price_kes ? Math.round(u.price_kes) : ''}" placeholder="Ask for price" style="width:130px;text-align:right"></td>
          <td class="small">${held(u) ? 'Reserved' : u.show ? (u.price_kes ? 'On sale' : 'Shown, ask for price') : '<span class="muted">Hidden</span>'} <button class="btn line sm" data-a="edit">Edit</button></td></tr>`).join('')}`).join('')}</tbody></table></div>` : '<p class="muted">No containers from the ERP yet. Press Sync from Portal now.</p>'}
    ${gone.length ? `<p class="small muted" style="margin:8px 0 0">${gone.length} container${gone.length === 1 ? ' is' : 's are'} no longer available in the ERP (sold, allocated or gone out) and not on the website.</p>` : ''}
    <h2 style="font-size:18px;margin:24px 0 8px">Added by hand <span class="small muted">· ready-made units and anything not in the ERP · tap to edit</span></h2>
    <div class="tablewrap"><table><thead><tr><th>Photos</th><th>Unit</th><th class="n">In yard</th><th class="n">Free now</th><th class="n">Price (excl. VAT)</th><th>On website</th><th>Checked</th></tr></thead><tbody id="stb">
      ${manual.map((u) => `<tr data-u="${esc(u.id)}" style="cursor:pointer"><td>${u.photos.length ? `<img src="${esc(stkThumb(u.photos[0]))}" alt="" style="width:64px;height:48px;object-fit:cover;border-radius:3px;vertical-align:middle"> <span class="small muted">${u.photos.length}</span>` : '<span class="small muted">none</span>'}</td>
        <td><b>${esc(u.size)}${u.type ? ' · ' + esc(u.type) : ''}</b><br><span class="small muted">${u.category === 'unit' ? 'Ready-made' + (u.also_on ? ' · also on ' + esc({ cabins: 'Pods & Cabins', aframes: 'A-Frames', steel: 'Steel' }[u.also_on] || '') : '') + ' · ' : ''}${esc(u.condition || '')}</span></td><td class="n">${u.qty}</td><td class="n">${Math.max(0, u.qty - held(u))}</td>
        <td class="n">${u.price_kes ? kes(u.price_kes) : '<span class="small muted">Ask for price</span>'}</td><td>${u.show && u.qty > 0 ? 'Yes' : '<span class="muted">No</span>'}</td><td class="small">${esc(u.checked_on || '')}</td></tr>`).join('')}</tbody></table></div>`;
  m.querySelectorAll('tr[data-o] [data-a]').forEach((b) => b.onclick = async (e) => {
    e.stopPropagation(); const a = b.dataset.a, o = orders.find((x) => x.id === b.closest('tr').dataset.o);
    const ask = { deposit: 'Deposit received? The unit is held 24 h', paid: 'Paid in full? The unit comes off stock', cancel: 'Cancel this order?', extend: 'Hold 24 h more?' }[a];
    if (!confirmInline(b, ask)) return;
    try { await rpc('stock_order_set', { _id: o.id, _action: a }); toast(o.code + ': ' + { deposit: 'held for 24 hours', paid: 'marked paid', cancel: 'cancelled', extend: 'held 24 hours more' }[a]); VIEWS.stock(m); }
    catch (ex) { toast(ex.message, true); }
  });
  const edit = (u, cat) => {
    u = u || { category: cat || 'container', size: '', type: cat === 'unit' ? '' : 'Dry container', condition: cat === 'unit' ? 'New build' : '', details: '', qty: 1, price_kes: null, notes: '', photos: [], show: true, sort: (units.length + 1), checked_on: new Date().toISOString().slice(0, 10) };
    const photos = u.photos.slice(); let busyUp = 0;
    const U = (u.category || 'container') === 'unit', E = u.source === 'erp', ro = E ? ' readonly style="background:#F1F2F3"' : '';
    const d = drawer(E ? 'Container ' + u.container_no : u.id ? u.size + (u.type ? ' · ' + u.type : '') : U ? 'New ready-made unit' : 'New container', U ? 'Ready-made unit for sale' : 'Container for sale', `<form class="f" id="uf">
      ${E ? `<p class="wide small" style="margin:0;padding:10px 12px;background:#F1F2F3;border-radius:4px">From the Portal ERP: number, size, type and grade come from there and update on every sync. Set the price, photos and notes here.</p>` : ''}
      <label class="fl wide"${E ? ' style="display:none"' : ''}>What is it<select name="category"><option value="container"${U ? '' : ' selected'}>A container as it is</option><option value="unit"${U ? ' selected' : ''}>A ready-made unit (studio house, office, stalls…)</option></select></label>
      <label class="fl">Size<input name="size" value="${esc(u.size)}"${ro} placeholder="${U ? 'e.g. 20 ft' : 'e.g. 40 ft high cube'}" required></label>
      <label class="fl">${U ? 'What it is' : 'Type'}<input name="type" value="${esc(u.type || '')}"${ro} placeholder="${U ? 'e.g. Studio house, Office, 5-door stalls' : 'e.g. Dry container, Reefer'}"></label>
      <label class="fl">Condition<input name="condition" value="${esc(u.condition || '')}"${ro} placeholder="${U ? 'e.g. New build, Used, refurbished' : 'e.g. One-trip, Used cargo-worthy'}"></label>
      <label class="fl"${E ? ' style="display:none"' : ''}>Units in the yard<input name="qty" type="number" min="0" step="1" value="${u.qty}"></label>
      <label class="fl">Price, excl. VAT (KES)<input name="price" inputmode="numeric" value="${u.price_kes ? Math.round(u.price_kes) : ''}" placeholder="blank = Ask for price"></label>
      <label class="fl">Checked on<input name="checked_on" type="date" value="${esc(u.checked_on || '')}"></label>
      <label class="fl wide">Notes for buyers <span class="small muted">optional</span><input name="notes" value="${esc(u.notes || '')}" maxlength="300" placeholder="${U ? 'e.g. Ready to deliver this week' : 'e.g. Repainted blue, new door seals'}"></label>
      ${U ? `<label class="fl wide">Also show on <span class="small muted">it always shows on Containers</span><select name="also_on"><option value="">Containers page only</option>${[['cabins', 'Pods & Cabins'], ['aframes', 'A-Frames'], ['steel', 'Steel Structures']].map(([k, l]) => `<option value="${k}"${u.also_on === k ? ' selected' : ''}>${l} page too</option>`).join('')}</select></label>` : ''}
      <label class="fl wide">What it comes with <span class="small muted">optional; buyers open this on the card</span><textarea name="details" rows="4" maxlength="1200" placeholder="e.g. Insulated walls and roof, 1 window, lockable door, sockets and lights, floor finish">${esc(u.details || '')}</textarea></label>
      <label class="fl"><span><input type="checkbox" name="show" ${u.show ? 'checked' : ''}> Show on the website</span></label><label class="fl">Order in the list<input name="sort" type="number" value="${u.sort || 0}"></label>
      <div class="wide"><p class="small" style="margin:6px 0"><b>Photo folder</b> <span class="muted">· the first photo is the cover; the website adds the Firmcop watermark</span></p>
        <div id="uph" style="display:flex;flex-wrap:wrap;gap:8px"></div>
        <label class="btn line" style="margin-top:8px;display:inline-flex">Add photos<input type="file" accept="image/*" multiple hidden id="ufile"></label> <span class="small muted" id="ust"></span></div>
      <div class="wide tools"><button class="btn" type="submit">Save</button>${u.id ? '<button class="btn line" type="button" id="udel">Delete unit</button>' : ''}</div></form>`);
    const f = $('#uf', d.el), box = $('#uph', d.el);
    const draw = () => { box.innerHTML = photos.map((p, i) => `<div style="position:relative;width:104px"><img src="${esc(stkThumb(p))}" alt="" style="width:104px;height:78px;object-fit:cover;border-radius:3px;${i ? '' : 'outline:3px solid var(--orange,#F26419)'}">
        <div style="display:flex;gap:4px;margin-top:4px">${i ? `<button type="button" class="btn line sm" data-cv="${i}" title="Make cover">Cover</button>` : '<span class="small muted" style="padding:6px 4px">Cover</span>'}<button type="button" class="btn line sm" data-rm="${i}" aria-label="Remove photo">✕</button></div></div>`).join('') || '<span class="small muted">No photos yet.</span>';
      $('#ust', d.el).textContent = busyUp ? 'Uploading ' + busyUp + '…' : ''; };
    draw();
    box.onclick = (e) => { const c = e.target.closest('[data-cv]'), r = e.target.closest('[data-rm]');
      if (c) { const [p] = photos.splice(Number(c.dataset.cv), 1); photos.unshift(p); draw(); } if (r) { photos.splice(Number(r.dataset.rm), 1); draw(); } };
    $('#ufile', d.el).onchange = async (e) => { const files = [...e.target.files]; e.target.value = ''; busyUp += files.length; draw();
      const folder = 'stock/' + (u.id || 'new-' + Date.now().toString(36));
      for (const file of files) { try { photos.push(stkPath(await uploadFile(await qwShrink(file), folder))); } catch (ex) { toast(ex.message, true); } busyUp--; draw(); } };
    f.onsubmit = async (e) => { e.preventDefault(); if (busyUp) return toast('Wait for the photos to finish uploading', true);
      const price = Number(String(f.price.value).replace(/[^\d.]/g, ''));
      const row = { category: f.category.value, also_on: f.category.value === 'unit' && f.also_on ? (f.also_on.value || null) : null, details: f.details.value.trim() || null, size: f.size.value.trim(), type: f.type.value.trim() || null, condition: f.condition.value.trim() || null, qty: Math.max(0, parseInt(f.qty.value, 10) || 0),
        price_kes: price > 0 ? price : null, notes: f.notes.value.trim() || null, show: f.show.checked, sort: parseInt(f.sort.value, 10) || 0, checked_on: f.checked_on.value || null, photos, updated_at: new Date().toISOString() };
      if (E) ['category', 'size', 'type', 'condition', 'qty', 'also_on'].forEach((k) => delete row[k]);   // the ERP owns these
      else if (!row.size) return toast('Give the size, e.g. 20 ft', true);
      try { if (u.id) await api('container_stock?id=eq.' + u.id, { method: 'PATCH', body: row }); else await api('container_stock', { method: 'POST', body: row });
        toast('Saved'); d.close(); VIEWS.stock(m); } catch (ex) { toast(ex.message, true); } };
    if ($('#udel', d.el)) $('#udel', d.el).onclick = async (e) => { if (!confirmInline(e.target, 'Delete this unit?')) return;
      try { await api('container_stock?id=eq.' + u.id, { method: 'DELETE' }); toast('Deleted'); d.close(); VIEWS.stock(m); } catch (ex) { toast(ex.message, true); } };
  };
  $('#stb', m).onclick = (e) => { const tr = e.target.closest('tr[data-u]'); if (tr) edit(units.find((x) => x.id === tr.dataset.u)); };
  const num = (v) => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return n > 0 ? n : null; };
  if ($('#etb', m)) {
    $('#etb', m).onclick = async (e) => {
      const ed = e.target.closest('[data-a="edit"]'); if (ed) { const tr = ed.closest('tr[data-u]'); if (tr) edit(units.find((x) => x.id === tr.dataset.u)); return; }
      const g = e.target.closest('[data-a="gprice"]'); if (!g) return;
      const inp = g.parentNode.querySelector('.gp'), price = num(inp.value), ids = inp.dataset.ids.split(',');
      if (!price) return toast('Type the price first, e.g. 350000', true);
      if (!confirmInline(g, 'Set KES ' + FC.fmt(price) + ' for all ' + ids.length + '?')) return;
      try { await rpc('stock_set_prices', { _ids: ids, _price: price }); toast('Price set for ' + ids.length + ' containers'); VIEWS.stock(m); } catch (ex) { toast(ex.message, true); } };
    $('#etb', m).onchange = async (e) => { const inp = e.target.closest('input.up'); if (!inp) return; const tr = inp.closest('tr[data-u]'), price = num(inp.value);
      try { await api('container_stock?id=eq.' + tr.dataset.u, { method: 'PATCH', body: { price_kes: price, updated_at: new Date().toISOString() } }); inp.value = price ? Math.round(price) : ''; toast(price ? 'Price saved' : 'Price cleared: Ask for price'); }
      catch (ex) { toast(ex.message, true); } };
  }
  $('#ssync', m).onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Syncing…';
    try { const cfg = window.FC_SUPA, t = await FC.auth.token();
      const r = await fetch(cfg.url + '/functions/v1/erp-sync', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sync failed (' + r.status + ')');
      toast(`Synced: ${j.in_feed} in the ERP · ${j.added} new · ${j.removed} gone`); VIEWS.stock(m); } catch (ex) { toast(ex.message, true); b.disabled = false; b.textContent = 'Sync from Portal now'; } };
  $('#snew', m).onclick = () => edit(null, 'container');
  $('#snewu', m).onclick = () => edit(null, 'unit');
  $('#sset', m).onclick = () => {
    const F = [['shop_company', 'Company name on invoices'], ['shop_kra_pin', 'KRA PIN'], ['shop_paybill', 'M-Pesa Paybill'], ['shop_paybill_account', 'Paybill account number'],
      ['shop_deposit_pct', 'Reservation deposit (% of total)'], ['shop_vat_rate', 'VAT rate (%)'], ['shop_bank', 'Bank transfer details (bank, branch, account name and number); blank = not shown']];
    const d = drawer('Invoice settings', 'Containers for sale', `<form class="f" id="isf">${F.map(([k, l]) => k === 'shop_bank' ? `<label class="fl wide">${esc(l)}<textarea name="${k}" rows="3">${esc(sets[k] || '')}</textarea></label>` : `<label class="fl">${esc(l)}<input name="${k}" value="${esc(sets[k] || '')}"></label>`).join('')}
      <div class="wide tools"><button class="btn" type="submit">Save</button></div></form>`);
    $('#isf', d.el).onsubmit = async (e) => { e.preventDefault(); const fm = e.target;
      try { await api('site_settings?on_conflict=key', { method: 'POST', body: F.map(([k, l]) => ({ key: k, label: l, value: String(fm[k].value).trim() })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        toast('Saved'); d.close(); VIEWS.stock(m); } catch (ex) { toast(ex.message, true); } };
  };
};
