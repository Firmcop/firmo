// ---------- SEO agent: the weekly site audit on top of SEO › Checks (added by site-sales/overlay.py) ----------
const _seoChecks = seoChecks;
seoChecks = async function (box) {
  box.innerHTML = '<div id="saud"><p class="muted">Loading the site audit…</p></div><div id="schk"></div>';
  const aud = $('#saud', box);
  const draw = async () => {
    const run = (await api('seo_audit_runs?select=*&order=started_at.desc&limit=1').catch(() => []))[0];
    const sevL = { high: 'Important', med: 'Worth fixing', low: 'Small' }, sevC = { high: '#8A1C1C', med: '#6B4A00', low: '#55585E' };
    const busy = run && !run.finished_at && Date.now() - new Date(run.started_at) < 5 * 60000;
    const groups = {}; (run && run.issues || []).forEach((i) => { const k = i.sev + '|' + i.what.replace(/\(\d+[^)]*\)|\d+/g, '#'); (groups[k] = groups[k] || []).push(i); });
    aud.innerHTML = `<div class="card" style="margin-bottom:16px"><div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:baseline">
        <div><h2 style="margin:0">Site audit</h2><p class="small muted" style="margin:4px 0 0">Every Monday morning the SEO agent opens every page in the sitemap and checks what search engines see.</p></div>
        <button class="btn${busy ? ' line' : ''}" id="srun"${busy ? ' disabled' : ''}>${busy ? 'Audit running…' : 'Run audit now'}</button></div>
      ${!run ? '<p class="muted" style="margin:12px 0 0">No audit yet. Press Run audit now.</p>'
        : run.error ? `<p style="margin:12px 0 0;color:#8A1C1C">The last audit failed ${when(run.started_at)}: ${esc(run.error)}</p>`
        : busy ? `<p class="muted" style="margin:12px 0 0">Started ${when(run.started_at)}. This takes a minute or two.</p>`
        : `<p style="margin:12px 0 8px"><b>${run.pages}</b> pages checked ${when(run.finished_at || run.started_at)} · <span style="color:${sevC.high}">${run.high} important</span> · ${run.med} worth fixing · ${run.low} small</p>
          ${(run.notes || []).map((n) => `<p class="small" style="margin:0 0 8px;padding:8px 10px;background:#F1F2F3;border-radius:4px">${esc(n)}</p>`).join('')}
          ${Object.keys(groups).length ? `<div class="tablewrap"><table><thead><tr><th>Priority</th><th>What</th><th>Pages</th><th>How to fix</th></tr></thead><tbody>
            ${Object.entries(groups).map(([k, l]) => { const s = k.split('|')[0]; return `<tr><td style="color:${sevC[s]};font-weight:600;white-space:nowrap">${sevL[s]}</td><td>${esc(l[0].what)}${l.length > 1 ? ` <span class="small muted">× ${l.length}</span>` : ''}</td>
              <td class="small">${l.slice(0, 6).map((i) => `<a href="${esc(i.url.split(',')[0].trim())}" target="_blank" rel="noopener">${esc(i.url)}</a>`).join('<br>')}${l.length > 6 ? `<br><span class="muted">and ${l.length - 6} more</span>` : ''}</td><td class="small">${esc(l[0].fix)}</td></tr>`; }).join('')}</tbody></table></div>`
          : '<p style="margin:0;color:var(--ok)">No problems found.</p>'}`}</div>
      <h2 style="font-size:17px;margin:4px 0 10px">Content checks</h2>`;
    $('#srun', aud).onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Starting…';
      try { const cfg = window.FC_SUPA, t = await FC.auth.token();
        const r = await fetch(cfg.url + '/functions/v1/seo-audit', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Could not start (' + r.status + ')');
        toast('Audit started'); setTimeout(draw, 1500); const poll = setInterval(async () => { if (!document.body.contains(aud)) return clearInterval(poll);
          const x = (await api('seo_audit_runs?select=finished_at&id=eq.' + j.id).catch(() => []))[0]; if (x && x.finished_at) { clearInterval(poll); draw(); } }, 8000);
      } catch (ex) { toast(ex.message, true); b.disabled = false; b.textContent = 'Run audit now'; } };
  };
  await draw();
  return _seoChecks($('#schk', box));
};

