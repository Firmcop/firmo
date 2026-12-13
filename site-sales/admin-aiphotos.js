// ---------- Read the photos with AI (added by site-sales/overlay.py) ----------
// On projects (New project, and a project's Details and Photos tabs) and on designs (Details and Photos and 3D tabs):
// the AI helper looks at up to 8 photos and suggests a caption (alt text) for each, says whether each is a real photo,
// a 3D render or a plan, picks the best cover and drafts the words. Nothing is saved until staff press Save.
const AIP_MAX = 8;
const aipThumb = (u) => /\/storage\/v1\/object\/public\//.test(u) ? u.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + '?width=200&quality=60' : u;
const aipKind = (k) => { k = String(k || '').toLowerCase(); return /site|real|photo/.test(k) && !/render|illustr/.test(k) ? 'real photo' : /render/.test(k) ? '3D render' : /illustr/.test(k) ? 'illustration' : /plan/.test(k) ? 'floor plan' : /draw/.test(k) ? 'drawing' : 'other'; };
const aipFake = (k) => ['3D render', 'illustration'].includes(aipKind(k));
if (!document.getElementById('aip-css')) { const s = document.createElement('style'); s.id = 'aip-css';
  s.textContent = '.aip{margin-top:12px;border:1px solid #D5D7DA;border-radius:6px;padding:14px;background:#FAFAFA;display:grid;gap:10px}.aip h4{margin:0;font-size:15px}.aip .aip-ph{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}.aip figure{margin:0;display:grid;grid-template-columns:72px 1fr;gap:8px;align-items:start;font-size:13px}.aip figure img{width:72px;height:54px;object-fit:cover;border-radius:3px}.aip .k{display:inline-block;font:600 11px var(--mono,monospace);text-transform:uppercase;letter-spacing:.04em;padding:1px 6px;border-radius:2px;background:#E6E8EB;margin-bottom:2px}.aip .k.fake{background:#FFE8D9;color:#8A3A00}.aip .warn{margin:0;padding:8px 10px;border-radius:4px;background:#FFF4E5;color:#6B3A00;font-size:13.5px}.aip .sug{display:grid;gap:4px}.aip .sug b{font-size:13px}.aip .sug p{margin:0;white-space:pre-wrap;font-size:14px}';
  document.head.appendChild(s); }

