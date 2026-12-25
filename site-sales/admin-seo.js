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
  if (window._seoAiAuto) { window._seoAiAuto = false; card.scrollIntoView({ block: 'start' }); seoAiRun(card); }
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
  // Google Search Console: pages close to the top 3 for a real search, or shown often but rarely clicked
  const G = await gscLoad().catch(() => null);
  if (G && G.good) { new Set([...G.near.map((r) => r.page), ...G.lowctr.map((p) => p.page)]).forEach((pg) => gscFor(pg, G).problems.forEach((pr) => add(pg, pr))); }
  const list = [...T.values()].map((t) => ({ ...t, searches: G && G.good ? gscFor(t.path, G).searches : [] }));
  // pages with ranking opportunities first, then by how often Google shows them
  const views = (t) => t.searches.reduce((s, q) => s + q.i, 0); list.sort((a, b) => (b.problems.some((x) => /Google/.test(x)) - a.problems.some((x) => /Google/.test(x))) || views(b) - views(a));
  return { list, data: { prods, works, posts }, runAt: run && run.finished_at };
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
      <div><h2 style="margin:0">AI suggestions</h2><p class="small muted" style="margin:4px 0 0">The AI drafts a new search title and description for each page with a title or description problem, or a ranking opportunity on Google (SEO › Google searches), aimed at the phrases people really search. Read each one, edit it if needed, then apply it.</p></div>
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
    ${it.aim ? `<p class="small" style="margin:0 0 6px">Targets the Google search <b>“${esc(it.aim)}”</b></p>` : ''}
    ${(it.searches || []).length ? `<p class="small muted" style="margin:0 0 6px">Google searches for this page: ${it.searches.slice(0, 4).map((q) => `${esc(q.q)} <span class="mono">#${Number(q.p).toFixed(0)} · ${gscN(q.i)} views</span>`).join(' · ')}</p>` : ''}
    ${it.why ? `<p class="small muted" style="margin:0 0 8px">AI: ${esc(it.why)}</p>` : ''}
    ${it.tip ? `<p class="small" style="margin:0 0 8px;padding:8px 10px;background:#EEF4FF;border-radius:4px"><b>Also do on the page:</b> ${esc(it.tip)}</p>` : ''}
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
        cur: { title: pg.title || '', description: pg.description || '' }, h1: pg.h1 || '', searches: t.searches || [], facts: [rec && rec.facts, pg.text].filter(Boolean).join(' | ').slice(0, 1500),
        kind: rec ? rec.table.replace('catalog_products', 'design').replace('works', 'project').replace('blog_posts', 'blog post') : 'website page', sug: {}, why: '', status: 'new' }; });
    const titles = pages.map((p) => p && p.title).filter(Boolean);
    let failed = 0;
    for (let i = 0; i < items.length; i += SEOAI_BATCH) {
      const batch = items.slice(i, i + SEOAI_BATCH);
      st.textContent = `Asking the AI… ${Math.min(i + SEOAI_BATCH, items.length)} of ${items.length} pages`;
      try { const o = await aiCall({ task: 'seo_fixes', other_titles: titles, items: batch.map((x) => ({ key: x.key, path: x.path, problems: x.problems, title: x.cur.title, description: x.cur.description, h1: x.h1, kind: x.kind, facts: x.facts, searches: x.searches })) });
        (o.fixes || []).forEach((fx) => { const it = batch.find((x) => x.key === fx.key); if (it) { it.sug = { title: fx.title, description: fx.description }; it.why = fx.why; it.aim = fx.target || ''; it.tip = fx.tip || ''; } });
      } catch (ex) { failed += batch.length; toast(ex.message, true); if (/limit|refused|billing/i.test(ex.message)) break; }
    }
    const got = items.filter((x) => x.sug.title || x.sug.description || x.tip);
    seoAiSave({ at: new Date().toISOString(), items: got });
    seoAiDraw(card);
    if (failed) toast(failed + ' pages got no suggestion; press Suggest again to retry', true);
  } catch (ex) { st.textContent = ex.message; go.disabled = false; }
}

