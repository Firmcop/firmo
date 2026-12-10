// ---------- Clients: the "Trusted by" logo strip (added by site-sales/overlay.py) ----------
// Shown on the home page, Projects, the brand pages (by tag) and Quote. A client goes on the site only when
// "On the website" is ticked AND someone has confirmed the client agreed to be shown (the database enforces it).
const CL_TAGS = [['containers', 'Containers'], ['aframes', 'A-frames'], ['cabins', 'Pods and cabins'], ['steel', 'Steel']];
const clThumb = (u) => /\/storage\/v1\/object\/public\//.test(u || '') ? u.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + '?width=240&resize=contain' : u;

VIEWS.clients = async (m) => {
  const rows = await api('site_clients?select=*&order=sort.asc,name.asc');
  const status = (c) => c.published ? 'on_website' : c.permission_at ? 'ready' : 'needs_permission';
  m.innerHTML = `<div class="top"><div><p class="eb">Website · Clients</p><h1>Clients</h1></div><div class="tools"><button class="btn" type="button" id="cladd">Add a client</button></div></div>
    <p class="muted" style="max-width:760px">The "Trusted by" strip of client logos on the home page, Projects, the brand pages and Quote. A logo goes on the website only after you tick that the client agreed to be shown. Use a see-through PNG or SVG; with no logo, the name is shown instead (good for private homes: "Private home" and the town).</p>
    ${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Logo</th><th>Client</th><th>Shows on</th><th>Status</th><th class="n">Order</th></tr></thead><tbody id="cltb">
    ${rows.map((c) => `<tr data-c="${esc(c.id)}" style="cursor:pointer"><td>${c.logo_url ? `<img src="${esc(clThumb(c.logo_url))}" alt="" style="height:36px;max-width:120px;object-fit:contain;display:block">` : '<span class="small muted">Name only</span>'}</td>
      <td><b>${esc(c.name)}</b>${c.place ? `<br><span class="small muted">${esc(c.place)}</span>` : ''}</td>
      <td class="small">Home, Projects, Quote${(c.tags || []).length ? ', ' + (c.tags || []).map((t) => esc((CL_TAGS.find((x) => x[0] === t) || [t, t])[1])).join(', ') : ''}</td>
      <td>${pill(status(c))}</td><td class="n">${c.sort}</td></tr>`).join('')}</tbody></table></div>`
    : '<section class="card"><p style="margin:0">No clients yet. Press <b>Add a client</b>. Nothing shows on the website until at least one client is on it.</p></section>'}`;
  $('#cladd', m).onclick = () => edit(null);
  const tb = $('#cltb', m); if (tb) tb.onclick = (e) => { const tr = e.target.closest('tr[data-c]'); if (tr) edit(tr.dataset.c); };

  async function edit(id) {
    const c = id ? (await api('site_clients?select=*&id=eq.' + id))[0] : { name: '', tags: [], sort: (rows.length + 1) * 10, published: false };
    const works = await api('works?select=slug,title&published=eq.true&order=title.asc&limit=300').catch(() => []);
    let logo = c.logo_url || '', logoSource = c.logo_source || '';
    const linkIsProject = c.link && !/^https:/.test(c.link);
    const d = drawer(id ? c.name : 'New client', 'Clients', `<form class="f" id="clf" novalidate>
      <label class="fl wide">Client name<input name="name" required maxlength="120" value="${esc(c.name)}" placeholder="e.g. Kenya Power, or Private home"></label>
      <label class="fl wide">Town or detail <span class="small muted">(optional; shown under a name that has no logo)</span><input name="place" maxlength="80" value="${esc(c.place || '')}" placeholder="e.g. Nanyuki"></label>
      <div class="wide"><p style="margin:0 0 6px;font-weight:600">Logo</p>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div id="cllogo" style="width:180px;height:72px;border:1px solid #D5D7DA;border-radius:4px;display:grid;place-items:center;background:#fff"></div>
          <label class="btn line" style="position:relative;overflow:hidden">Upload<input type="file" id="clfile" accept="image/png,image/svg+xml,image/webp,image/jpeg" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>
          <button class="btn line" type="button" id="cllib">From the Library</button><button class="btn line" type="button" id="clnone">No logo</button></div>
        <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin-top:10px"><label class="fl" style="flex:1 1 260px;margin:0">Or get it from a link <span class="small muted">(the logo's image address, or the client's website)</span><input id="cllink" type="url" placeholder="https://" value="${esc(c.logo_source || '')}"></label><button class="btn line" type="button" id="clget">Get the logo</button></div>
        <p class="small muted" id="clsrc" style="margin:6px 0 0">${c.logo_source ? 'Logo from: <a href="' + esc(c.logo_source) + '" target="_blank" rel="noopener">' + esc(c.logo_source) + '</a>' : 'Best: the logo file the client sends you, see-through background, at least 300 px wide. From a link, we keep our own copy.'}</p></div>
      <label class="fl wide">Link <span class="small muted">(optional: the project you built for them, or their website)</span>
        <select name="linkp"><option value="">No link</option><option value="__url" ${c.link && !linkIsProject ? 'selected' : ''}>A website (type it below)</option>${works.map((w) => `<option value="${esc(w.slug)}" ${c.link === w.slug ? 'selected' : ''}>Project: ${esc(w.title)}</option>`).join('')}</select></label>
      <label class="fl wide" id="clurlw" ${c.link && !linkIsProject ? '' : 'hidden'}>Website<input name="url" type="url" placeholder="https://" value="${esc(c.link && !linkIsProject ? c.link : '')}"></label>
      <fieldset class="wide" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:4px">Also show it on these brand pages</legend>
        ${CL_TAGS.map(([k, l]) => `<label class="ck"><input type="checkbox" name="tag" value="${k}" ${(c.tags || []).includes(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}
        <p class="small muted" style="margin:2px 0 0">It always shows on the home page, Projects and Quote.</p></fieldset>
      <label class="fl">Order <span class="small muted">(lower comes first)</span><input name="sort" type="number" value="${esc(c.sort)}"></label>
      <section class="card wide" style="background:#FFF8F2;border-color:#F3C9A8"><h3 style="margin-top:0">Permission</h3>
        <label class="ck"><input type="checkbox" name="perm" ${c.permission_at ? 'checked' : ''}>The client agreed to be shown on our website</label>
        <label class="fl wide">How they agreed <span class="small muted">(for our records)</span><input name="permission_note" maxlength="200" value="${esc(c.permission_note || '')}" placeholder="e.g. Email from the site manager, 3 Dec 2026"></label>
        ${c.permission_at ? `<p class="small muted" style="margin:0">Confirmed ${esc(day(c.permission_at))}${c.permission_by ? ' by ' + esc(c.permission_by) : ''}.</p>` : ''}
        <label class="ck"><input type="checkbox" name="published" ${c.published ? 'checked' : ''}>On the website</label></section>
      <div class="wide tools"><button class="btn" type="submit">Save</button>${id ? '<button class="btn danger" type="button" id="cldel">Delete</button>' : ''}</div></form>`);
    const f = $('#clf', d.el), box = $('#cllogo', d.el);
    const show = () => { box.innerHTML = logo ? `<img src="${esc(clThumb(logo))}" alt="" style="max-width:160px;max-height:60px;object-fit:contain">` : `<span class="small muted">${esc(f.name.value || 'Name shown as text')}</span>`; };
    show(); f.name.oninput = () => { if (!logo) show(); };
    f.linkp.onchange = () => { $('#clurlw', d.el).hidden = f.linkp.value !== '__url'; };
    $('#clfile', d.el).onchange = async (e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      if (file.size > 3e6) return toast('That file is over 3 MB: ask the client for a smaller logo file', true);
      box.innerHTML = '<span class="small muted">Uploading…</span>';
      try { logo = await uploadFile(file, 'clients'); logoSource = 'Uploaded file: ' + (file.name || 'logo'); $('#clsrc', d.el).textContent = 'Logo from: ' + logoSource; } catch (ex) { toast(ex.message, true); } show(); };
    $('#cllib', d.el).onclick = async () => { const [x] = await pickFromLibrary({ single: true, kind: ['photo'], accept: 'image/*' }); if (x) { logo = x.url; logoSource = 'Image library'; $('#clsrc', d.el).textContent = 'Logo from: the Image library'; show(); } };
    $('#clnone', d.el).onclick = () => { logo = ''; logoSource = ''; show(); $('#clsrc', d.el).textContent = 'No logo: the name is shown as text.'; };
    // a link: /api/logo downloads it (or finds it on the page), makes a see-through PNG and keeps our own copy
    $('#clget', d.el).onclick = async () => {
      const b = $('#clget', d.el), src = $('#cllink', d.el).value.trim(), note = $('#clsrc', d.el);
      if (!/^https:\/\/\S+$/.test(src)) { $('#cllink', d.el).focus(); return toast('Paste a link that starts with https://', true); }
      b.disabled = true; b.textContent = 'Getting it…'; box.innerHTML = '<span class="small muted">Getting the logo…</span>';
      try {
        const r = await fetch('/api/logo', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (await FC.auth.token()) }, body: JSON.stringify({ url: src }) });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Could not get the logo (' + r.status + ')');
        logo = j.url; logoSource = src; show();
        note.innerHTML = 'Logo from: <a href="' + esc(src) + '" target="_blank" rel="noopener">' + esc(src) + '</a>' + (j.from && j.from !== src ? ' <span class="muted">(found at ' + esc(j.from) + ')</span>' : '') + (j.small ? ' <b>It is small (' + j.width + ' px wide): ask the client for a bigger file if it looks blurry.</b>' : '') + ' Check it is the right logo.';
      } catch (ex) { show(); toast(ex.message, true); }
      b.disabled = false; b.textContent = 'Get the logo';
    };
    // ticking "On the website" needs permission first
    f.published.onchange = () => { if (f.published.checked && !f.perm.checked) { f.published.checked = false; toast('First tick that the client agreed to be shown', true); f.perm.focus(); } };
    f.perm.onchange = () => { if (!f.perm.checked) f.published.checked = false; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const name = f.name.value.trim(); if (name.length < 2) { f.name.focus(); return toast('Give the client name', true); }
      let link = null;
      if (f.linkp.value === '__url') { link = f.url.value.trim(); if (!/^https:\/\/[^\s"'<>]+$/.test(link)) { f.url.focus(); return toast('The website must start with https://', true); } }
      else if (f.linkp.value) link = f.linkp.value;
      const perm = f.perm.checked;
      const body = { name, place: f.place.value.trim() || null, logo_url: logo || null, logo_source: logo ? (logoSource || null) : null, link, tags: [...f.querySelectorAll('[name=tag]:checked')].map((x) => x.value),
        sort: Number(f.sort.value) || 100, permission_note: f.permission_note.value.trim() || null, published: perm && f.published.checked, updated_at: new Date().toISOString() };
      if (perm && !c.permission_at) { body.permission_at = new Date().toISOString(); body.permission_by = ME.email || null; }
      if (!perm) { body.permission_at = null; body.permission_by = null; }
      try {
        await api(id ? 'site_clients?id=eq.' + id : 'site_clients', { method: id ? 'PATCH' : 'POST', body });
        toast(body.published ? 'Saved. It is on the website.' : perm ? 'Saved. Tick "On the website" when you want it shown.' : 'Saved. It stays off the website until the client agrees.');
        d.close(); VIEWS.clients(m);
      } catch (ex) { toast(ex.message, true); }
    };
    const del = $('#cldel', d.el); if (del) del.onclick = async () => { if (!confirmInline(del, 'Delete for good?')) return; await guard(api('site_clients?id=eq.' + id, { method: 'DELETE' }), 'Deleted'); d.close(); VIEWS.clients(m); };
  }
};
