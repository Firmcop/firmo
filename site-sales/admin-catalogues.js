// ---------- Catalogues: one downloadable PDF per category, laid out like the café catalogue (added by site-sales/overlay.py) ----------
// Text and tables are edited here; designs, photos and prices come from the collection. /api/catalogue builds the PDF.
// A catalogue only goes on the website once someone has ticked that the facts are checked, then published and built it.
const CAT_SECTIONS = [
  ['difference', 'The Firmcop difference', 'items4'], ['collection', 'Collection', 'text+items'], ['fit', 'Find your fit (container sizes)', 'sizes'],
  ['concepts', 'Concepts (nine ideas)', 'text+items'], ['designs', 'Designs + layouts (filled from the collection)', 'text'], ['packages', 'Packages table', 'table'],
  ['walls', "What's behind the walls", 'walls'], ['built', 'Built for…', 'text+items'], ['specs', 'Technical specifications table', 'table'],
  ['process', 'The Firmcop process', 'process'], ['plug', 'Plug + play', 'plug']];
const catLines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => x.split('|').map((y) => y.trim()));
const catJoin = (rows) => (rows || []).map((r) => (r || []).join(' | ')).join('\n');
const catBuild = async (slug) => { const t = await FC.auth.token();
  const r = await fetch('/api/catalogue?slug=' + encodeURIComponent(slug), { headers: { Authorization: 'Bearer ' + t } }); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'The catalogue could not be built (' + r.status + ')'); return j; };

