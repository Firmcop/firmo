// ---------- Social: draft, approve and schedule posts (added by site-sales/overlay.py) ----------
// Posts are written here (by hand or with the AI helper), approved by staff, then sent by the social-publish
// function: Facebook and Instagram straight through Meta, TikTok, LinkedIn and Pinterest through Buffer.
const SOC_CH = [['facebook', 'Facebook', 0], ['instagram', 'Instagram', 2200], ['tiktok', 'TikTok', 2200], ['linkedin', 'LinkedIn', 3000], ['pinterest', 'Pinterest', 500]];
const SOC_LIVE = ['sending', 'handed_off', 'published'];
async function socialFn(body) {
  const cfg = window.FC_SUPA, t = await FC.auth.token();
  const r = await fetch(cfg.url + '/functions/v1/social-publish', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The publisher did not answer (' + r.status + ')'); return j;
}
const socLocal = (d) => { if (!d) return ''; const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const socImg = (u) => /\/storage\/v1\/object\/public\//.test(u || '') ? u.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/') + '?width=240&quality=60' : u;
(function socCss() { if (document.getElementById('soc-css')) return; const s = document.createElement('style'); s.id = 'soc-css';
  s.textContent = '#sf div.fl textarea,#sf div.fl input:not([type=checkbox]){font:inherit;font-weight:400;font-size:15px;padding:9px 11px;border:1.5px solid #BDB29C;border-radius:4px;background:#fff;min-height:42px;width:100%;box-sizing:border-box}#sf div.fl textarea{min-height:80px;resize:vertical}#sf div.fl{display:grid;gap:4px;font-size:13px}#sf div.fl>span:first-child{font-weight:600;color:#3B3832}#sf input[type=checkbox]{width:18px;height:18px}';
  document.head.appendChild(s); })();
const socTarget = (p, ch) => (p.targets || []).find((t) => t.channel === ch);
const socLabel = { draft: 'draft', queued: 'waiting', sending: 'sending', handed_off: 'scheduled in Buffer', published: 'published', failed: 'failed', skipped: 'not used' };

VIEWS.social = async (m) => {
  const posts = await api('social_posts?select=*,targets:social_targets(*)&order=created_at.desc&limit=80');
  const open = posts.filter((p) => ['draft', 'approved'].includes(p.status)), past = posts.filter((p) => !['draft', 'approved'].includes(p.status));
  const row = (p) => `<tr data-id="${p.id}" style="cursor:pointer"><td><b>${esc(p.title)}</b><br><span class="small muted">${esc(p.source_kind || 'manual')}${p.link_path ? ' · ' + esc(p.link_path) : ''}</span></td>
    <td class="small">${p.scheduled_at ? when(p.scheduled_at) : '<span class="muted">not set</span>'}</td>
    <td>${SOC_CH.map(([k, l]) => { const t = socTarget(p, k); return t && t.status !== 'skipped' ? `<span class="pill ${t.status === 'published' ? 'done' : t.status === 'failed' ? 'rejected' : t.status === 'draft' ? 'draft' : 'pending'}" title="${esc(l + ': ' + (socLabel[t.status] || t.status) + (t.error ? ' (' + t.error + ')' : ''))}">${esc(l)}</span>` : ''; }).join(' ')}</td>
    <td>${pill(p.status)}</td></tr>`;
  const table = (list, empty) => list.length ? `<div class="tablewrap"><table><thead><tr><th>Post</th><th>Goes out</th><th>Channels</th><th>Status</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<p class="muted small">${empty}</p>`;
  m.innerHTML = `<div class="top"><div><p class="eb">Marketing</p><h1>Social</h1></div><div class="tools">${ME.role === 'admin' ? '<button class="btn line" type="button" id="sset">Set up connections</button>' : ''}<button class="btn" type="button" id="snew">New post</button></div></div>
    <p class="muted" style="margin-top:0">Write a post once, check the caption for each channel, then approve it. Nothing is posted until someone approves it. Facebook and Instagram are posted directly; TikTok, LinkedIn and Pinterest go through Buffer.</p>
    <section class="card" id="sconn"><h3 style="margin-top:0">Connected accounts</h3><p class="muted small">Checking…</p></section>
    <section class="card" style="margin-top:12px"><h3 style="margin-top:0">To approve or going out</h3>${table(open, 'Nothing waiting. Publishing a project creates a draft here automatically, or start one with New post.')}</section>
    <section class="card" style="margin-top:12px"><h3 style="margin-top:0">Sent and closed</h3>${table(past, 'Nothing sent yet.')}</section>`;
  m.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => socialEdit(posts.find((p) => p.id === tr.dataset.id), () => VIEWS.social(m)));
  $('#snew', m).onclick = () => socialEdit(null, () => VIEWS.social(m));
  if ($('#sset', m)) $('#sset', m).onclick = () => socialSetup(() => VIEWS.social(m));
  socialFn({ action: 'status' }).then((s) => {
    const line = (label, x, how) => `<tr><td>${esc(label)}</td><td>${x && x.ok ? pill('yes') + ' ' + esc(x.name || '') : x && x.error ? '<span class="pill rejected">problem</span> <span class="small">' + esc(x.error) + '</span>' : '<span class="small muted">not connected</span>'}</td><td class="small">${x && x.ok ? '' : how}</td></tr>`;
    const bch = (svc) => s.buffer && s.buffer.ok ? (s.buffer.channels.find((c) => c.service === svc) ? { ok: true, name: s.buffer.channels.find((c) => c.service === svc).name } : { ok: false }) : s.buffer;
    $('#sconn', m).innerHTML = `<h3 style="margin-top:0">Connected accounts</h3><div class="tablewrap"><table><thead><tr><th>Channel</th><th>Status</th><th>To connect</th></tr></thead><tbody>
      ${line('Facebook (direct)', s.facebook, 'Add <span class="mono">META_PAGE_ID</span> and <span class="mono">META_PAGE_TOKEN</span> in Supabase › Edge Functions › Secrets.')}
      ${line('Instagram (direct)', s.instagram, 'Add <span class="mono">META_IG_USER_ID</span> (uses the same page token).')}
      ${line('Buffer', s.buffer, 'Add <span class="mono">BUFFER_API_KEY</span> (buffer.com › Settings › API).')}
      ${line('TikTok (Buffer)', bch('tiktok'), 'Connect TikTok inside Buffer.')}${line('LinkedIn (Buffer)', bch('linkedin'), 'Connect the LinkedIn page inside Buffer.')}${line('Pinterest (Buffer)', bch('pinterest'), 'Connect Pinterest inside Buffer.')}
      </tbody></table></div><p class="small muted" style="margin:8px 0 0">Approved posts for a channel that is not connected wait in the queue and go out once it is.${s.meta_token_expires ? ' Facebook connection ' + (s.meta_token_expires === 'never' ? 'does not expire.' : 'expires ' + esc(when(s.meta_token_expires)) + ': reconnect before then.') : ''}</p>`;
  }).catch((e) => { $('#sconn', m).innerHTML = `<h3 style="margin-top:0">Connected accounts</h3><p class="small">${esc(e.message)}</p>`; });
};

async function socialEdit(p, reload) {
  let isNew = !p; p = p || { title: '', source_kind: 'manual', source_slug: null, link_path: '', media: [], status: 'draft', scheduled_at: null, notes: '', targets: [] };
  const locked = p.status === 'done' || p.status === 'rejected';
  const [works, designs] = await Promise.all([api('works?select=slug,title,images&published=eq.true&order=created_at.desc&limit=60').catch(() => []), api('catalog_products?select=slug,name,images,cover_url&published=eq.true&kind=in.(building,design)&order=name.asc&limit=300').catch(() => [])]);
  const pool = new Set((p.media || []).filter(Boolean));
  const srcImgs = () => { if (p.source_kind === 'project') { const w = works.find((x) => x.slug === p.source_slug); return w ? w.images || [] : []; } if (p.source_kind === 'design') { const d = designs.find((x) => x.slug === p.source_slug); return d ? [d.cover_url].concat(d.images || []).filter(Boolean) : []; } return []; };
  const html = `<form class="f" id="sf">
    <label class="fl">Based on<select name="source_kind" ${locked ? 'disabled' : ''}>${[['manual', 'Nothing (write freely)'], ['project', 'A project'], ['design', 'A design']].map(([v, l]) => `<option value="${v}" ${p.source_kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="fl" id="srcwrap">Which one<select name="source_slug" ${locked ? 'disabled' : ''}></select></label>
    <label class="fl wide">Name in this list<input name="title" required value="${esc(p.title)}" ${locked ? 'disabled' : ''}></label>
    <label class="fl wide">Links to (page on the site)<input name="link_path" value="${esc(p.link_path || '')}" placeholder="/projects/… or /designs/…" ${locked ? 'disabled' : ''}><span class="small muted">Each channel gets this link with its own tag, so quote requests show where they came from.</span></label>
    <div class="fl wide"><span>Photos <span class="small muted">(ticked ones are posted, in this order; Instagram needs at least one)</span></span><div id="simgs" style="display:flex;flex-wrap:wrap;gap:8px"></div>
      <div style="display:flex;gap:8px;margin-top:6px"><input id="saddurl" placeholder="Add a photo by link (https://…)" style="flex:1" ${locked ? 'disabled' : ''}><button class="btn line sm" type="button" id="sadd" ${locked ? 'disabled' : ''}>Add</button></div></div>
    <label class="fl wide">Notes for the AI writer <span class="small muted">(facts to mention; optional)</span><textarea name="notes" rows="2" ${locked ? 'disabled' : ''}>${esc(p.notes || '')}</textarea></label>
    <div class="wide tools"><button class="btn line" type="button" id="sai" ${locked ? 'disabled' : ''}>Write captions with AI</button><span class="small muted" id="saimsg">Fills the empty captions below. Clear a caption to have it rewritten.</span></div>
    ${SOC_CH.map(([k, l, max]) => { const t = socTarget(p, k) || {}, on = isNew || (t.status && t.status !== 'skipped'), sent = SOC_LIVE.includes(t.status);
      return `<div class="fl wide" style="border-top:1px solid var(--line);padding-top:10px"><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" name="on_${k}" ${on ? 'checked' : ''} ${sent || locked ? 'disabled' : ''}> ${l}
        ${t.status ? `<span class="pill ${t.status === 'published' ? 'done' : t.status === 'failed' ? 'rejected' : 'draft'}">${esc(socLabel[t.status] || t.status)}</span>` : ''}${t.external_url ? ` <a class="small" href="${esc(t.external_url)}" target="_blank" rel="noopener">View post</a>` : ''}</label>
        <textarea name="cap_${k}" rows="${k === 'pinterest' ? 2 : 4}" ${sent || locked ? 'disabled' : ''} placeholder="${k === 'instagram' || k === 'tiktok' ? 'Links do not work in these captions: say “Link in bio”.' : 'The link is added automatically.'}">${esc(t.caption || '')}</textarea>
        <span class="small muted" data-count="${k}" data-max="${max}"></span>${t.error ? `<span class="small" style="color:var(--bad)">${esc(t.error)}</span>` : ''}</div>`; }).join('')}
    <label class="fl">Post on <span class="small muted">(your local time; empty = as soon as approved)</span><input type="datetime-local" name="when" value="${socLocal(p.scheduled_at)}" ${locked ? 'disabled' : ''}></label><span></span>
    <div class="wide tools" style="flex-wrap:wrap">
      ${locked ? '' : '<button class="btn line" type="submit">Save draft</button><button class="btn" type="button" id="sappr">Approve and schedule</button>'}
      ${p.status === 'approved' ? '<button class="btn line" type="button" id="sback">Take back approval</button>' : ''}
      ${!isNew && p.status === 'draft' ? '<button class="btn line" type="button" id="srej">Reject</button><button class="btn line" type="button" id="sdel">Delete</button>' : ''}
      ${(p.targets || []).some((t) => t.status === 'failed') ? '<button class="btn line" type="button" id="sretry">Retry failed channels</button>' : ''}
    </div></form>`;
  drawer(isNew ? 'New social post' : p.title, 'Social', html, (d) => {
    const f = $('#sf', d.el);
    const fillSrc = () => {
      const k = f.source_kind.value, list = k === 'project' ? works.map((w) => [w.slug, w.title]) : k === 'design' ? designs.map((x) => [x.slug, x.name]) : [];
      $('#srcwrap', d.el).hidden = !list.length;
      f.source_slug.innerHTML = '<option value="">Choose…</option>' + list.map(([v, l]) => `<option value="${esc(v)}" ${p.source_slug === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
    };
    const drawImgs = () => {
      const all = Array.from(new Set([...pool, ...srcImgs()])).slice(0, 24);
      $('#simgs', d.el).innerHTML = all.length ? all.map((u) => `<label style="position:relative;display:block;width:96px;cursor:pointer"><img src="${esc(socImg(u))}" alt="" style="width:96px;height:72px;object-fit:cover;border-radius:4px;border:2px solid ${pool.has(u) ? 'var(--ink, #1C1C1C)' : 'transparent'}"><input type="checkbox" data-u="${esc(u)}" ${pool.has(u) ? 'checked' : ''} ${locked ? 'disabled' : ''} style="position:absolute;top:4px;left:4px" aria-label="Use this photo"></label>`).join('') : '<span class="small muted">No photos yet. Choose a project or design, or add one by link.</span>';
      $('#simgs', d.el).querySelectorAll('input[data-u]').forEach((c) => c.onchange = () => { if (c.checked) pool.add(c.dataset.u); else pool.delete(c.dataset.u); drawImgs(); });
    };
    const count = () => d.el.querySelectorAll('[data-count]').forEach((s) => { const k = s.dataset.count, n = f['cap_' + k].value.length, max = +s.dataset.max; s.textContent = n ? n + (max ? ' / ' + max : '') + ' characters' : ''; s.style.color = max && n > max ? 'var(--bad)' : ''; });
    fillSrc(); drawImgs(); count();
    d.el.querySelectorAll('textarea[name^="cap_"]').forEach((t) => t.oninput = count);
    f.source_kind.onchange = () => { p.source_kind = f.source_kind.value; p.source_slug = null; fillSrc(); drawImgs(); };
    f.source_slug.onchange = () => {
      p.source_slug = f.source_slug.value || null; const k = p.source_kind;
      const w = k === 'project' ? works.find((x) => x.slug === p.source_slug) : null, g = k === 'design' ? designs.find((x) => x.slug === p.source_slug) : null;
      if (w) { if (!f.title.value) f.title.value = 'Project: ' + w.title; f.link_path.value = '/projects/' + w.slug; }
      if (g) { if (!f.title.value) f.title.value = 'Design: ' + g.name; f.link_path.value = '/designs/' + g.slug; }
      if (!pool.size) srcImgs().slice(0, 4).forEach((u) => pool.add(u));
      drawImgs();
    };
    $('#sadd', d.el).onclick = () => { const u = $('#saddurl', d.el).value.trim(); if (!/^https:\/\/\S+$/.test(u)) return toast('Paste a full https:// link to a photo', true); pool.add(u); $('#saddurl', d.el).value = ''; drawImgs(); };

    const save = async () => {
      if (!f.title.value.trim()) { f.title.focus(); throw new Error('Give the post a name'); }
      for (const [k, l, max] of SOC_CH) if (max && f['on_' + k].checked && f['cap_' + k].value.length > max) throw new Error(l + ' caption is too long');
      const body = { title: f.title.value.trim(), source_kind: f.source_kind.value, source_slug: p.source_slug || null, link_path: f.link_path.value.trim() || null, media: Array.from(pool), notes: f.notes.value.trim() || null,
        scheduled_at: f.when.value ? new Date(f.when.value).toISOString() : null };
      if (isNew && !p.id) p = Object.assign(p, (await api('social_posts', { method: 'POST', body, headers: { Prefer: 'return=representation' } }))[0]);
      else Object.assign(p, (await api('social_posts?id=eq.' + p.id, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }))[0]);
      const rows = SOC_CH.filter(([k]) => { const t = socTarget(p, k); return !(t && SOC_LIVE.includes(t.status)); })
        .map(([k]) => { const t = socTarget(p, k), on = f['on_' + k].checked; return { post_id: p.id, channel: k, caption: f['cap_' + k].value.trim(), status: on ? (t && t.status === 'queued' ? 'queued' : t && t.status === 'failed' ? 'failed' : 'draft') : 'skipped' }; });
      if (rows.length) p.targets = (await api('social_targets?on_conflict=post_id,channel', { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } })).concat((p.targets || []).filter((t) => SOC_LIVE.includes(t.status)));
      isNew = false;
    };
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, true); } btn.disabled = false; };
    f.onsubmit = (e) => { e.preventDefault(); busy(e.submitter || f.querySelector('[type=submit]'), async () => { await save(); toast('Saved'); d.close(); reload(); }); };
    if ($('#sai', d.el)) $('#sai', d.el).onclick = (e) => busy(e.target, async () => {
      const want = SOC_CH.map(([k]) => k).filter((k) => f['on_' + k].checked && !f['cap_' + k].disabled && !f['cap_' + k].value.trim());
      if (!want.length) return toast('Every ticked channel already has a caption. Clear one to rewrite it.');
      $('#saimsg', d.el).textContent = 'Writing…'; await save();
      const r = await aiCall({ task: 'social_caption', post_id: p.id, channels: want });
      want.forEach((k) => { if (r[k]) f['cap_' + k].value = r[k]; }); count();
      $('#saimsg', d.el).textContent = 'Done. Read each caption and correct anything that is not right before approving.';
    });
    if ($('#sappr', d.el)) $('#sappr', d.el).onclick = (e) => busy(e.target, async () => {
      if (!SOC_CH.some(([k]) => f['on_' + k].checked && f['cap_' + k].value.trim())) throw new Error('Write a caption for at least one channel');
      if (f.on_instagram.checked && f.cap_instagram.value.trim() && !pool.size) throw new Error('Instagram needs at least one photo: tick a photo or untick Instagram');
      await save();
      const r = await rpc('social_approve', { _post: p.id, _at: f.when.value ? new Date(f.when.value).toISOString() : null });
      toast(`Approved: ${r.queued} channel${r.queued === 1 ? '' : 's'} queued`); d.close(); reload();
    });
    if ($('#sback', d.el)) $('#sback', d.el).onclick = (e) => busy(e.target, async () => { await rpc('social_unapprove', { _post: p.id }); toast('Back to draft'); d.close(); reload(); });
    if ($('#srej', d.el)) $('#srej', d.el).onclick = (e) => busy(e.target, async () => { await api('social_posts?id=eq.' + p.id, { method: 'PATCH', body: { status: 'rejected' } }); toast('Rejected'); d.close(); reload(); });
    if ($('#sdel', d.el)) $('#sdel', d.el).onclick = (e) => { if (!confirmInline(e.target, 'Delete for good?')) return; busy(e.target, async () => { await api('social_posts?id=eq.' + p.id, { method: 'DELETE' }); toast('Deleted'); d.close(); reload(); }); };
    if ($('#sretry', d.el)) $('#sretry', d.el).onclick = (e) => busy(e.target, async () => { await rpc('social_approve', { _post: p.id, _at: null }); toast('Failed channels queued again'); d.close(); reload(); });
  });
}