async function aipRun(btn, out, urls, ctx) {
  urls = urls.filter(Boolean);
  if (!urls.length) { toast('Add some photos first', true); return null; }
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Looking at ' + Math.min(urls.length, AIP_MAX) + ' photo' + (urls.length === 1 ? '' : 's') + '…';
  out.innerHTML = '';
  try { const r = await aiCall(Object.assign({ task: 'photo_read', images: urls.slice(0, AIP_MAX) }, ctx));
    // pictures our own AI made live in library/ai-photos: they are illustrations, whatever the AI reading them thinks
    (r.photos || []).forEach((x) => { if (/\/library\/ai-photos\//.test(urls[x.i] || '')) x.kind = 'illustration'; });
    return r; }
  catch (ex) { toast(ex.message, true); return null; }
  finally { btn.disabled = false; btn.textContent = label; }
}
// what the AI saw, photo by photo, plus the cover it suggests and a warning when the photos do not match what the page says
function aipPhotosHtml(r, urls, opts) {
  opts = opts || {};
  const by = {}; (r.photos || []).forEach((x) => { by[x.i] = x; });
  const fake = (r.photos || []).filter((x) => aipFake(x.kind)).length, real = (r.photos || []).filter((x) => aipKind(x.kind) === 'real photo').length;
  const warn = opts.built && fake ? `<p class="warn">${fake} of these look like 3D renders or illustrations, not real photos. If the building is not finished yet, mark it as a concept.</p>`
    : opts.concept && real ? `<p class="warn">${real} of these look like real photos. If it has been built, mark it as a finished build.</p>` : '';
  return `${r.mix ? `<p class="small" style="margin:0">${esc(r.mix)}</p>` : ''}${warn}
    <div class="aip-ph">${urls.slice(0, AIP_MAX).map((u, i) => { const x = by[i]; return `<figure><img src="${esc(aipThumb(u))}" alt=""><figcaption>${x ? `<span class="k${aipFake(x.kind) ? ' fake' : ''}">${esc(aipKind(x.kind))}</span>${r.cover === i ? ' <span class="k">best cover</span>' : ''}<br>${esc(x.caption)}` : (r.skipped || []).includes(i) ? '<span class="small muted">Could not open this photo</span>' : '<span class="small muted">No reading</span>'}</figcaption></figure>`; }).join('')}</div>
    ${urls.length > AIP_MAX ? `<p class="small muted" style="margin:0">Only the first ${AIP_MAX} photos were read.</p>` : ''}`;
}
const aipSug = (label, text) => text ? `<div class="sug"><b>${esc(label)}</b><p>${esc(text)}</p></div>` : '';
const aipDone = (r) => `<p class="small muted" style="margin:0">Read by ${esc(r.provider || 'AI')}. Check every word against the real building before saving: the AI only says what it can see.</p>`;

// a bar above a form: the button, a line on what it does, and room for the result right under it
function aipTop(f, what) {
  const bar = document.createElement('div'); bar.style.cssText = 'margin-top:12px;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center';
  bar.innerHTML = `<button type="button" class="btn line">Write from the photos (AI)</button><span class="small muted">${esc(what)} Nothing is saved until you press Save.</span>`;
  const out = document.createElement('div'); f.parentNode.insertBefore(bar, f); f.parentNode.insertBefore(out, f);
  return { b: bar.querySelector('button'), out };
}
// a project's Details tab: draft the words from its photos and any notes already written
function aiPhotosWorkDetails(box, r) {
  const f = $('form', box); if (!f) return;
  const { b, out } = aipTop(f, 'Draft the brief and "What we built" from the photos and any notes already in the form.');
  b.onclick = async () => {
    const urls = (r.gallery && r.gallery.length ? r.gallery.map((g) => g && g.url) : (r.images || []));
    const concept = /concept/i.test(r.title || '') || /^concept-/.test(r.slug || '');
    const notes = ['brief', 'story', 'finishes', 'outcome'].map((k) => f[k] && f[k].value.trim()).filter(Boolean).join('\n');
    const res = await aipRun(b, out, urls, { for: 'project', name: f.title.value, type: f.type.value, location: f.location.value, concept, notes }); if (!res) return;
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, urls, { built: !concept, concept })}
      ${aipSug('Title', res.title)}${aipSug('The brief', res.brief)}${aipSug('What we built', res.description)}${aipSug('Visible features', (res.features || []).join(' · '))}
      <div class="tools"><button class="btn sm" type="button" data-use>Put these words in the form</button><button class="btn sm line" type="button" data-x>Close</button></div>${aipDone(res)}</div>`;
    $('[data-use]', out).onclick = () => {
      if (res.title && !f.title.value.trim()) f.title.value = res.title;
      if (res.brief) f.brief.value = res.brief; if (res.description) f.story.value = res.description;
      if (res.features && res.features.length && f.finishes && !f.finishes.value.trim()) f.finishes.value = res.features.join(', ');
      toast('Added to the form. Read it through, then press Save.'); out.innerHTML = '';
    };
    $('[data-x]', out).onclick = () => { out.innerHTML = ''; };
  };
}
// a project's Photos tab: captions for photos without one, and the best cover
function aiPhotosWorkGallery(box, gal, r) {
  if (!gal.length) return;
  const sec = $('section.card', box); const b = document.createElement('button'); b.type = 'button'; b.className = 'btn line'; b.textContent = 'Read the photos (AI)';
  const st = $('#wst', box); st.parentNode.insertBefore(b, st);
  const out = document.createElement('div'); sec.appendChild(out);
  b.onclick = async () => {
    const urls = gal.map((g) => g.url), concept = /concept/i.test((r && r.title) || '') || /^concept-/.test((r && r.slug) || '');
    const res = await aipRun(b, out, urls, { for: 'project', name: r && r.title, type: r && r.type, location: r && r.location, concept }); if (!res) return;
    let n = 0; (res.photos || []).forEach((x) => { const el = box.querySelector(`[data-i="${x.i}"] [data-cap]`); if (el && !el.value.trim() && x.caption) { el.value = x.caption; n++; } });
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, urls, { built: !concept, concept })}
      <p class="small" style="margin:0">${n ? `Captions added to ${n} photo${n === 1 ? '' : 's'} that had none. Edit them below, then press <b>Save captions</b>.` : 'Every photo already had a caption, so none were changed.'}</p>
      ${res.cover > 0 ? `<div class="tools"><button class="btn sm" type="button" data-cv>Make photo ${res.cover + 1} the cover</button></div>` : ''}${aipDone(res)}</div>`;
    const cv = $('[data-cv]', out); if (cv) cv.onclick = () => { const x = box.querySelector(`[data-i="${res.cover}"] [data-cover]`); if (x) x.click(); };
  };
}
// a design's Details tab: short description, full description and features from its photos
function aiPhotosProductDetails(f, p) {
  const { b, out } = aipTop(f, 'Draft the short description, full description and features from the photos.');
  b.onclick = async () => {
    const urls = [p.cover_url].concat(p.images || []).filter((u, i, a) => u && a.indexOf(u) === i);
    const cat = (CATS.find((c) => c.id === p.category_id) || {}).name || '';
    const notes = [f.summary && f.summary.value.trim(), f.description && f.description.value.trim(), f.features && f.features.value.trim()].filter(Boolean).join('\n');
    const res = await aipRun(b, out, urls, { for: 'design', name: f.name.value, category: cat, notes }); if (!res) return;
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, urls)}
      ${aipSug('Short description', res.summary)}${aipSug('Full description', res.description)}${aipSug('Features', (res.features || []).join('\n'))}
      <div class="tools"><button class="btn sm" type="button" data-use>Put these words in the form</button><button class="btn sm line" type="button" data-x>Close</button></div>${aipDone(res)}</div>`;
    $('[data-use]', out).onclick = () => {
      if (res.summary) f.summary.value = res.summary; if (res.description) f.description.value = res.description;
      if (res.features && res.features.length && f.features) f.features.value = res.features.join('\n');
      toast('Added to the form. Read it through, then press Save.'); out.innerHTML = '';
    };
    $('[data-x]', out).onclick = () => { out.innerHTML = ''; };
  };
}
// a design's Photos and 3D tab: captions for photos without one, plans marked as drawings, the best cover; one button saves them
function aiPhotosProductMedia(box, p, media, rerender) {
  if (typeof productKindsMedia === 'function') productKindsMedia(box, p, media); // website label per picture (admin-productedit.js)
  const ph = media.filter((x) => x.kind !== 'model'); if (!ph.length) return;
  const st = $('#mstatus', box); const b = document.createElement('button'); b.type = 'button'; b.className = 'btn line'; b.textContent = 'Read the photos (AI)'; st.parentNode.insertBefore(b, st);
  const out = document.createElement('div'); st.closest('section').appendChild(out);
  b.onclick = async () => {
    const urls = ph.map((x) => x.url);
    const res = await aipRun(b, out, urls, { for: 'design', name: p.name, category: (CATS.find((c) => c.id === p.category_id) || {}).name || '' }); if (!res) return;
    const changed = new Set(); let n = 0, k = 0;
    (res.photos || []).forEach((x) => { const tr = box.querySelector(`tr[data-id="${ph[x.i].id}"]`); if (!tr) return;
      const cap = tr.querySelector('[data-k=caption]'); if (cap && !cap.value.trim() && x.caption) { cap.value = x.caption; changed.add(tr); n++; }
      const kd = tr.querySelector('[data-k=kind]'); if (kd && kd.value === 'photo' && /plan|drawing/.test(aipKind(x.kind))) { kd.value = 'drawing'; changed.add(tr); k++; } });
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, urls)}
      <p class="small" style="margin:0">${n || k ? `${n ? `Captions added to ${n} photo${n === 1 ? '' : 's'} that had none.` : ''}${k ? ` ${k} marked as drawings.` : ''} Check them in the table below.` : 'Every photo already had a caption, so none were changed.'}</p>
      <div class="tools">${changed.size ? `<button class="btn sm" type="button" data-all>Save these ${changed.size} change${changed.size === 1 ? '' : 's'}</button>` : ''}${res.cover != null && ph[res.cover] && ph[res.cover].url !== p.cover_url ? `<button class="btn sm line" type="button" data-cv>Make photo ${res.cover + 1} the cover</button>` : ''}</div>${aipDone(res)}</div>`;
    const all = $('[data-all]', out); if (all) all.onclick = async () => {
      all.disabled = true;
      try { for (const tr of changed) await api('product_media?id=eq.' + tr.dataset.id, { method: 'PATCH', body: { kind: tr.querySelector('[data-k=kind]').value, caption: tr.querySelector('[data-k=caption]').value.trim() || null } });
        toast('Saved'); rerender(); } catch (ex) { toast(ex.message, true); all.disabled = false; }
    };
    const cv = $('[data-cv]', out); if (cv) cv.onclick = () => { const x = box.querySelector(`tr[data-id="${ph[res.cover].id}"] [data-cover]`); if (x) x.click(); };
  };
}
