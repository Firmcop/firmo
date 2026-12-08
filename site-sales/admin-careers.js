// ---------- Careers: roles on /careers, applications with CVs, AI first read, status emails and interviews (added by site-sales/overlay.py) ----------
const JOB_TYPE = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', casual: 'Casual', internship: 'Internship' };
const APP_ST = { new: 'New', reviewing: 'Reviewing', shortlisted: 'Shortlisted', interview: 'Interview', offer: 'Offer', hired: 'Hired', rejected: 'Not taken forward', withdrawn: 'Withdrawn' };
const lines = (t) => String(t || '').split('\n').map((x) => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
VIEWS.careers = async (m) => {
  const tab = location.hash.split('/')[1] || 'applications';
  const [roles, apps] = await Promise.all([api('job_postings?select=*&order=created_at.desc'), api('job_applications?select=id,code,posting_id,name,email,phone,status,ai_score,created_at&order=created_at.desc&limit=300')]);
  const roleOf = (id) => roles.find((r) => r.id === id) || {};
  const newApps = apps.filter((a) => a.status === 'new').length;
  m.innerHTML = `<div class="top"><div><p class="eb">Website · Careers</p><h1>Careers</h1></div><div class="tools"><button class="btn" id="cnew">New role</button><a class="btn line" href="/careers" target="_blank" rel="noopener">Open the Careers page</a></div></div>
    <div class="tabs" role="tablist" style="margin-bottom:14px"><button type="button" role="tab" data-ct="applications" aria-selected="${tab === 'applications'}">Applications${newApps ? ' · ' + newApps + ' new' : ''}</button><button type="button" role="tab" data-ct="roles" aria-selected="${tab === 'roles'}">Roles · ${roles.filter((r) => r.status === 'open').length} open</button></div><div id="cbox"></div>`;
  m.querySelectorAll('[data-ct]').forEach((b) => b.onclick = () => { history.replaceState(null, '', '#careers/' + b.dataset.ct); VIEWS.careers(m); });
  $('#cnew', m).onclick = () => editRole(null);
  const box = $('#cbox', m);
  if (tab === 'roles') {
    box.innerHTML = roles.length ? `<div class="tablewrap"><table><thead><tr><th>Role</th><th>Status</th><th class="n">Applications</th><th>Closes</th></tr></thead><tbody id="rtb">
      ${roles.map((r) => `<tr data-r="${esc(r.id)}" style="cursor:pointer"><td><b>${esc(r.title)}</b><br><span class="small muted">${esc([JOB_TYPE[r.employment_type], r.location].filter(Boolean).join(' · '))}</span></td>
        <td>${pill(r.status)}</td><td class="n">${apps.filter((a) => a.posting_id === r.id).length}</td><td class="small">${esc(r.closes_on || '')}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">No roles yet. Press New role; you can write a few notes and let the AI helper draft the advert.</p>';
    if ($('#rtb', box)) $('#rtb', box).onclick = (e) => { const tr = e.target.closest('tr[data-r]'); if (tr) editRole(roles.find((r) => r.id === tr.dataset.r)); };
  } else {
    box.innerHTML = apps.length ? `<div class="tablewrap"><table><thead><tr><th>Candidate</th><th>Role</th><th>Applied</th><th>Status</th><th class="n">AI read</th></tr></thead><tbody id="atb">
      ${apps.map((a) => `<tr data-a="${esc(a.id)}" style="cursor:pointer"><td><b>${esc(a.name)}</b><br><span class="small muted">${esc(a.code)}</span></td><td>${esc(roleOf(a.posting_id).title || '')}</td>
        <td class="small">${when(a.created_at)}</td><td>${pill(APP_ST[a.status] || a.status)}</td><td class="n">${a.ai_score == null ? '<span class="small muted">–</span>' : a.ai_score + '/100'}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">No applications yet.${roles.some((r) => r.status === 'open') ? '' : ' Open a role first: it then shows on the Careers page.'}</p>`;
    if ($('#atb', box)) $('#atb', box).onclick = (e) => { const tr = e.target.closest('tr[data-a]'); if (tr) openApp(tr.dataset.a); };
  }

  function editRole(r) {
    r = r || { title: '', department: '', employment_type: 'full_time', location: 'Utawala, Nairobi', summary: '', description: '', responsibilities: [], requirements: [], benefits: [], salary_visible: false, status: 'draft' };
    const d = drawer(r.id ? r.title : 'New role', 'Careers', `<form class="f" id="jf">
      <label class="fl wide">Job title<input name="title" value="${esc(r.title)}" required maxlength="120" placeholder="e.g. Welder and fabricator"></label>
      <label class="fl">Department<input name="department" value="${esc(r.department || '')}" placeholder="e.g. Yard, Sales"></label>
      <label class="fl">Type<select name="employment_type">${Object.entries(JOB_TYPE).map(([k, l]) => `<option value="${k}"${r.employment_type === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fl">Location<input name="location" value="${esc(r.location || '')}"></label>
      <label class="fl">Applications close<input name="closes_on" type="date" value="${esc(r.closes_on || '')}"></label>
      <div class="wide" style="background:#F1F2F3;border-radius:4px;padding:12px"><label class="fl" style="margin:0">Notes for the AI helper <span class="small muted">what the job involves, must-haves, pay or benefits you want shown</span><textarea name="notes" rows="3" placeholder="e.g. MIG and arc welding, reading drawings, 3 years in fabrication; site travel; overtime paid"></textarea></label>
        <button class="btn line sm" type="button" id="jai" style="margin-top:8px">Draft the advert with AI</button> <span class="small muted" id="jais"></span></div>
      <label class="fl wide">Summary <span class="small muted">one or two sentences for the list</span><input name="summary" value="${esc(r.summary || '')}" maxlength="300"></label>
      <label class="fl wide">About the role<textarea name="description" rows="5">${esc(r.description || '')}</textarea></label>
      <label class="fl wide">What you will do <span class="small muted">one per line</span><textarea name="responsibilities" rows="5">${esc((r.responsibilities || []).join('\n'))}</textarea></label>
      <label class="fl wide">What we are looking for <span class="small muted">one per line</span><textarea name="requirements" rows="5">${esc((r.requirements || []).join('\n'))}</textarea></label>
      <label class="fl wide">What we offer <span class="small muted">one per line, optional</span><textarea name="benefits" rows="3">${esc((r.benefits || []).join('\n'))}</textarea></label>
      <label class="fl">Pay from (KES a month)<input name="salary_min" inputmode="numeric" value="${r.salary_min || ''}"></label><label class="fl">Pay to<input name="salary_max" inputmode="numeric" value="${r.salary_max || ''}"></label>
      <label class="fl wide"><span><input type="checkbox" name="salary_visible" ${r.salary_visible ? 'checked' : ''}> Show the pay on the website</span></label>
      <label class="fl">Status<select name="status"><option value="draft"${r.status === 'draft' ? ' selected' : ''}>Draft (not on the website)</option><option value="open"${r.status === 'open' ? ' selected' : ''}>Open (on the Careers page)</option><option value="closed"${r.status === 'closed' ? ' selected' : ''}>Closed</option></select></label>
      <div class="wide tools"><button class="btn" type="submit">Save</button>${r.id ? `<a class="btn line" href="/careers/${esc(r.slug)}" target="_blank" rel="noopener">View</a><button class="btn line" type="button" id="jdel">Delete</button>` : ''}</div></form>`);
    const f = $('#jf', d.el);
    $('#jai', d.el).onclick = async () => { const s = $('#jais', d.el); if (!f.title.value.trim()) { f.title.focus(); s.textContent = 'Give the job title first.'; return; }
      s.textContent = 'Writing…';
      try { const o = await aiCall({ task: 'job_posting', title: f.title.value, department: f.department.value, employment_type: f.employment_type.value, location: f.location.value, notes: f.notes.value });
        f.summary.value = o.summary || f.summary.value; f.description.value = o.description || f.description.value;
        ['responsibilities', 'requirements', 'benefits'].forEach((k) => { if ((o[k] || []).length) f[k].value = o[k].join('\n'); });
        s.textContent = 'Drafted. Read it through and correct anything before opening the role.'; } catch (ex) { s.textContent = ex.message; } };
    f.onsubmit = async (e) => { e.preventDefault();
      const num = (v) => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return n > 0 ? n : null; };
      const row = { title: f.title.value.trim(), department: f.department.value.trim() || null, employment_type: f.employment_type.value, location: f.location.value.trim() || null, closes_on: f.closes_on.value || null,
        summary: f.summary.value.trim() || null, description: f.description.value.trim() || null, responsibilities: lines(f.responsibilities.value), requirements: lines(f.requirements.value), benefits: lines(f.benefits.value),
        salary_min: num(f.salary_min.value), salary_max: num(f.salary_max.value), salary_visible: f.salary_visible.checked, status: f.status.value, updated_at: new Date().toISOString() };
      if (!row.title) return toast('Give the job title', true);
      if (row.status === 'open' && !r.published_at) row.published_at = new Date().toISOString();
      try { if (r.id) await api('job_postings?id=eq.' + r.id, { method: 'PATCH', body: row });
        else { const base = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'role'; row.slug = roles.some((x) => x.slug === base) ? base + '-' + Date.now().toString(36).slice(-4) : base; await api('job_postings', { method: 'POST', body: row }); }
        toast(row.status === 'open' ? 'Saved: the role is on the Careers page' : 'Saved'); d.close(); history.replaceState(null, '', '#careers/roles'); VIEWS.careers(m); } catch (ex) { toast(ex.message, true); } };
    if ($('#jdel', d.el)) $('#jdel', d.el).onclick = async (e) => { if (!confirmInline(e.target, 'Delete the role and its applications?')) return;
      try { await api('job_postings?id=eq.' + r.id, { method: 'DELETE' }); toast('Deleted'); d.close(); VIEWS.careers(m); } catch (ex) { toast(ex.message, true); } };
  }

  async function openApp(id) {
    const [a] = await api('job_applications?select=*&id=eq.' + id), ivs = await api('job_interviews?select=*&application_id=eq.' + id + '&order=starts_at.desc').catch(() => []);
    if (!a) return toast('That application is gone', true);
    const role = roleOf(a.posting_id), up = ivs.find((i) => i.status === 'scheduled');
    const d = drawer(a.name, role.title || 'Application', `<div class="f">
      <div class="wide small">${esc(a.code)} · applied ${when(a.created_at)} · ${pill(APP_ST[a.status] || a.status)}</div>
      <div class="wide"><p style="margin:0"><a href="mailto:${esc(a.email)}">${esc(a.email)}</a>${a.phone ? ' · <a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + '</a>' : ''}${a.location ? ' · ' + esc(a.location) : ''}</p>
        ${a.links ? `<p class="small" style="margin:6px 0 0">Links: ${esc(a.links)}</p>` : ''}</div>
      <div class="wide">${a.cv_path ? '<button class="btn line" type="button" id="acv">Open the CV</button>' : '<span class="small muted">No CV uploaded.</span>'}</div>
      ${a.cover_note ? `<div class="wide"><p class="small" style="margin:0 0 4px"><b>About them</b></p><p style="margin:0;white-space:pre-wrap;line-height:1.6">${esc(a.cover_note)}</p></div>` : ''}
      <div class="wide" style="background:#F1F2F3;border-radius:4px;padding:12px"><p class="small" style="margin:0 0 6px"><b>AI first read</b> <span class="muted">· judges only the written note against the role; it cannot see the CV. You decide.</span></p>
        <div id="aai">${a.ai_summary ? `<p style="margin:0"><b>${a.ai_score}/100</b> · ${esc(a.ai_summary)}</p>` : '<p class="small muted" style="margin:0">Not read yet.</p>'}</div>
        <button class="btn line sm" type="button" id="aaib" style="margin-top:8px">${a.ai_summary ? 'Read again' : 'Get an AI first read'}</button></div>
      <form class="wide" id="asf" style="border-top:1px solid var(--line);padding-top:12px"><p class="small" style="margin:0 0 8px"><b>Move it on</b></p>
        <label class="fl">Status<select name="status">${Object.entries(APP_ST).map(([k, l]) => `<option value="${k}"${a.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="fl wide">Message to the candidate <span class="small muted">optional, added to the email</span><textarea name="message" rows="2"></textarea></label>
        <label class="fl wide"><span><input type="checkbox" name="notify" checked> Email the candidate about this change</span></label>
        <button class="btn" type="submit">Save status</button></form>
      <form class="wide" id="aif" style="border-top:1px solid var(--line);padding-top:12px"><p class="small" style="margin:0 0 8px"><b>Interview</b>${up ? ` · booked for ${when(up.starts_at)}` : ''}</p>
        <label class="fl">Date and time<input name="starts" type="datetime-local" required></label><label class="fl">Minutes<input name="minutes" type="number" min="10" max="480" value="45"></label>
        <label class="fl">How<select name="mode"><option value="in_person">In person</option><option value="phone">Phone call</option><option value="video">Video call</option></select></label>
        <label class="fl">Where, number or link<input name="place" placeholder="Firmcop yard, Utawala"></label><label class="fl">With<input name="interviewer" placeholder="e.g. Yard manager"></label>
        <label class="fl wide">What to bring or expect <span class="small muted">optional</span><textarea name="agenda" rows="2"></textarea></label>
        <button class="btn" type="submit">${up ? 'Move the interview' : 'Book and email the invitation'}</button><p class="small muted" style="margin:6px 0 0">They also get a reminder the day before.</p></form>
      <form class="wide" id="anf" style="border-top:1px solid var(--line);padding-top:12px"><label class="fl wide">Private notes<textarea name="notes" rows="3">${esc(a.notes || '')}</textarea></label><button class="btn line" type="submit">Save notes</button></form></div>`);
    if ($('#acv', d.el)) $('#acv', d.el).onclick = async () => { try { const cfg = window.FC_SUPA, t = await FC.auth.token();
        const r = await fetch(cfg.url + '/storage/v1/object/sign/careers/' + a.cv_path, { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });
        const j = await r.json(); if (!r.ok || !j.signedURL) throw new Error(j.message || 'The CV could not be opened'); window.open(cfg.url + '/storage/v1' + j.signedURL, '_blank', 'noopener'); } catch (ex) { toast(ex.message, true); } };
    $('#aaib', d.el).onclick = async (e) => { e.target.disabled = true; $('#aai', d.el).innerHTML = '<p class="small muted" style="margin:0">Reading…</p>';
      try { const o = await aiCall({ task: 'job_grade', application_id: a.id }); $('#aai', d.el).innerHTML = `<p style="margin:0"><b>${o.score}/100</b> · ${esc(o.summary)}</p>`; } catch (ex) { $('#aai', d.el).innerHTML = `<p class="small" style="margin:0">${esc(ex.message)}</p>`; } e.target.disabled = false; };
    $('#asf', d.el).onsubmit = async (e) => { e.preventDefault(); const f = e.target;
      try { await rpc('career_set_status', { _id: a.id, _status: f.status.value, _message: f.message.value || null, _notify: f.notify.checked }); toast(f.notify.checked && ['reviewing', 'shortlisted', 'offer', 'hired', 'rejected'].includes(f.status.value) ? 'Saved and emailed' : 'Saved'); d.close(); VIEWS.careers(m); } catch (ex) { toast(ex.message, true); } };
    $('#aif', d.el).onsubmit = async (e) => { e.preventDefault(); const f = e.target; if (!f.starts.value) return toast('Choose the date and time', true);
      try { await rpc('career_interview', { _app: a.id, _starts: new Date(f.starts.value).toISOString(), _minutes: Number(f.minutes.value) || 45, _mode: f.mode.value, _place: f.place.value || null, _interviewer: f.interviewer.value || null, _agenda: f.agenda.value || null });
        toast('Interview booked; invitation emailed'); d.close(); VIEWS.careers(m); } catch (ex) { toast(ex.message, true); } };
    $('#anf', d.el).onsubmit = async (e) => { e.preventDefault(); try { await api('job_applications?id=eq.' + a.id, { method: 'PATCH', body: { notes: e.target.notes.value || null, updated_at: new Date().toISOString() } }); toast('Notes saved'); } catch (ex) { toast(ex.message, true); } };
  }
};
