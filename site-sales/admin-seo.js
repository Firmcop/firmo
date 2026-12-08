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
