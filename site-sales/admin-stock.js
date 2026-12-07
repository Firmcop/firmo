// ---------- Container stock: the Google Sheet behind "Container as it is" on /containers (added by site-sales/overlay.py) ----------
VIEWS.stock = async (m) => {
  const cur = await api('site_settings?select=value&key=eq.container_stock_sheet').then((r) => (r[0] || {}).value || '').catch(() => '');
  const load = () => fetch('/api/stock?t=' + Date.now()).then((r) => r.json()).catch(() => ({ error: 'Could not reach the website' }));
  m.innerHTML = `<div class="top"><div><p class="eb">Website</p><h1>Container stock</h1></div></div>
    <p class="muted" style="margin-top:0;max-width:760px">The Containers page lists the containers in the yard from a Google Sheet. Staff update the Sheet each day (on a phone is fine); the website picks up changes within about five minutes. Rows with <b>Show on website</b> = No, or Quantity 0, are hidden. Leave Price blank to show "Ask for price".</p>
    <div class="card" style="max-width:760px"><form class="f" id="sf">
      <label class="fl wide">Google Sheet link<input name="link" value="${esc(cur)}" placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0"></label>
      <p class="small muted wide" style="margin:0">In the Sheet: Share → General access → <b>Anyone with the link</b> → <b>Viewer</b>. Only people you add as editors can change it. Columns: Show on website (Yes/No) · Size · Type · Condition · Quantity · Price (KES) · Photo link (a Google Drive photo shared the same way) · Notes · Checked on (YYYY-MM-DD).</p>
      <div class="wide tools"><button class="btn" type="submit">Save link</button><button class="btn line" type="button" id="schk">Check what the website shows</button></div></form></div>
    <div id="sout" style="margin-top:16px;max-width:980px"></div>`;
  const show = async () => {
    const out = $('#sout', m); out.innerHTML = '<p class="muted">Reading the Sheet…</p>'; const s = await load();
    if (s.error) { out.innerHTML = `<p class="card small" style="background:#FFF6E5;border-color:#E9C98A">${esc(s.error)}</p>`; return; }
    if (!s.configured) { out.innerHTML = '<p class="muted">No Sheet linked yet. The Containers page shows the plain size list.</p>'; return; }
    out.innerHTML = `<p class="small muted">${s.items.length} item${s.items.length === 1 ? '' : 's'} shown on the website${s.updated ? ' · latest "Checked on" ' + esc(s.updated) : ' · add dates in "Checked on" so buyers see when stock was last checked'}</p>
      ${s.items.length ? `<div class="tablewrap"><table><thead><tr><th>Size and type</th><th>Condition</th><th class="n">Qty</th><th class="n">Price</th><th>Photo</th></tr></thead><tbody>
        ${s.items.map((x) => `<tr><td><b>${esc(x.size)}</b>${x.type ? '<br><span class="small muted">' + esc(x.type) + '</span>' : ''}</td><td class="small">${esc(x.condition || '')}</td><td class="n">${x.qty == null ? '' : x.qty}</td><td class="n">${x.price ? kes(x.price) : '<span class="muted small">Ask for price</span>'}</td><td>${x.photo ? `<img src="/api/wm?g=${encodeURIComponent(x.photo)}&w=240" alt="" style="width:64px;height:48px;object-fit:cover;border-radius:3px">` : '<span class="small muted">none</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing to show: every row is hidden, sold out, or missing a Size.</p>'}`;
  };
  $('#sf', m).onsubmit = async (e) => { e.preventDefault(); const v = e.target.link.value.trim();
    if (v && !/docs\.google\.com\/spreadsheets\/d\//.test(v)) return toast('Paste the link of a Google Sheet', true);
    try { await api('site_settings?on_conflict=key', { method: 'POST', body: [{ key: 'container_stock_sheet', label: 'Container stock Google Sheet', value: v }], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); toast('Saved'); setTimeout(show, 1500); }
    catch (ex) { toast(ex.message, true); } };
  $('#schk', m).onclick = show;
  if (cur) show();
};