// ---------- Set up connections (admins): keys go to Supabase Vault and are never shown again ----------
const SOC_KEYS = [
  ['META_APP_ID', 'Meta app ID', 'developers.facebook.com › your app › App settings › Basic › App ID'],
  ['META_APP_SECRET', 'Meta app secret', 'Same page › App secret (Show). Lets the connection last instead of expiring within hours.'],
  ['BUFFER_API_KEY', 'Buffer API key', 'buffer.com › Settings › API › create a key'],
  ['META_PAGE_ID', 'Facebook page ID', 'Filled in by "Connect Facebook and Instagram" below'],
  ['META_PAGE_TOKEN', 'Facebook page token', 'Filled in by "Connect Facebook and Instagram" below'],
  ['META_IG_USER_ID', 'Instagram account ID', 'Filled in by "Connect Facebook and Instagram" below']];
async function socialSetup(reload) {
  const [st, board] = await Promise.all([rpc('social_secret_status', {}).catch(() => ({})), api('site_settings?select=value&key=eq.social_pinterest_board').then((r) => (r[0] || {}).value || '').catch(() => '')]);
  const row = ([k, l, hint]) => { const s = st[k]; return `<div class="fl wide" data-key="${k}"><span>${esc(l)} ${s ? '<span class="pill yes">set</span> <span class="small mono">' + esc(s.shown) + '</span>' : '<span class="small muted">not set</span>'}</span>
    <div style="display:flex;gap:8px"><input type="${/SECRET|TOKEN|KEY/.test(k) ? 'password' : 'text'}" autocomplete="off" placeholder="${s ? 'Paste a new value to replace it' : 'Paste here'}" style="flex:1"><button class="btn line sm" type="button" data-save="${k}">Save</button>${s ? `<button class="btn line sm" type="button" data-clear="${k}">Remove</button>` : ''}</div><span class="small muted">${esc(hint)}</span></div>`; };
  drawer('Set up connections', 'Social', `<form class="f" id="sf" onsubmit="return false">
    <section class="card wide" style="background:#F3F6FB"><h3 style="margin-top:0">Connect Facebook and Instagram</h3>
      <ol class="small" style="margin:0 0 10px;padding-left:18px;display:grid;gap:4px"><li>Save the Meta app ID and app secret below first.</li><li>In Meta's <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener">Graph API Explorer</a>, choose your app. Under <b>Permissions</b> add <b>pages_show_list, pages_read_engagement, pages_manage_posts</b>, and for Instagram <b>instagram_basic, instagram_content_publish, business_management</b>.</li><li>Click <b>Generate Access Token</b> and allow the FClConcepts page and the Instagram account.</li><li>Paste that token here and choose the page. The page token and Instagram ID are found and saved for you.</li></ol>
      <div class="fl"><span>Access token from the Explorer</span><div style="display:flex;gap:8px"><input id="utok" type="password" autocomplete="off" placeholder="Paste the token" style="flex:1"><button class="btn sm" type="button" id="mfind">Find my pages</button></div></div>
      <div id="mpages" style="margin-top:10px"></div></section>
    ${SOC_KEYS.slice(0, 3).map(row).join('')}
    <div class="fl wide"><span>Pinterest board ID <span class="small muted">(optional)</span></span><div style="display:flex;gap:8px"><input id="pboard" value="${esc(board)}" placeholder="Leave empty to use Buffer's default board" style="flex:1"><button class="btn line sm" type="button" id="pbsave">Save</button></div></div>
    <details class="wide"><summary class="small">Enter the Facebook and Instagram details by hand instead</summary><div style="display:grid;gap:12px;margin-top:10px">${SOC_KEYS.slice(3).map(row).join('')}</div></details>
    <div class="wide tools"><button class="btn" type="button" id="sdone">Done, check connections</button></div></form>`, (d) => {
    const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, true); } btn.disabled = false; };
    const again = () => { d.close(); socialSetup(reload); };
    d.el.querySelectorAll('[data-save]').forEach((b) => b.onclick = () => busy(b, async () => { const k = b.dataset.save, v = b.parentNode.querySelector('input').value.trim(); if (!v) throw new Error('Paste a value first'); await rpc('social_set_secret', { _name: k, _value: v }); toast('Saved'); again(); }));
    d.el.querySelectorAll('[data-clear]').forEach((b) => b.onclick = () => { if (!confirmInline(b, 'Remove?')) return; busy(b, async () => { await rpc('social_set_secret', { _name: b.dataset.clear, _value: '' }); toast('Removed'); again(); }); });
    $('#pbsave', d.el).onclick = (e) => busy(e.target, async () => { await api('site_settings?on_conflict=key', { method: 'POST', body: [{ key: 'social_pinterest_board', label: 'Pinterest board ID', value: $('#pboard', d.el).value.trim() }], headers: { Prefer: 'resolution=merge-duplicates' } }); toast('Saved'); });
    $('#mfind', d.el).onclick = (e) => busy(e.target, async () => {
      const tok = $('#utok', d.el).value.trim(); if (!tok) throw new Error('Paste the access token from the Graph API Explorer');
      const r = await socialFn({ action: 'meta_pages', user_token: tok });
      $('#mpages', d.el).innerHTML = (r.long ? '' : '<p class="small" style="color:var(--warn)">The Meta app ID and secret are not saved, so this connection would stop working within hours. Save them first, then find your pages again.</p>')
        + (r.pages.length ? r.pages.map((p) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:8px 0"><span><b>${esc(p.name)}</b><br><span class="small muted">${p.instagram ? 'Instagram: @' + esc(p.instagram.username || p.instagram.id) : 'No Instagram business account linked to this page'}</span></span><button class="btn sm" type="button" data-page="${esc(p.id)}">Use this page</button></div>`).join('')
          : '<p class="small">No pages came back. In the Explorer, make sure you allowed the page when generating the token.</p>');
      $('#mpages', d.el).querySelectorAll('[data-page]').forEach((b) => b.onclick = () => busy(b, async () => {
        const s = await socialFn({ action: 'meta_save', user_token: tok, page_id: b.dataset.page });
        toast(`Connected ${s.page}${s.instagram ? ' and Instagram @' + s.instagram : ''}${s.expires === 'never' ? ' (does not expire)' : ''}`); $('#utok', d.el).value = ''; again();
      }));
    });
    $('#sdone', d.el).onclick = () => { d.close(); reload(); };
  });
}