// ---------- SEO › Google searches: Search Console data (gsc-sync, db/site/331_search_console.sql) turned into ranking
// opportunities. The AI suggestions on SEO › Checks use the same data to target the phrases people really search. ----------
// rough share of searchers who click each position on Google, used to spot titles that under-perform
const GSC_CTR = [0, .28, .15, .10, .07, .055, .045, .035, .03, .025, .02];
const gscExp = (pos) => pos <= 10 ? GSC_CTR[Math.max(1, Math.round(pos))] : pos <= 20 ? .01 : .003;
const gscPct = (x) => (x * 100).toFixed(x < .1 ? 1 : 0) + '%';
const gscN = (n) => Math.round(n).toLocaleString('en-GB');
async function gscLoad(force) {
  if (window._gsc && !force) return window._gsc;
  const runs = await api('seo_gsc_runs?select=*&order=started_at.desc&limit=5').catch(() => []);
  const last = runs[0] || null, good = runs.find((r) => r.finished_at && !r.error) || null;
  let rows = [];
  if (good) for (let off = 0; off < 6000; off += 1000) {
    const part = await api(`seo_gsc_rows?select=page,query,clicks,impressions,ctr,position&run_id=eq.${good.id}&impressions=gte.2&order=impressions.desc&limit=1000&offset=${off}`).catch(() => []);
    rows = rows.concat(part); if (part.length < 1000) break;
  }
  const pages = new Map(), byPage = new Map(), byQuery = new Map();
  rows.forEach((r) => { if (!r.query) { pages.set(r.page, r); return; }
    (byPage.get(r.page) || byPage.set(r.page, []).get(r.page)).push(r); (byQuery.get(r.query) || byQuery.set(r.query, []).get(r.query)).push(r); });
  // opportunities
  const near = rows.filter((r) => r.query && r.position >= 4 && r.position <= 20 && r.impressions >= 10)
    .map((r) => ({ ...r, gain: r.impressions * Math.max(0, gscExp(3) - r.ctr) })).sort((a, b) => b.gain - a.gain).slice(0, 25);
  const lowctr = [...pages.values()].filter((p) => p.impressions >= 50 && p.position <= 15 && p.ctr < gscExp(p.position) * 0.5).sort((a, b) => b.impressions - a.impressions).slice(0, 15);
  const competing = [...byQuery.entries()].map(([q, l]) => [q, l.filter((r) => r.impressions >= 5 && r.position <= 40)]).filter(([, l]) => new Set(l.map((r) => r.page)).size >= 2)
    .map(([q, l]) => ({ query: q, pages: l.sort((a, b) => a.position - b.position), impressions: l.reduce((s, r) => s + r.impressions, 0) })).sort((a, b) => b.impressions - a.impressions).slice(0, 15);
  const gaps = [...byQuery.entries()].map(([q, l]) => ({ query: q, best: l.reduce((m, r) => (r.position < m.position ? r : m), l[0]), impressions: l.reduce((s, r) => s + r.impressions, 0) }))
    .filter((g) => g.best.position > 20 && g.impressions >= 10).sort((a, b) => b.impressions - a.impressions).slice(0, 20);
  window._gsc = { last, good, rows, pages, byPage, byQuery, near, lowctr, competing, gaps };
  return window._gsc;
}
// what the AI suggestions should know about a page from Google: its top searches, and ranking problems worth fixing
function gscFor(path, G) {
  if (!G || !G.good) return { searches: [], problems: [] };
  // only the page that ranks best for a search is told about it, so two pages never chase the same phrase
  const owns = (r) => !(G.byQuery.get(r.query) || []).some((o) => o.page !== r.page && o.position < r.position && o.impressions >= 5);
  const qs = (G.byPage.get(path) || []).filter(owns).sort((a, b) => b.impressions - a.impressions).slice(0, 8);
  const problems = [];
  G.near.filter((r) => r.page === path && owns(r)).slice(0, 2).forEach((r) => problems.push(`Ranks #${r.position.toFixed(0)} on Google for "${r.query}" (${gscN(r.impressions)} views, ${gscPct(r.ctr)} clicked): close to the top 3`));
  const p = G.lowctr.find((x) => x.page === path); if (p) problems.push(`Shown ${gscN(p.impressions)} times on Google at position ${p.position.toFixed(0)} but only ${gscPct(p.ctr)} clicked`);
  return { searches: qs.map((r) => ({ q: r.query, i: r.impressions, c: r.clicks, p: r.position })), problems };
}

const _seoView = VIEWS.seo;
VIEWS.seo = async (m, tab) => {
  tab = tab || location.hash.split('/')[1] || 'checks';
  if (tab !== 'search') {
    await _seoView(m, tab);
  } else {
    m.innerHTML = `<div class="top"><div><p class="eb">Website</p><h1>SEO</h1></div><div class="tools"><a class="btn line" href="/sitemap.xml" target="_blank" rel="noopener">Sitemap</a></div></div>
      <div class="tabs" role="tablist" style="margin-bottom:14px">${[['checks', 'Checks'], ['pages', 'Page settings'], ['redirects', 'Redirects'], ['indexing', 'Sitemap and indexing']].map(([k, l]) => `<button type="button" role="tab" data-st="${k}" aria-selected="false">${l}</button>`).join('')}</div><div id="sbox"><p class="muted">Loading…</p></div>`;
    m.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { history.replaceState(null, '', '#seo/' + b.dataset.st); VIEWS.seo(m, b.dataset.st); });
  }
  // the Google searches tab, second in the row
  const bar = $('.tabs', m); if (bar && !$('[data-st="search"]', bar)) {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.st = 'search'; b.textContent = 'Google searches'; b.setAttribute('aria-selected', String(tab === 'search'));
    b.onclick = () => { history.replaceState(null, '', '#seo/search'); VIEWS.seo(m, 'search'); };
    const first = bar.querySelector('[data-st]'); if (first && first.nextSibling) bar.insertBefore(b, first.nextSibling); else bar.appendChild(b);
  }
  if (tab === 'search') return seoGoogle($('#sbox', m));
};

