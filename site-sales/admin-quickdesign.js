// ---------- New design from photos or renders (added by site-sales/overlay.py) ----------
// Same idea as New project from photos (admin-quickwork.js): add pictures by upload or paste, the AI helper reads them
// (name, category, short and full description, features, a caption for each picture, the best cover, real photo or render),
// staff check it and save it for approval or publish. It becomes a building in Designs (Collection) without a 3D layout;
// one can be added later in its 3D design tab. What each picture is goes into catalog_products.image_kinds, so the website
// labels each one correctly (Photo, 3D render, Floor plan, AI illustration).
const QD_KINDS = [
  ['photo-exterior', 'Photo, outside', 'Photo', 'exterior'], ['photo-interior', 'Photo, inside', 'Photo', 'interior'],
  ['render-exterior', '3D render, outside', '3D render', 'exterior'], ['render-interior', '3D render, inside', '3D render', 'interior'],
  ['plan', 'Floor plan or drawing', 'Floor plan', 'plan'], ['ai-exterior', 'AI illustration', 'AI illustration', 'exterior']];
// the AI's reading of one picture → one of the choices above
const qdKindOf = (x) => { const k = aipKind(x.kind), inside = x.view === 'interior';
  return /plan|drawing/.test(k) ? 'plan' : k === 'illustration' ? 'ai-exterior' : k === 'real photo' ? (inside ? 'photo-interior' : 'photo-exterior') : (inside ? 'render-interior' : 'render-exterior'); };