// ---------- SEO › Checks › AI suggestions: the AI drafts a search title and description for each page with a title or
// description problem; staff read, edit and apply each one. Saved on the design, project or post itself, or as page settings. ----------
const SEOAI_KEY = 'fc-seo-ai-v1', SEOAI_BATCH = 8;
const _seoChecksAudit = seoChecks;
seoChecks = async function (box) {
  await _seoChecksAudit(box);
  const card = document.createElement('div'); card.className = 'card'; card.id = 'seoai'; card.style.marginBottom = '16px';
  const aud = $('#saud', box); if (aud) aud.after(card); else box.prepend(card);
  seoAiDraw(card);
};
const seoAiLoad = () => { try { return JSON.parse(localStorage.getItem(SEOAI_KEY) || 'null'); } catch (_) { return null; } };
const seoAiSave = (s) => { try { localStorage.setItem(SEOAI_KEY, JSON.stringify(s)); } catch (_) { /* private mode */ } };
const seoAiText = (h, n) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// pages with a title or description problem: from the latest audit, plus published designs, projects and posts with missing or long search text
async function seoAiTargets() {
  const [run, prods, works, posts] = await Promise.all([
    api('seo_audit_runs?select=issues,finished_at&finished_at=not.is.null&error=is.null&order=started_at.desc&limit=1').then((r) => r[0]).catch(() => null),
    api('catalog_products?select=id,slug,name,kind,summary,description,seo_title,seo_description,category:catalog_categories(name)&published=eq.true&kind=in.(building,design)').catch(() => []),
    api('works?select=id,slug,title,type,location,brief,story,seo_title,seo_description&published=eq.true').catch(() => []),
    api('blog_posts?select=id,slug,title,excerpt,body_html,seo_title,seo_description,search_phrase&status=eq.published').catch(() => [])]);
  const T = new Map(), add = (path, prob) => { path = String(path || '').trim(); if (!/^\/[^\s]*$/.test(path) || path.endsWith('…')) return;
    const t = T.get(path) || { path, problems: [] }; if (!t.problems.includes(prob)) t.problems.push(prob); T.set(path, t); };
  ((run && run.issues) || []).forEach((i) => { if (/title|description/i.test(i.what) && !/image|photo|alt\b/i.test(i.what)) String(i.url).split(',').forEach((u) => add(u, i.what)); });
  const check = (path, title, desc) => { if (!String(desc || '').trim()) add(path, 'No meta description'); else if (desc.length > 170) add(path, `Description too long (${desc.length})`); if ((title || '').length > 65) add(path, `Title too long (${title.length} characters)`); };
  prods.forEach((p) => check('/designs/' + encodeURIComponent(p.slug), p.seo_title, p.seo_description || p.summary));
  works.forEach((w) => check('/projects/' + encodeURIComponent(w.slug), w.seo_title, w.seo_description || w.brief));
  posts.forEach((p) => check('/blog/' + encodeURIComponent(p.slug), p.seo_title, p.seo_description || p.excerpt));
  return { list: [...T.values()], data: { prods, works, posts }, runAt: run && run.finished_at };
}
// where a page's search text is kept: the record behind it, or page settings
function seoAiRecord(path, data) {
  let m; const slug = (s) => decodeURIComponent(s);
  if ((m = path.match(/^\/(?:designs|collection)\/([^/?#]+)$/))) { const p = data.prods.find((x) => x.slug === slug(m[1])); if (p) return { table: 'catalog_products', id: p.id, label: 'Design · ' + p.name,
    facts: [p.name, p.category && p.category.name, p.kind, p.summary, seoAiText(p.description, 700)].filter(Boolean).join('. ') }; }
  if ((m = path.match(/^\/(?:projects|works)\/([^/?#]+)$/))) { const w = data.works.find((x) => x.slug === slug(m[1])); if (w) return { table: 'works', id: w.id, label: 'Project · ' + w.title,
    facts: [w.title, w.type, w.location, w.brief, seoAiText(w.story, 700)].filter(Boolean).join('. ') }; }
  if ((m = path.match(/^\/blog\/([^/?#]+)$/))) { const p = data.posts.find((x) => x.slug === slug(m[1])); if (p) return { table: 'blog_posts', id: p.id, label: 'Blog post · ' + p.title,
    facts: [p.title, p.search_phrase && 'Search phrase: ' + p.search_phrase, p.excerpt, seoAiText(p.body_html, 700)].filter(Boolean).join('. ') }; }
  return null;
}
// what the page says now, read from the live site (same origin as the admin)
async function seoAiPage(path) {
  try { const r = await fetch(path, { cache: 'no-store' }); if (!r.ok) return null;
    const d = new DOMParser().parseFromString(await r.text(), 'text/html'); d.querySelectorAll('script,style,noscript,svg,header,footer,nav').forEach((x) => x.remove());
    d.querySelectorAll('h1,h2,h3,h4,p,li,td,th,dd,dt,div,br,a').forEach((x) => x.append(' ')); // keep words apart when the text is flattened
    const meta = d.querySelector('meta[name="description"]'), h1 = d.querySelector('h1');
    return { title: (d.title || '').trim(), description: meta ? (meta.getAttribute('content') || '').trim() : '', h1: h1 ? h1.textContent.trim() : '', text: seoAiText((d.querySelector('main') || d.body || {}).textContent, 900) };
  } catch (_) { return null; }
}

function seoAiDraw(card) {
  const st = seoAiLoad(), items = (st && st.items) || [], open = items.filter((i) => i.status === 'new');
  const done = items.filter((i) => i.status === 'applied').length;
  card.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:baseline">
      <div><h2 style="margin:0">AI suggestions</h2><p class="small muted" style="margin:4px 0 0">The AI drafts a new search title and description for each page with a title or description problem. Read each one, edit it if needed, then apply it.</p></div>
      <button class="btn${open.length ? ' line' : ''}" id="sai-go">${items.length ? 'Suggest again' : 'Suggest fixes with AI'}</button></div>
    <p class="small muted" id="sai-st" role="status" aria-live="polite" style="margin:10px 0 0">${st ? `Suggested ${when(st.at)} · ${open.length} to review${done ? ' · ' + done + ' applied' : ''}` : ''}</p>
    ${open.length ? `<div class="tools" style="margin:10px 0"><button class="btn" id="sai-all">Apply all checked (${open.length})</button><span class="small muted">Changes show on the website within about 5 minutes.</span></div>` : ''}
    <div id="sai-list" style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:8px">${open.map((it) => seoAiItem(it)).join('')}</div>`;
  $('#sai-go', card).onclick = () => seoAiRun(card);
  const list = $('#sai-list', card);
  const upd = (el) => { const t = el.querySelector('[data-f=title]'), d = el.querySelector('[data-f=description]');
    el.querySelector('[data-c=title]').textContent = t.value.length + ' / 60'; el.querySelector('[data-c=title]').style.color = t.value.length > 65 || t.value.length < 20 ? '#8A1C1C' : '';
    el.querySelector('[data-c=description]').textContent = d.value.length + ' / 155'; el.querySelector('[data-c=description]').style.color = d.value.length > 170 || d.value.length < 70 ? '#8A1C1C' : '';
    el.querySelector('.sai-pv').innerHTML = snippet(t.value, location.origin + el.dataset.path, d.value); };
  list.querySelectorAll('[data-k]').forEach((el) => { upd(el); el.addEventListener('input', () => upd(el)); });
  const finish = (k, status) => { const s = seoAiLoad(); const it = s.items.find((x) => x.key === k); if (it) it.status = status; seoAiSave(s); };
  list.onclick = async (e) => { const b = e.target.closest('button[data-a]'); if (!b) return; const el = b.closest('[data-k]'), k = el.dataset.k;
    if (b.dataset.a === 'skip') { finish(k, 'skipped'); el.remove(); return seoAiDraw(card); }
    b.disabled = true; b.textContent = 'Saving…';
    try { const r = await seoAiApply(seoAiLoad().items.find((x) => x.key === k), el); finish(k, 'applied'); toast(r === 'nothing' ? 'Nothing changed' : 'Applied: ' + r); seoAiDraw(card); }
    catch (ex) { toast(ex.message, true); b.disabled = false; b.textContent = 'Apply'; } };
  const all = $('#sai-all', card); if (all) all.onclick = async () => { all.disabled = true; let ok = 0, bad = 0;
    for (const el of [...list.querySelectorAll('[data-k]')]) { if (!el.querySelector('[data-use]').checked) continue; all.textContent = `Applying ${ok + bad + 1}…`;
      try { await seoAiApply(seoAiLoad().items.find((x) => x.key === el.dataset.k), el); finish(el.dataset.k, 'applied'); ok++; } catch (ex) { bad++; toast(el.dataset.path + ': ' + ex.message, true); } }
    toast(ok + ' applied' + (bad ? ', ' + bad + ' failed' : '')); seoAiDraw(card); };
}
function seoAiItem(it) {
  const f = (k, rows, lim) => { const cur = it.cur[k] || '', sug = it.sug[k], val = sug || cur, label = k === 'title' ? 'Search title' : 'Search description';
    return `<label class="fl wide" style="margin:0">${label} <span class="small muted" data-c="${k}"></span>${sug ? '' : ' <span class="small muted">· the AI kept the current one</span>'}
      ${rows ? `<textarea data-f="${k}" rows="${rows}" maxlength="${lim}">${esc(val)}</textarea>` : `<input data-f="${k}" value="${esc(val)}" maxlength="${lim}">`}
      ${sug && cur && sug !== cur ? `<span class="small muted" style="display:block;margin-top:2px">Now: ${esc(cur)}</span>` : ''}</label>`; };
  return `<div data-k="${esc(it.key)}" data-path="${esc(it.path)}" style="border:1px solid #E2E3E5;border-radius:6px;padding:14px;background:#FAFAFB;min-width:0;box-sizing:border-box;overflow-wrap:anywhere">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px">
      <label class="ck" style="margin:0"><input type="checkbox" data-use checked><a class="mono small" href="${esc(it.path)}" target="_blank" rel="noopener">${esc(it.path)}</a></label>
      <span class="small muted">Saves to: ${esc(it.target ? it.target.label : 'Page settings')}</span></div>
    <p class="small" style="margin:0 0 8px">${it.problems.map((p) => `<span class="pill due" style="margin:0 4px 4px 0">${esc(p)}</span>`).join('')}</p>
    <div class="f" style="gap:10px;grid-template-columns:minmax(0,1fr)">${f('title', 0, 70)}${f('description', 3, 170)}</div>
    <div class="sai-pv" style="margin:10px 0"></div>
    ${it.why ? `<p class="small muted" style="margin:0 0 8px">AI: ${esc(it.why)}</p>` : ''}
    <div class="tools"><button class="btn sm" type="button" data-a="apply">Apply</button><button class="btn sm line" type="button" data-a="skip">Skip</button></div></div>`;
}
// save one reviewed suggestion; only fields that differ from what the page shows now are written
async function seoAiApply(it, el) {
  const title = el.querySelector('[data-f=title]').value.replace(/\s+/g, ' ').trim(), desc = el.querySelector('[data-f=description]').value.replace(/\s+/g, ' ').trim();
  const ch = {}; if (title && title !== (it.cur.title || '')) ch.title = title; if (desc && desc !== (it.cur.description || '')) ch.description = desc;
  if (!Object.keys(ch).length) return 'nothing';
  // page settings win over the record's own text, so if this page already has page settings for a field, change them there
  const ov = (await api('seo_overrides?select=path,title,description&path=eq.' + encodeURIComponent(it.path)).catch(() => []))[0];
  const viaOv = !it.target || (ov && ((ch.title && ov.title) || (ch.description && ov.description)));
  if (viaOv) { await api('seo_overrides?on_conflict=path', { method: 'POST', body: { path: it.path, ...ch }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); return 'page settings for ' + it.path; }
  await api(it.target.table + '?id=eq.' + encodeURIComponent(it.target.id), { method: 'PATCH', body: { ...(ch.title ? { seo_title: ch.title } : {}), ...(ch.description ? { seo_description: ch.description } : {}) }, headers: { Prefer: 'return=minimal' } });
  return it.target.label;
}
async function seoAiRun(card) {
  const st = $('#sai-st', card), go = $('#sai-go', card); go.disabled = true;
  try {
    st.textContent = 'Finding pages with title or description problems…';
    const { list, data } = await seoAiTargets();
    if (!list.length) { st.textContent = 'No title or description problems found. Run the audit again after changes.'; go.disabled = false; return; }
    st.textContent = `Reading ${list.length} pages…`;
    const pages = []; for (let i = 0; i < list.length; i += 6) pages.push(...await Promise.all(list.slice(i, i + 6).map((t) => seoAiPage(t.path))));
    const items = list.map((t, i) => { const pg = pages[i] || {}, rec = seoAiRecord(t.path, data);
      return { key: 'p' + i, path: t.path, problems: t.problems, target: rec ? { table: rec.table, id: rec.id, label: rec.label } : null,
        cur: { title: pg.title || '', description: pg.description || '' }, h1: pg.h1 || '', facts: [rec && rec.facts, pg.text].filter(Boolean).join(' | ').slice(0, 1500),
        kind: rec ? rec.table.replace('catalog_products', 'design').replace('works', 'project').replace('blog_posts', 'blog post') : 'website page', sug: {}, why: '', status: 'new' }; });
    const titles = pages.map((p) => p && p.title).filter(Boolean);
    let failed = 0;
    for (let i = 0; i < items.length; i += SEOAI_BATCH) {
      const batch = items.slice(i, i + SEOAI_BATCH);
      st.textContent = `Asking the AI… ${Math.min(i + SEOAI_BATCH, items.length)} of ${items.length} pages`;
      try { const o = await aiCall({ task: 'seo_fixes', other_titles: titles, items: batch.map((x) => ({ key: x.key, path: x.path, problems: x.problems, title: x.cur.title, description: x.cur.description, h1: x.h1, kind: x.kind, facts: x.facts })) });
        (o.fixes || []).forEach((fx) => { const it = batch.find((x) => x.key === fx.key); if (it) { it.sug = { title: fx.title, description: fx.description }; it.why = fx.why; } });
      } catch (ex) { failed += batch.length; toast(ex.message, true); if (/limit|refused|billing/i.test(ex.message)) break; }
    }
    const got = items.filter((x) => x.sug.title || x.sug.description);
    seoAiSave({ at: new Date().toISOString(), items: got });
    seoAiDraw(card);
    if (failed) toast(failed + ' pages got no suggestion; press Suggest again to retry', true);
  } catch (ex) { st.textContent = ex.message; go.disabled = false; }
}