async function seoGoogle(box) {
  const G = await gscLoad(true);
  const busy = G.last && !G.last.finished_at && Date.now() - new Date(G.last.started_at) < 5 * 60000;
  const notSet = G.last && G.last.error && /not connected|GSC_SERVICE_ACCOUNT_JSON|has not been added|no access|refused|Search Console API/i.test(G.last.error);
  const t = (G.good && G.good.totals) || {};
  const link = (p) => `<a class="mono small" href="${esc(p)}" target="_blank" rel="noopener">${esc(p)}</a>`;
  box.innerHTML = `<div class="card" style="margin-bottom:16px"><div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:baseline">
      <div><h2 style="margin:0">Google searches</h2><p class="small muted" style="margin:4px 0 0">From Google Search Console: what people searched before they saw firmcop.com, and where each page ranks. Refreshed every Monday morning.</p></div>
      <button class="btn${busy ? ' line' : ''}" id="gref"${busy ? ' disabled' : ''}>${busy ? 'Reading Google…' : 'Refresh from Google'}</button></div>
    ${G.last && G.last.error ? `<p style="margin:12px 0 0;color:#8A1C1C">The last refresh failed ${when(G.last.started_at)}: ${esc(G.last.error)}</p>` : ''}
    ${G.good ? `<p style="margin:12px 0 0"><b>${esc(G.good.start_date)}</b> to <b>${esc(G.good.end_date)}</b> · ${esc(G.good.property || '')} · read ${when(G.good.finished_at)}</p>` : ''}</div>
    ${!G.good ? seoGoogleSetup(notSet || !G.last) : `
    <div class="tiles">${[[gscN(t.clicks || 0), 'Clicks from Google'], [gscN(t.impressions || 0), 'Times shown in Google'], [gscPct(t.ctr || 0), 'Click rate'], [(t.position || 0).toFixed(1), 'Average position'], [gscN(t.phrases || 0), 'Search phrases']].map(([n, l]) => `<div class="tile" style="cursor:default"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')}</div>
    <div class="card" style="margin-top:14px;background:#FFF6E5;border-color:#E9C98A;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
      <div><b>Let the AI fix the pages below</b><br><span class="small">It rewrites each page's title and description around the search phrase that can win the most clicks, and suggests one change to the page. You check each one before it is saved.</span></div>
      <button class="btn" id="gai" ${G.near.length || G.lowctr.length ? '' : 'disabled'}>Suggest fixes with AI</button></div>
    ${seoGoogleTable('Close to the top', 'Searches where a page ranks 4 to 20. Moving into the top 3 usually brings several times more clicks. Ranked by the clicks you could gain.',
      ['Search', 'Page', 'Position', 'Views', 'Clicked'], G.near.map((r) => [esc(r.query), link(r.page), r.position.toFixed(1), gscN(r.impressions), gscPct(r.ctr)]))}
    ${seoGoogleTable('Shown often, rarely clicked', 'Pages Google shows a lot but people pass over. A clearer, more specific title and description usually fixes this.',
      ['Page', 'Position', 'Views', 'Clicked', 'Expected'], G.lowctr.map((p) => [link(p.page), p.position.toFixed(1), gscN(p.impressions), gscPct(p.ctr), gscPct(gscExp(p.position))]))}
    ${seoGoogleTable('Pages competing for the same search', 'Two of your pages show for one search, so Google splits them and both rank lower. Make one page clearly about this search and link to it from the other.',
      ['Search', 'Pages (position)', 'Views'], G.competing.map((c) => [esc(c.query), c.pages.map((r) => `${link(r.page)} <span class="small muted">#${r.position.toFixed(0)}</span>`).join('<br>'), gscN(c.impressions)]))}
    ${seoGoogleTable('Searches with no good page yet', 'People search this and Google shows you, but on page 3 or later: no page really answers it. A blog post or page about it can win these searches.',
      ['Search', 'Best page now', 'Position', 'Views', ''], G.gaps.map((g, i) => [esc(g.query), link(g.best.page), g.best.position.toFixed(0), gscN(g.impressions), `<button class="btn sm line" type="button" data-gap="${i}">Add as blog idea</button>`]))}
    <details class="card" style="margin-top:14px"><summary style="cursor:pointer;font-weight:600">Top searches and top pages</summary>
      ${seoGoogleTable('Top searches', '', ['Search', 'Page', 'Clicks', 'Views', 'Position'], G.rows.filter((r) => r.query).slice(0, 30).map((r) => [esc(r.query), link(r.page), gscN(r.clicks), gscN(r.impressions), r.position.toFixed(1)]))}
      ${seoGoogleTable('Top pages', '', ['Page', 'Clicks', 'Views', 'Clicked', 'Position'], [...G.pages.values()].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 30).map((p) => [link(p.page), gscN(p.clicks), gscN(p.impressions), gscPct(p.ctr), p.position.toFixed(1)]))}
    </details>`}`;
  $('#gref', box).onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Starting…';
    try { const cfg = window.FC_SUPA, tk = await FC.auth.token();
      const r = await fetch(cfg.url + '/functions/v1/gsc-sync', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Could not start (' + r.status + ')');
      toast('Reading Google Search Console…'); const poll = setInterval(async () => { if (!document.body.contains(box)) return clearInterval(poll);
        const x = (await api('seo_gsc_runs?select=finished_at&id=eq.' + j.id).catch(() => []))[0]; if (x && x.finished_at) { clearInterval(poll); seoGoogle(box); } }, 5000);
      setTimeout(() => seoGoogle(box), 1500);
    } catch (ex) { toast(ex.message, true); b.disabled = false; b.textContent = 'Refresh from Google'; } };
  const gai = $('#gai', box); if (gai) gai.onclick = () => { window._seoAiAuto = true; location.hash = 'seo/checks'; };
  box.querySelectorAll('[data-gap]').forEach((b) => b.onclick = async () => { const g = G.gaps[+b.dataset.gap]; b.disabled = true;
    const title = g.query.charAt(0).toUpperCase() + g.query.slice(1);
    try { await api('blog_posts', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { title, slug: slugify(g.query) + '-' + Date.now().toString(36).slice(-4), status: 'idea', search_phrase: g.query, source: 'search-console', author_name: 'Firmcop',
        brief: `Google showed firmcop.com ${gscN(g.impressions)} times in 28 days for "${g.query}", but only at position ${g.best.position.toFixed(0)} (${g.best.page}). No page answers this search well yet: write a post that does.` } });
      b.textContent = 'Added to Blog › Ideas'; toast('Blog idea added');
    } catch (ex) { b.disabled = false; toast(ex.message, true); } });
}
function seoGoogleTable(title, note, head, rows) {
  return `<div class="card" style="margin-top:14px"><h2 style="font-size:17px;margin:0 0 4px">${esc(title)} <span class="small muted">${rows.length || ''}</span></h2>${note ? `<p class="small muted" style="margin:0 0 10px">${esc(note)}</p>` : ''}
    ${rows.length ? `<div class="tablewrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '<p class="small muted" style="margin:0">Nothing here right now.</p>'}</div>`;
}
function seoGoogleSetup(show) {
  if (!show) return '<p class="muted">No data yet. Press Refresh from Google.</p>';
  return `<div class="card"><h2 style="font-size:17px;margin:0 0 8px">Connect Google Search Console (one time, about 10 minutes)</h2>
    <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:8px">
      <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud</a> with the Google account that owns Search Console and create a project, e.g. <b>Firmcop SEO</b>.</li>
      <li>In that project, turn on the <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noopener">Google Search Console API</a> (press Enable).</li>
      <li>Go to <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener">Service accounts</a> › Create service account, name it <b>firmcop-seo</b>, and finish (no roles needed). Open it › Keys › Add key › Create new key › JSON. A .json file downloads.</li>
      <li>In <a href="https://search.google.com/search-console/users" target="_blank" rel="noopener">Search Console › Settings › Users and permissions</a>, choose the firmcop.com property, press Add user, paste the service account's email (it ends in <span class="mono">.iam.gserviceaccount.com</span>) and give it <b>Restricted</b> access.</li>
      <li>In <a href="https://supabase.com/dashboard/project/llzifrmwczpejiagqltx/functions/secrets" target="_blank" rel="noopener">Supabase › Edge Functions › Secrets</a>, add a secret named <span class="mono">GSC_SERVICE_ACCOUNT_JSON</span> and paste the whole contents of the .json file as its value. Keep the file private; do not send it by email or chat.</li>
      <li>Come back here and press <b>Refresh from Google</b>.</li></ol></div>`;
}