VIEWS.quickdesign = async (m) => {
  await loadCats();
  const cats = CATS.filter((c) => (c.scopes || []).includes('collection') && c.parent_id);   // the categories designs sit in (Homes, Offices...)
  const folder = 'catalog/new-' + new Date().toISOString().slice(0, 10) + '-' + Math.random().toString(36).slice(2, 7);
  const photos = []; let uploading = 0;
  m.innerHTML = `<div class="top"><div><p class="eb">Designs</p><h1>New design from photos or renders</h1></div><div class="tools"><button class="btn line" type="button" onclick="location.hash='collection'">All designs</button></div></div>
    <ol class="qw-how"><li><b>Add the pictures:</b> photos, 3D renders or plans. Upload them, or copy and paste them straight in.</li><li><b>The AI fills in the design:</b> a name, the category, the descriptions and features, a caption for each picture, the best cover, and whether each one is a real photo or a render.</li><li><b>Check it and save for approval.</b> It stays off the website until someone approves it in Designs.</li></ol>
    <form class="f qw" id="qd" style="max-width:760px" novalidate>
      <section class="card wide"><h3 style="margin-top:0">1. Pictures and notes</h3>
        <div class="qw-in"><label class="qw-drop">Choose pictures<input type="file" id="qdf" multiple accept="image/*"></label><button class="btn line qw-paste" type="button" id="qdpaste">Paste a picture</button></div>
        <p class="small muted" style="margin:0">You can also paste: copy a picture (right-click › Copy image), then press Ctrl+V here (Cmd+V on a Mac, long-press › Paste on a phone). Pasting gives the size the picture was copied at, often a smaller preview; for full HD, upload the original file.</p>
        <p class="small muted" id="qdst" role="status" aria-live="polite">The first picture is the cover. Use the arrows to change the order.</p>
        <div id="qdg" class="qw-g qd-g"></div>
        <label class="fl wide">Notes for the AI <span class="small muted">(optional, but the words come out much better)</span><textarea name="notes" rows="3" placeholder="e.g. Two 40 ft containers side by side, 2 bedrooms, open kitchen, covered deck. Made for rental cabins."></textarea><span class="small muted">What the pictures cannot show: sizes, rooms, finishes, who it suits. The AI uses every fact here; change the notes and it rewrites the words.</span></label>
        <div id="qdout"></div></section>
      <section class="card wide"><h3 style="margin-top:0">2. About it</h3>
        <label class="fl wide">Design name<input name="name" required maxlength="90" placeholder="e.g. Two-Bedroom Veranda Cabin"></label>
        <label class="fl wide">Category <span class="small muted">(where it shows on Designs)</span><select name="category" required><option value="">Choose…</option>${cats.map((c) => `<option value="${esc(c.id)}">${esc(catPath(c.id))}</option>`).join('')}</select></label>
        <div class="wide tools"><button class="btn line" type="button" id="qdread">Read the pictures again (AI)</button></div></section>
      <section class="card wide"><h3 style="margin-top:0">3. Check the words</h3>
        <label class="fl wide">Short description <span class="small muted">(one sentence, on the design card)</span><textarea name="summary" rows="2" maxlength="220"></textarea></label>
        <label class="fl wide">Full description<textarea name="description" rows="6"></textarea></label>
        <label class="fl wide">Features <span class="small muted">(one per line)</span><textarea name="features" rows="4"></textarea></label>
        <p class="small muted" style="margin:0">Prices are not set here: add a starting price later in Designs › Starting prices, where it is approved before it shows.</p></section>
      <div class="wide tools qw-acts"><button class="btn" type="submit" data-pub="0">Save for approval</button><button class="btn line" type="submit" data-pub="1">Publish now</button></div>
    </form>`;
  qwCss();
  if (!document.getElementById('qd-css')) { const s = document.createElement('style'); s.id = 'qd-css';
    s.textContent = '.qd-g{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}.qd-g .qd-it{display:grid;gap:4px}.qd-g select{width:100%;min-height:34px;font-size:12.5px;border:1px solid #C9CBCE;border-radius:3px;background:#fff}';
    document.head.appendChild(s); }
  const f = $('#qd', m), grid = $('#qdg', m), st = $('#qdst', m);
  const draw = () => {
    grid.innerHTML = photos.map((p, i) => `<div class="qd-it"><figure>${p.url ? `<img src="${esc(qwThumb(p.url))}" alt="">` : p.preview ? `<img src="${p.preview}" alt="">` : ''}${i === 0 ? '<span class="cov">COVER</span>' : ''}${qwDim(p)}${p.url ? '' : `<span class="up">${p.error ? 'Failed: tap ✕' : 'Uploading…'}</span>`}
      <figcaption><button type="button" data-mv="${i}" data-d="-1" aria-label="Move picture ${i + 1} earlier" ${i === 0 ? 'disabled' : ''}>←</button><button type="button" data-rm="${i}" aria-label="Remove picture ${i + 1}">✕</button><button type="button" data-mv="${i}" data-d="1" aria-label="Move picture ${i + 1} later" ${i === photos.length - 1 ? 'disabled' : ''}>→</button></figcaption></figure>
      <select data-k="${i}" aria-label="What picture ${i + 1} is">${QD_KINDS.map(([v, l]) => `<option value="${v}" ${p.kind === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`).join('');
    st.textContent = uploading ? `Uploading ${uploading} picture${uploading === 1 ? '' : 's'}…` : photos.length ? `${photos.length} picture${photos.length === 1 ? '' : 's'}. The first is the cover. Check what each one is: it sets the label on the website.${qwSmallNote(photos)}` : 'The first picture is the cover. Use the arrows to change the order.';
    grid.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [photos[i], photos[j]] = [photos[j], photos[i]]; draw(); });
    grid.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { photos.splice(+b.dataset.rm, 1); draw(); });
    grid.querySelectorAll('select[data-k]').forEach((x) => x.onchange = () => { photos[+x.dataset.k].kind = x.value; photos[+x.dataset.k].kindSet = true; });
  };
  async function addFiles(files) {
    const items = files.map((file) => ({ file, url: '', preview: URL.createObjectURL(file), error: false, kind: 'render-exterior' })); photos.push(...items); uploading += items.length; draw();
    for (const it of items) {
      try { const up = await qwShrink(it.file); it.dims = up.dims; it.url = await uploadFile(up, folder); } catch (ex) { it.error = true; toast(ex.message, true); }
      uploading--; draw();
    }
    if (!uploading) readPics(false);
  }
  $('#qdf', m).onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; addFiles(files); };
  qwPasteSetup(f, $('#qdpaste', m), (files) => addFiles(files));

  // the AI reads the pictures once they have uploaded; "Read the pictures again" runs it on demand
  // mode: false = automatic after upload, 'notes' = the notes changed, true = "Read the pictures again"
  let readFor = '', readNotes = null; const edited = new Set();
  ['name', 'summary', 'description', 'features', 'category'].forEach((n) => f[n].addEventListener('input', () => edited.add(n)));
  async function readPics(force) {
    const b = $('#qdread', m), out = $('#qdout', m);
    if (uploading) return toast('Wait for the pictures to finish uploading', true);
    const ok = photos.filter((p) => p.url), key = ok.map((p) => p.url).join('|');
    if (!ok.length) return force ? toast('Add some pictures first', true) : null;
    if (!force && key === readFor) return;
    readFor = key; readNotes = f.notes.value.trim();
    out.innerHTML = `<p class="small muted" style="margin:8px 0 0">${force === 'notes' ? 'Rewriting with your notes…' : 'The AI is looking at the pictures…'}</p>`;
    const catName = (id) => (cats.find((c) => c.id === id) || {}).name || '';
    const res = await aipRun(b, out, ok.map((p) => p.url), { for: 'design', name: f.name.value.trim(), category: catName(f.category.value), notes: f.notes.value.trim(), categories: cats.map((c) => c.name) });
    if (!res) { out.innerHTML = '<p class="small muted" style="margin:8px 0 0">The AI could not read the pictures. You can still fill everything in yourself.</p>'; readFor = ''; return; }
    (res.photos || []).forEach((x) => { const p = ok[x.i]; if (!p) return; if (x.caption) p.caption = x.caption; if (!p.kindSet) p.kind = /\/library\/ai-photos\//.test(p.url) ? 'ai-exterior' : qdKindOf(x); });
    if (force === true) edited.clear();
    const fill = (el, v) => { if (v && (force === true || !el.value.trim() || (force === 'notes' && !edited.has(el.name)))) el.value = v; };
    fill(f.name, res.name); fill(f.summary, res.summary); fill(f.description, res.description);
    if ((res.features || []).length) fill(f.features, res.features.join('\n'));
    const cat = cats.find((c) => c.name === res.category); if (cat && (force === true || !f.category.value || (force === 'notes' && !edited.has('category')))) f.category.value = cat.id;
    draw();
    out.innerHTML = `<div class="aip"><h4>What the AI sees</h4>${aipPhotosHtml(res, ok.map((p) => p.url))}
      <p class="small" style="margin:0">${readNotes ? 'Written with your notes. ' : 'No notes yet: add some above for better words. '}The name, category and words have been filled in, each picture has a caption, and the list under each picture says what it is.${cat ? '' : ' Choose the category yourself: none of them was a clear fit.'} Check everything before you save.</p>
      ${res.cover > 0 && ok[res.cover] ? `<div class="tools"><button class="btn sm" type="button" data-cv>Make picture ${res.cover + 1} the cover</button></div>` : ''}${aipDone(res)}</div>`;
    const cv = $('[data-cv]', out); if (cv) cv.onclick = () => { const it = ok[res.cover], i = photos.indexOf(it); if (i > 0) { photos.splice(i, 1); photos.unshift(it); readFor = photos.filter((p) => p.url).map((p) => p.url).join('|'); draw(); } cv.remove(); };
  }
  $('#qdread', m).onclick = () => readPics(true);
  // new or changed notes after a reading: read again with them (fields typed over by hand are kept)
  f.notes.addEventListener('change', () => { if (readFor && f.notes.value.trim() !== readNotes && !uploading) readPics('notes'); });

  f.onsubmit = async (e) => {
    e.preventDefault(); const pub = e.submitter && e.submitter.dataset.pub === '1', btns = f.querySelectorAll('.qw-acts .btn');
    const ok = photos.filter((p) => p.url);
    if (uploading) return toast('Wait for the pictures to finish uploading', true);
    if (!ok.length) return toast('Add at least one picture', true);
    const name = f.name.value.trim(); if (name.length < 3) { f.name.focus(); return toast('Give the design a name, or press "Read the pictures again"', true); }
    if (!f.category.value) { f.category.focus(); return toast('Choose a category', true); }
    btns.forEach((x) => (x.disabled = true));
    try {
      let base = 'firmcop-' + slugify(name), slug = base;
      const taken = new Set((await api('catalog_products?select=slug&slug=like.' + encodeURIComponent(base) + '*')).map((x) => x.slug));
      for (let n = 2; taken.has(slug); n++) slug = base + '-' + n;
      const K = Object.fromEntries(QD_KINDS.map(([v, , label, view]) => [v, { label, view }]));
      const urls = ok.map((p) => p.url), cover = (ok.find((p) => K[p.kind].view !== 'plan') || ok[0]).url;
      const row = { name, slug, kind: 'building', category_id: f.category.value, summary: f.summary.value.trim() || null, description: f.description.value.trim() || null,
        features: f.features.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12), cover_url: cover, images: urls,
        image_kinds: Object.fromEntries(ok.map((p) => [p.url, K[p.kind]])), price_mode: 'quote', base_price: 0, rate: 0, unit: 'no.', published: pub, featured: false, sort: 100, shape: {}, specs: {} };
      const [prod] = await api('catalog_products', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
      await api('product_media', { method: 'POST', body: ok.map((p, i) => ({ product_id: prod.id, url: p.url, kind: K[p.kind].view === 'plan' ? 'drawing' : 'photo', caption: p.caption || null, sort: i })) }).catch(() => {});
      toast(pub ? 'Published. It is on the Designs pages now.' : 'Saved for approval. It is hidden from the website until someone opens it in Designs and presses Approve.');
      location.hash = 'collection';
    } catch (ex) { toast(ex.message, true); btns.forEach((x) => (x.disabled = false)); }
  };
  draw();
};
