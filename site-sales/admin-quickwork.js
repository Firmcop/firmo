// ---------- New project from photos: one screen, made for a phone on site (added by site-sales/overlay.py) ----------
// Photos are shrunk on the phone before upload (saves mobile data), notes become a write-up with the AI helper
// (from the notes, or from the photos with "Read the photos"; see admin-aiphotos.js), and the project is saved as a draft or published. Publishing also creates a social draft.
async function qwShrink(file, max = 2500) {
  if (!/^image\/(jpe?g|png|webp|heic|heif)$/i.test(file.type || '') || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    // within 2500 px (Full HD and more) and under 10 MB: upload it exactly as it is, so photos, renders and plans keep full quality
    if (k === 1 && file.size < 10e6 && !/hei[cf]/i.test(file.type)) { file.dims = [bmp.width, bmp.height]; return file; }
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    const out = blob ? new File([blob], (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    out.dims = [c.width, c.height]; return out;
  } catch (e) { return file; }
}
// pictures from the clipboard: Ctrl+V / Cmd+V (or long-press › Paste on a phone) anywhere on the page, or the Paste button
// (the button needs the browser's clipboard permission; when it is refused the keyboard paste still works)
function qwPasteFiles(dt) {
  return [...((dt && dt.items) || [])].filter((it) => it.kind === 'file' && /^image\//.test(it.type)).map((it, i) => {
    const f = it.getAsFile(); return f && new File([f], 'pasted-' + Date.now() + '-' + i + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), { type: f.type }); }).filter(Boolean);
}
function qwPasteSetup(root, btn, add) {
  const onPaste = (e) => {
    if (!document.body.contains(root)) return document.removeEventListener('paste', onPaste);
    const files = qwPasteFiles(e.clipboardData); if (!files.length) return;
    e.preventDefault(); add(files); toast(files.length === 1 ? 'Pasted 1 picture' : 'Pasted ' + files.length + ' pictures');
  };
  document.addEventListener('paste', onPaste);
  if (!btn) return;
  if (!(navigator.clipboard && navigator.clipboard.read)) { btn.hidden = true; return; }
  btn.onclick = async () => {
    try {
      const out = [];
      for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => /^image\//.test(x)); if (t) { const b = await it.getType(t); out.push(new File([b], 'pasted-' + Date.now() + '-' + out.length + '.' + (t.split('/')[1] || 'png').replace('jpeg', 'jpg'), { type: t })); } }
      if (!out.length) return toast('There is no picture on the clipboard. Copy a picture first (right-click it › Copy image).', true);
      add(out); toast(out.length === 1 ? 'Pasted 1 picture' : 'Pasted ' + out.length + ' pictures');
    } catch (ex) { toast('The browser did not allow it. Press Ctrl+V (Cmd+V on a Mac, or long-press › Paste on a phone) instead.', true); }
  };
}
function qwCss() { // shared with New design from photos (admin-quickdesign.js)
  if (document.getElementById('qw-css')) return; const s = document.createElement('style'); s.id = 'qw-css';
  s.textContent = '.qw-g figure{position:relative}.qw-g figure .qw-dim{position:absolute;right:4px;top:4px;background:rgba(0,0,0,.62);color:#fff;font:600 10.5px/1 ui-monospace,monospace;padding:3px 5px;border-radius:3px}.qw-g figure .qw-dim.lo{background:#B3261E}.qw .card{display:grid;gap:12px}.qw-drop{position:relative;display:flex;align-items:center;justify-content:center;min-height:64px;border:2px dashed #BDB29C;border-radius:6px;font-weight:600;cursor:pointer;background:#FBFAF7}.qw-drop input{position:absolute;inset:0;opacity:0;cursor:pointer}.qw-drop:focus-within{outline:3px solid #FF6A1A}.qw-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}.qw-g figure{position:relative;margin:0;aspect-ratio:4/3;border-radius:4px;overflow:hidden;background:#ECEAE6}.qw-g img{width:100%;height:100%;object-fit:cover}.qw-g figcaption{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;background:rgba(28,28,28,.7)}.qw-g button{width:34px;height:34px;border:0;background:transparent;color:#fff;font-size:15px;cursor:pointer}.qw-g .cov{position:absolute;top:4px;left:4px;background:#FF6A1A;color:#1C1C1C;font:600 10px var(--mono,monospace);padding:2px 6px;border-radius:2px}.qw-g .up{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.7);font-size:12px}.qw-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media (max-width:600px){.qw-row{grid-template-columns:1fr}}.qw-kind{border:0;margin:0;padding:0;display:grid;gap:8px}.qw-kind label{display:flex;gap:8px;align-items:center;min-height:36px}.qw-kind input{width:20px;height:20px}.qw-acts{position:sticky;bottom:0;background:var(--bg,#F5F4F1);padding:10px 0;z-index:2}.qw-acts .btn{flex:1;min-height:50px}.qw-how{margin:0 0 14px;padding-left:20px;max-width:680px;display:grid;gap:4px;color:var(--muted,#55585E)}.qw-how b{color:var(--ink,#1C1C1C)}.qw-in{display:flex;gap:8px;flex-wrap:wrap}.qw-in .qw-drop{flex:1 1 240px}.qw-paste{min-height:64px}';
  document.head.appendChild(s);
}
// the picture's size on its thumbnail; red when it is small (usually a pasted preview, not the original file)
const qwDim = (p) => p.dims ? `<span class="qw-dim${Math.max(p.dims[0], p.dims[1]) < 1600 ? ' lo' : ''}" title="${Math.max(p.dims[0], p.dims[1]) < 1600 ? 'Small picture: it will look soft on big screens. Upload the original file instead.' : 'Picture size in pixels'}">${p.dims[0]}×${p.dims[1]}</span>` : '';
const qwSmallNote = (photos) => photos.some((p) => p.dims && Math.max(p.dims[0], p.dims[1]) < 1600) ? ' Pictures marked in red are small: pasting gives the size the picture was copied at (often a preview). For sharp pictures, upload the original file instead.' : '';
const qwThumb = (u) => /\/storage\/v1\/object\/public\//.test(u) ? u.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + '?width=300&quality=60' : u;