VIEWS.catalogues = async (m) => {
  const rows = await api('catalogues?select=id,slug,title,tagline,categories,published,checked_at,pdf_path,pdf_pages,pdf_bytes,built_at,updated_at&order=sort.asc,title.asc');
  const status = (c) => c.published && c.pdf_path ? 'on_website' : c.published ? 'build_needed' : c.checked_at ? 'checked' : 'draft';
  m.innerHTML = `<div class="top"><div><p class="eb">Marketing · Catalogues</p><h1>Catalogues</h1></div><div class="tools"><a class="btn line" href="/catalogues" target="_blank" rel="noopener">Open the Catalogues page</a></div></div>
    <p class="muted" style="max-width:760px">One PDF catalogue per category, in the same layout as the café catalogue. Edit the wording and tables, press <b>Preview PDF</b>, check every fact, tick <b>Facts checked</b> and <b>On the website</b>, then <b>Save and build</b>. The designs, their pictures and starting prices come from Designs, so the catalogue follows them; build it again after you change designs or prices.</p>
    <div class="tablewrap"><table><thead><tr><th>Catalogue</th><th class="n">Categories</th><th>Status</th><th>PDF</th></tr></thead><tbody id="ctb">
    ${rows.map((c) => `<tr data-c="${esc(c.id)}" style="cursor:pointer"><td><b>${esc(c.title)}</b><br><span class="small muted">${esc(c.tagline || '')}</span></td><td class="n">${(c.categories || []).length}</td>
      <td>${pill(status(c))}</td><td class="small">${c.pdf_path ? `${c.pdf_pages} pages · ${Math.round((c.pdf_bytes || 0) / 1024)} KB<br>${esc(day(c.built_at))}` : '<span class="muted">Not built</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  $('#ctb', m).onclick = (e) => { const tr = e.target.closest('tr[data-c]'); if (tr) edit(tr.dataset.c); };

  async function edit(id) {
    const [c] = await api('catalogues?select=*&id=eq.' + id);
    const cats = await api('catalog_categories?select=id,slug,name,parent_id&order=name.asc');
    const roots = Object.fromEntries(cats.filter((x) => !x.parent_id).map((x) => [x.id, x.name]));
    const buildCats = cats.filter((x) => /^(container|aframe|cabin|steel)-/.test(x.slug));
    const S = c.sections || {};
    const sec = ([k, label, kind]) => { const d = S[k] || {}, on = d.on !== false;
      const f = (name, l, v, rows, hint) => rows ? `<label class="fl wide">${l}${hint ? ` <span class="small muted">${hint}</span>` : ''}<textarea name="${k}.${name}" rows="${rows}">${esc(v || '')}</textarea></label>` : `<label class="fl">${l}<input name="${k}.${name}" value="${esc(v || '')}"></label>`;
      let body = f('title', 'Heading', d.title) + f('sub', 'Line under the heading', d.sub);
      if (/text/.test(kind) || kind === 'table' || kind === 'plug') body += f('text', 'Paragraph', d.text, 3);
      if (/items/.test(kind)) body += f('items', 'Points', catJoin(d.items), kind === 'items4' ? 4 : 6, 'one per line: Title | text');
      if (kind === 'walls') body += f('items', 'Six tiles', catJoin(d.items), 6, 'one per line: Title | text | photo (optional, from the Library)');
      if (kind === 'process') body += f('items', 'Steps', catJoin(d.items), 6, 'one per line: Title | what we do | what you do');
      if (kind === 'sizes') body += f('sizes', 'Sizes', catJoin(d.sizes), 5, 'one per line: Name | description | length (m) | width (m) | number of containers');
      if (kind === 'table') body += f('rows', 'Table', catJoin(d.rows), 10, 'first line is the headings; one row per line, cells split by | . Write Included for a tick, Not included for a dash') + f('notes', 'Notes under the table', (d.notes || []).join('\n'), 3, 'one per line');
      if (kind === 'plug') body += f('single', 'Single module steps', catJoin(d.single), 3, 'Title | text') + f('multi', 'Several modules steps', catJoin(d.multi), 4, 'Title | text');
      return `<details class="wide" style="border:1px solid #E3E4E6;border-radius:4px;padding:8px 12px"${on ? '' : ''}><summary style="cursor:pointer;font-weight:600">${esc(label)} ${on ? '' : '<span class="small muted">(left out)</span>'}</summary>
        <div class="f" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px"><label class="fl wide"><span><input type="checkbox" name="${k}.on" ${on ? 'checked' : ''}> Include this section</span></label>${body}</div></details>`; };
    const d = drawer(c.title + ' catalogue', 'Catalogues', `<form class="f" id="cf">
      <label class="fl">Name<input name="title" value="${esc(c.title)}" required maxlength="80"></label>
      <label class="fl">Words on the cover<input name="cover_title" value="${esc(c.cover_title || '')}" maxlength="60"></label>
      <label class="fl wide">Tagline <span class="small muted">e.g. Cook · Serve · Grow</span><input name="tagline" value="${esc(c.tagline || '')}" maxlength="80"></label>
      <fieldset class="wide" style="border:1px solid #E3E4E6;border-radius:4px;padding:8px 12px"><legend class="small" style="font-weight:600">Designs from these categories go in</legend>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:4px 12px">${buildCats.map((x) => `<label class="small"><input type="checkbox" name="cat" value="${esc(x.slug)}" ${(c.categories || []).includes(x.slug) ? 'checked' : ''}> ${esc(x.name)} <span class="muted">${esc(roots[x.parent_id] || '')}</span></label>`).join('')}</div></fieldset>
      <label class="fl wide">Photos for the cover and full-page photos <span class="small muted">one per line, the first is the cover. Leave empty to use the designs' own pictures. Real project photos make the best covers.</span><textarea name="photos" rows="4" placeholder="library/container-homes/…jpg">${esc((c.photos || []).join('\n'))}</textarea></label>
      <div class="wide"><button class="btn line sm" type="button" id="cpick">Pick photos from the Library</button> <span class="small muted" id="cpicks"></span><div id="cpickbox" style="display:none;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px;margin-top:8px;max-height:260px;overflow:auto"></div></div>
      ${CAT_SECTIONS.map(sec).join('')}
      <div class="wide" style="background:#FFF6EE;border-radius:4px;padding:12px">
        <label class="small" style="display:block;margin-bottom:6px"><input type="checkbox" name="checked" ${c.checked_at ? 'checked' : ''}> <b>Facts checked.</b> I have read every page of the preview: packages, specifications, what is included, and the words about how we build are correct for Firmcop.</label>
        <label class="small" style="display:block"><input type="checkbox" name="published" ${c.published ? 'checked' : ''}> <b>On the website.</b> Visitors can download it from the Catalogues page.</label></div>
      <div class="wide tools"><button class="btn" type="submit">Save and build</button><button class="btn line" type="button" id="cprev">Preview PDF</button>${c.pdf_path ? `<a class="btn line" href="/catalogues/${esc(c.slug)}.pdf?v=${Date.parse(c.built_at || 0)}" target="_blank" rel="noopener">Open the published PDF</a>` : ''}
        <span class="small muted" id="cst"></span></div></form>`);
    const f = $('#cf', d.el), st = $('#cst', d.el);
    const read = () => { const s2 = JSON.parse(JSON.stringify(S));
      CAT_SECTIONS.forEach(([k, , kind]) => { const o = s2[k] = s2[k] || {}, v = (n) => (f.elements[k + '.' + n] || {}).value;
        o.on = f.elements[k + '.on'].checked; o.title = v('title') || o.title; o.sub = v('sub') || '';
        if (f.elements[k + '.text']) o.text = v('text');
        if (f.elements[k + '.items']) o.items = catLines(v('items'));
        if (f.elements[k + '.sizes']) o.sizes = catLines(v('sizes'));
        if (f.elements[k + '.rows']) { o.rows = catLines(v('rows')); o.notes = String(v('notes') || '').split('\n').map((x) => x.trim()).filter(Boolean); }
        if (f.elements[k + '.single']) { o.single = catLines(v('single')); o.multi = catLines(v('multi')); } });
      return { title: f.title.value.trim(), cover_title: f.cover_title.value.trim() || null, tagline: f.tagline.value.trim() || null,
        categories: [...f.querySelectorAll('input[name=cat]:checked')].map((x) => x.value), photos: String(f.photos.value).split('\n').map((x) => x.trim()).filter(Boolean),
        sections: s2, checked_at: f.checked.checked ? (c.checked_at || new Date().toISOString()) : null, published: f.published.checked && f.checked.checked, updated_at: new Date().toISOString() }; };
    f.published.onchange = () => { if (f.published.checked && !f.checked.checked) { f.published.checked = false; toast('Tick Facts checked first: a catalogue goes on the website only after someone has checked it', true); } };
    const save = async () => { const row = read(); if (!row.title) throw new Error('Give the catalogue a name'); await api('catalogues?id=eq.' + c.id, { method: 'PATCH', body: row }); Object.assign(c, row); return row; };
    const run = async (btn, label) => { btn.disabled = true; st.textContent = label;
      try { await save(); const j = await catBuild(c.slug);
        st.textContent = `${j.pages} pages, ${Math.round(j.bytes / 1024)} KB, ${j.designs} design${j.designs === 1 ? '' : 's'}.` + (j.live ? ' Published.' : ' Preview only: not on the website.');
        window.open(j.url, '_blank', 'noopener'); return j; }
      catch (ex) { st.textContent = ''; toast(ex.message, true); } finally { btn.disabled = false; } };
    $('#cprev', d.el).onclick = (e) => run(e.target, 'Building the preview… this can take up to a minute');
    f.onsubmit = async (e) => { e.preventDefault(); const j = await run(f.querySelector('[type=submit]'), 'Saving and building… this can take up to a minute');
      if (j) { toast(j.live ? 'Saved and built: the catalogue is on the website' : 'Saved. Built as a preview; tick Facts checked and On the website to publish'); VIEWS.catalogues(m); } };
    $('#cpick', d.el).onclick = async () => { const box = $('#cpickbox', d.el), s3 = $('#cpicks', d.el);
      if (box.style.display === 'grid') { box.style.display = 'none'; return; } s3.textContent = 'Loading…';
      const lib = await api('media_library?select=path,url,name,kind&kind=eq.photo&order=created_at.desc&limit=200').catch(() => []);
      const have = () => new Set(String(f.photos.value).split('\n').map((x) => x.trim()));
      box.innerHTML = lib.map((x) => `<button type="button" data-p="${esc(x.path)}" title="${esc(x.name || x.path)}" style="padding:0;border:2px solid ${have().has(x.path) ? '#F26419' : 'transparent'};border-radius:4px;background:#F1F2F3;aspect-ratio:4/3;overflow:hidden;cursor:pointer">
        <img src="${esc(FC.img ? FC.img(x.url, 200) : x.url)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover"></button>`).join('');
      box.style.display = 'grid'; s3.textContent = 'Click to add or remove. Pictures in the AI photos folder are labelled AI illustration in the PDF.';
      box.onclick = (ev) => { const b = ev.target.closest('[data-p]'); if (!b) return; const list = String(f.photos.value).split('\n').map((x) => x.trim()).filter(Boolean), i = list.indexOf(b.dataset.p);
        if (i >= 0) list.splice(i, 1); else list.push(b.dataset.p); f.photos.value = list.join('\n'); b.style.borderColor = i >= 0 ? 'transparent' : '#F26419'; }; };
  }
};