VIEWS.quickwork = async (m) => {
  const designs = await api('catalog_products?select=slug,name,design_slug&published=eq.true&kind=in.(building,design)&order=name.asc&limit=300').catch(() => []);
  const folder = 'works/new-' + new Date().toISOString().slice(0, 10) + '-' + Math.random().toString(36).slice(2, 7);
  const photos = []; let uploading = 0;
  m.innerHTML = `<div class="top"><div><p class="eb">Projects</p><h1>New project from photos</h1></div><div class="tools"><button class="btn line" type="button" onclick="location.hash='works'">All projects</button></div></div>
    <ol class="qw-how"><li><b>Add the photos.</b> As soon as they upload, the AI looks at them.</li><li><b>The AI fills in the project:</b> title, write-up, a caption for each photo, the best cover, and whether they are real photos or renders.</li><li><b>Check it and save for approval.</b> It stays hidden from the website until someone approves it in Projects.</li></ol>
    <form class="f qw" id="qw" style="max-width:760px" novalidate>
      <section class="card wide"><h3 style="margin-top:0">1. Photos</h3>
        <div class="qw-in"><label class="qw-drop">Take or choose photos<input type="file" id="qwf" multiple accept="image/*"></label><button class="btn line qw-paste" type="button" id="qwpaste">Paste a picture</button></div>
        <p class="small muted" style="margin:0">You can also paste: copy a picture, then press Ctrl+V here (Cmd+V on a Mac, long-press › Paste on a phone). Pasting gives the size the picture was copied at; for full quality, upload the file.</p>
        <p class="small muted" id="qwst" role="status" aria-live="polite">The first photo is the cover. Use the arrows to change the order.</p>
        <div id="qwg" class="qw-g"></div>
        <label class="fl wide">Notes for the AI <span class="small muted">(optional, but the write-up comes out much better)</span><textarea name="notes" rows="4" placeholder="e.g. One 20 ft container made into 2 offices and a washroom for a client in Nyahururu. Built in 2 weeks. Insulated, tiled floor, AC."></textarea><span class="small muted">What the photos cannot show: who it was for, what they needed, build time, special finishes. The AI uses every fact here; change the notes and it rewrites the words.</span></label>
        <div id="qwphout"></div></section>
      <section class="card wide"><h3 style="margin-top:0">2. About it</h3>
        <div class="qw-row"><label class="fl">What is it built as<select name="type">${WORK_TYPES.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
          <label class="fl">Town or county<input name="location" placeholder="e.g. Nyahururu" autocomplete="off"></label></div>
        <fieldset class="qw-kind"><legend class="small" style="font-weight:600">These photos show</legend>
          <label><input type="radio" name="kind" value="built" checked> A finished Firmcop build (real photos)</label>
          <label><input type="radio" name="kind" value="concept"> A concept: renders or illustrations, not built yet</label></fieldset>
        <div class="qw-row"><label class="fl">Build time in weeks <span class="small muted">(optional)</span><input name="weeks" inputmode="numeric"></label>
          <label class="fl">Floor area in m² <span class="small muted">(optional)</span><input name="area_m2" inputmode="decimal"></label></div>
        <label class="fl wide">Based on a design <span class="small muted">(optional)</span><select name="design"><option value="">None</option>${designs.map((d) => `<option value="${esc(d.slug)}">${esc(d.name)}</option>`).join('')}</select></label>
        <div class="wide tools"><button class="btn line" type="button" id="qwph">Read the photos again (AI)</button><button class="btn line" type="button" id="qwai">Write it up from the notes only</button><span class="small muted" id="qwaist"></span></div></section>
      <section class="card wide"><h3 style="margin-top:0">3. Check the words</h3>
        <label class="fl wide">Title<input name="title" required placeholder="e.g. 20 ft Container Office, Nyahururu"></label>
        <label class="fl wide">The brief <span class="small muted">(what the client needed)</span><textarea name="brief" rows="2"></textarea></label>
        <label class="fl wide">What we built<textarea name="story" rows="5"></textarea></label></section>
      <div class="wide tools qw-acts"><button class="btn" type="submit" data-pub="0">Save for approval</button><button class="btn line" type="submit" data-pub="1">Publish now</button></div>
    </form>`;
  qwCss();
  const f = $('#qw', m), grid = $('#qwg', m), st = $('#qwst', m);
  const draw = () => {
    grid.innerHTML = photos.map((p, i) => `<figure>${p.url ? `<img src="${esc(qwThumb(p.url))}" alt="">` : p.preview ? `<img src="${p.preview}" alt="">` : ''}${i === 0 ? '<span class="cov">COVER</span>' : ''}${qwDim(p)}${p.url ? '' : `<span class="up">${p.error ? 'Failed: tap ✕' : 'Uploading…'}</span>`}
      <figcaption><button type="button" data-mv="${i}" data-d="-1" aria-label="Move photo ${i + 1} earlier" ${i === 0 ? 'disabled' : ''}>←</button><button type="button" data-rm="${i}" aria-label="Remove photo ${i + 1}">✕</button><button type="button" data-mv="${i}" data-d="1" aria-label="Move photo ${i + 1} later" ${i === photos.length - 1 ? 'disabled' : ''}>→</button></figcaption></figure>`).join('');
    st.textContent = uploading ? `Uploading ${uploading} photo${uploading === 1 ? '' : 's'}…` : photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}. The first is the cover.${qwSmallNote(photos)}` : 'The first photo is the cover. Use the arrows to change the order.';
    grid.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [photos[i], photos[j]] = [photos[j], photos[i]]; draw(); });
    grid.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { photos.splice(+b.dataset.rm, 1); draw(); });
  };
  $('#qwf', m).onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; addFiles(files); };
  qwPasteSetup(f, $('#qwpaste', m), (files) => addFiles(files));
  async function addFiles(files) {
    const items = files.map((file) => ({ file, url: '', preview: URL.createObjectURL(file), error: false })); photos.push(...items); uploading += items.length; draw();
    for (const it of items) {
      try { const up = await qwShrink(it.file); it.dims = up.dims; it.url = await uploadFile(up, folder); } catch (ex) { it.error = true; toast(ex.message, true); }
      uploading--; draw();
    }
    if (!uploading) readPhotos(false);
  }
  // the AI reads the photos by itself once they have uploaded; "Read the photos again" runs it on demand
  // mode: false = automatic after upload, 'notes' = the notes changed, true = "Read the photos again"
  let readFor = '', readNotes = null, kindTouched = false; const edited = new Set();
  ['title', 'brief', 'story'].forEach((n) => f[n].addEventListener('input', () => edited.add(n)));
  f.querySelectorAll('[name=kind]').forEach((x) => x.addEventListener('change', () => { kindTouched = true; }));
  async function readPhotos(force) {
    const b = $('#qwph', m), out = $('#qwphout', m);
    if (uploading) return toast('Wait for the photos to finish uploading', true);
    const ok = photos.filter((p) => p.url), key = ok.map((p) => p.url).join('|');
    if (!ok.length) return force ? toast('Add some photos first', true) : null;
    if (!force && key === readFor) return;
    readFor = key; readNotes = f.notes.value.trim();
    const d = designs.find((x) => x.slug === f.design.value);
    out.innerHTML = `<p class="small muted" style="margin:8px 0 0">${force === 'notes' ? 'Rewriting with your notes…' : 'The AI is looking at the photos…'}</p>`;
    const res = await aipRun(b, out, ok.map((p) => p.url), { for: 'project', concept: f.kind.value === 'concept', type: f.type.value, location: f.location.value.trim(), weeks: f.weeks.value.trim(), area_m2: f.area_m2.value.trim(), name: d ? 'based on the design ' + d.name : '', notes: f.notes.value.trim() });
    if (!res) { out.innerHTML = '<p class="small muted" style="margin:8px 0 0">The AI could not read the photos. You can still fill in the words yourself.</p>'; readFor = ''; return; }
    (res.photos || []).forEach((x) => { if (ok[x.i] && x.caption) ok[x.i].caption = x.caption; });
    // real photos or renders: set "These photos show" unless staff already chose
    const fake = (res.photos || []).filter((x) => aipFake(x.kind)).length, real = (res.photos || []).filter((x) => aipKind(x.kind) === 'real photo').length;
    let kindNote = '';
    if (!kindTouched && (fake || real)) { const want = fake > real ? 'concept' : 'built'; if (f.kind.value !== want) { f.querySelector(`[name=kind][value=${want}]`).checked = true; kindNote = want === 'concept' ? ' Most look like renders or illustrations, so it is marked as a concept.' : ' They look like real photos, so it is marked as a finished build.'; } }
    const concept = f.kind.value === 'concept';
    if (force === true) edited.clear();
    const fill = (el, v) => { if (v && (force === true || !el.value.trim() || (force === 'notes' && !edited.has(el.name)))) el.value = v; };
    fill(f.title, res.title); fill(f.brief, res.brief); fill(f.story, res.description);
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, ok.map((p) => p.url), { built: !concept, concept })}
      <p class="small" style="margin:0">${readNotes ? 'Written with your notes. ' : 'No notes yet: add some above for a better write-up. '}The title and write-up in step 3 have been filled in, and each photo gets the caption shown.${kindNote} Check everything before you save.</p>
      ${res.cover > 0 && ok[res.cover] ? `<div class="tools"><button class="btn sm" type="button" data-cv>Make photo ${res.cover + 1} the cover</button></div>` : ''}${aipDone(res)}</div>`;
    const cv = $('[data-cv]', out); if (cv) cv.onclick = () => { const it = ok[res.cover], i = photos.indexOf(it); if (i > 0) { photos.splice(i, 1); photos.unshift(it); readFor = photos.filter((p) => p.url).map((p) => p.url).join('|'); draw(); } cv.remove(); };
  }
  $('#qwai', m).onclick = async (e) => {
    const b = e.target, notes = f.notes.value.trim();
    if (notes.length < 10) { f.notes.focus(); return toast('Write a few notes first: what it is, for whom, anything special', true); }
    b.disabled = true; $('#qwaist', m).textContent = 'Writing…';
    try {
      const d = designs.find((x) => x.slug === f.design.value);
      const r = await aiCall({ task: 'work_writeup', notes, type: f.type.value, location: f.location.value.trim(), concept: f.kind.value === 'concept', weeks: f.weeks.value.trim(), area_m2: f.area_m2.value.trim(), design: d ? d.name : '', photos: photos.length });
      if (r.title) f.title.value = r.title; if (r.brief) f.brief.value = r.brief; if (r.story) f.story.value = r.story;
      $('#qwaist', m).textContent = 'Done. Read it through and correct anything that is not right.';
    } catch (ex) { $('#qwaist', m).textContent = ''; toast(ex.message, true); }
    b.disabled = false;
  };
  $('#qwph', m).onclick = () => readPhotos(true);
  // new or changed notes after a reading: read again with them (fields typed over by hand are kept)
  f.notes.addEventListener('change', () => { if (readFor && f.notes.value.trim() !== readNotes && !uploading) readPhotos('notes'); });
  f.onsubmit = async (e) => {
    e.preventDefault(); const pub = e.submitter && e.submitter.dataset.pub === '1', btns = f.querySelectorAll('.qw-acts .btn');
    const ok = photos.filter((p) => p.url);
    if (uploading) return toast('Wait for the photos to finish uploading', true);
    if (!ok.length) return toast('Add at least one photo', true);
    if (!f.location.value.trim()) { f.location.focus(); return toast('Add the town or county', true); }
    if (!f.title.value.trim()) { f.title.focus(); return toast('Add a title, or press "Read the photos again"', true); }
    btns.forEach((x) => (x.disabled = true));
    try {
      const concept = f.kind.value === 'concept';
      let title = f.title.value.trim(); if (concept && !/concept/i.test(title)) title += ' · Concept';
      let base = slugify((concept ? 'concept-' : '') + title.replace(/\s*·\s*Concept$/i, '')) || 'project', slug = base;
      const taken = new Set((await api('works?select=slug&slug=like.' + encodeURIComponent(base) + '*')).map((x) => x.slug));
      for (let n = 2; taken.has(slug); n++) slug = base + '-' + n;
      const d = designs.find((x) => x.slug === f.design.value);
      const num = (v) => { const n = Number(String(v).replace(',', '.')); return v && isFinite(n) && n > 0 ? n : null; };
      const row = { title, slug, type: f.type.value, location: f.location.value.trim(), brief: f.brief.value.trim() || null, story: f.story.value.trim() || null,
        weeks: num(f.weeks.value), area_m2: num(f.area_m2.value), images: ok.map((p) => p.url), gallery: ok.map((p) => (p.caption ? { url: p.url, caption: p.caption } : { url: p.url })),
        product_slugs: d ? [d.slug] : [], design_slug: d && d.design_slug ? d.design_slug : null, published: pub, featured: false, sort: 100 };
      await api('works', { method: 'POST', body: row });
      toast(pub ? 'Published. A social post draft is waiting in Social.' : 'Saved for approval. It is hidden from the website until someone opens it in Projects and presses Approve.');
      location.hash = 'works';
    } catch (ex) { toast(ex.message, true); btns.forEach((x) => (x.disabled = false)); }
  };
  draw();
};
