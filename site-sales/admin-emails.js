// ---------- Emails: what the site has emailed to customers, and email setup (added by site-sales/overlay.py) ----------
// Invoices, confirmations and newsletters go through email_outbox and the email-send function (Resend).
async function emailFn(body) {
  const cfg = window.FC_SUPA, t = await FC.auth.token();
  const r = await fetch(cfg.url + '/functions/v1/email-send', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The email service did not answer (' + r.status + ')'); return j;
}
const EM_NAME = { proforma: 'Proforma invoice', deposit_received: 'Deposit received', payment_received: 'Payment received', request_received: 'Request received', newsletter_welcome: 'Newsletter welcome',
  newsletter: 'Newsletter', test: 'Test', career_received: 'Application received', career_status: 'Application update', career_interview: 'Interview invite', career_alert: 'New application (staff)',
  lease_received: 'Leasing enquiry received', lease_invoice: 'Lease invoice', brochure: 'Brochure link' };
const EM_ST = { queued: ['Waiting', '#FFF1D6', '#6B4A00'], sending: ['Sending', '#FFF1D6', '#6B4A00'], sent: ['Sent', '#E4F2E8', '#1E5B33'], failed: ['Failed', '#FBE4E4', '#8A1C1C'], skipped: ['Not sent', '#EEEFF0', '#55585E'] };
VIEWS.emails = async (m) => {
  const [rows, st, sets] = await Promise.all([
    api('email_outbox?select=id,template,to_email,status,error,ref,created_at,sent_at,attempts&order=created_at.desc&limit=150'),
    emailFn({ action: 'status' }).catch((e) => ({ error: e.message })),
    api("site_settings?select=key,value&key=like.email_*").then((r) => Object.fromEntries(r.map((x) => [x.key, x.value]))).catch(() => ({}))]);
  const badge = (s) => { const b = EM_ST[s] || [s, '#EEE', '#333']; return `<span class="small" style="background:${b[1]};color:${b[2]};padding:3px 8px;border-radius:3px;font-weight:600;white-space:nowrap">${esc(b[0])}</span>`; };
  const skipped = rows.filter((r) => r.status === 'skipped' && /RESEND_API_KEY/.test(r.error || '')).length;
  m.innerHTML = `<div class="top"><div><p class="eb">Website · Customer emails</p><h1>Emails</h1></div><div class="tools"><button class="btn" id="etest">Send a test</button><button class="btn line" id="eprev">Preview emails</button><button class="btn line" id="eset">Email settings</button></div></div>
    ${st.error ? `<p class="muted">${esc(st.error)}</p>` : st.key ? `<p style="margin:0 0 14px;padding:12px 14px;background:#E4F2E8;border-radius:4px;max-width:860px"><b>Email is on.</b> Sending as ${esc(st.from || '')}. Customers get their proforma invoices, deposit and payment confirmations, and a reply to every request that has an email address.</p>`
      : `<div style="margin:0 0 16px;padding:14px 16px;background:#FFF1D6;border-radius:4px;max-width:860px"><b>Email is not switched on yet.</b> ${skipped ? skipped + ' email' + (skipped === 1 ? '' : 's') + ' could not be sent. ' : ''}To switch it on:
        <ol style="margin:8px 0 0 18px;padding:0;line-height:1.7"><li>Create a free account at <a href="https://resend.com" target="_blank" rel="noopener">resend.com</a> and add the domain <b>firmcop.com</b> (Resend shows the DNS records to add).</li>
        <li>In Resend, create an API key.</li><li>In Supabase, open Edge Functions › Secrets and add <b>RESEND_API_KEY</b> with that key.</li><li>Come back here and press <b>Send a test</b>.</li></ol></div>`}
    <div class="tablewrap"><table><thead><tr><th>When</th><th>Email</th><th>To</th><th>About</th><th>Status</th><th></th></tr></thead><tbody id="etb">
    ${rows.map((r) => `<tr data-e="${esc(r.id)}"><td class="small">${when(r.created_at)}</td><td>${esc(EM_NAME[r.template] || r.template)}</td><td class="small">${esc(r.to_email)}</td><td class="small">${esc(r.ref || '')}</td>
      <td>${badge(r.status)}${r.error && r.status !== 'sent' ? `<br><span class="small muted">${esc(r.error)}</span>` : ''}</td>
      <td>${['failed', 'skipped', 'sent'].includes(r.status) ? `<button class="btn line sm" data-a="retry">${r.status === 'sent' ? 'Send again' : 'Try again'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing emailed yet.</td></tr>'}</tbody></table></div>`;
  $('#etb', m).onclick = async (e) => { const b = e.target.closest('[data-a="retry"]'); if (!b) return; if (!confirmInline(b, 'Send it now?')) return;
    try { await rpc('email_retry', { _id: b.closest('tr').dataset.e }); toast('Sending'); setTimeout(() => VIEWS.emails(m), 2500); } catch (ex) { toast(ex.message, true); } };
  $('#etest', m).onclick = () => {
    const d = drawer('Send a test email', 'Emails', `<form class="f" id="etf"><label class="fl wide">Send to<input name="to" type="email" required placeholder="you@firmcop.com"></label><div class="wide tools"><button class="btn" type="submit">Send the test</button></div><p class="small muted wide" id="etr"></p></form>`);
    $('#etf', d.el).onsubmit = async (ev) => { ev.preventDefault(); const out = $('#etr', d.el); out.textContent = 'Sending…';
      try { await emailFn({ action: 'test', to: ev.target.to.value });
        const last = (await api('email_outbox?select=status,error&template=eq.test&order=created_at.desc&limit=1'))[0] || {};
        out.textContent = last.status === 'sent' ? 'Sent. Check the inbox (and the spam folder the first time).' : 'Not sent: ' + (last.error || last.status); VIEWS.emails(m); }
      catch (ex) { out.textContent = ex.message; } };
  };
  $('#eprev', m).onclick = async () => {
    const names = (st.templates || Object.keys(EM_NAME)).filter((t) => t !== 'test');
    const d = drawer('Preview emails', 'Emails', `<div class="f"><label class="fl wide">Email<select id="ept">${names.map((t) => `<option value="${esc(t)}">${esc(EM_NAME[t] || t)}</option>`).join('')}</select></label>
      <p class="wide small" id="eps" style="margin:0"></p><iframe id="epf" title="Email preview" style="grid-column:1/-1;width:100%;height:70vh;border:1px solid #ddd;border-radius:4px;background:#F1F2F3"></iframe></div>`);
    const show = async () => { try { const r = await emailFn({ action: 'preview', template: $('#ept', d.el).value }); $('#eps', d.el).innerHTML = '<b>Subject:</b> ' + esc(r.subject); $('#epf', d.el).srcdoc = r.html; } catch (ex) { $('#eps', d.el).textContent = ex.message; } };
    $('#ept', d.el).onchange = show; show();
  };
  $('#eset', m).onclick = () => {
    const F = [['email_from', 'Sender, e.g. Firmcop <hello@firmcop.com> (the domain must be verified in Resend)'], ['email_reply_to', 'Replies go to'], ['email_site_url', 'Website address used in email links']];
    const d = drawer('Email settings', 'Emails', `<form class="f" id="esf">${F.map(([k, l]) => `<label class="fl wide">${esc(l)}<input name="${k}" value="${esc(sets[k] || '')}"></label>`).join('')}<div class="wide tools"><button class="btn" type="submit">Save</button></div></form>`);
    $('#esf', d.el).onsubmit = async (ev) => { ev.preventDefault(); const fm = ev.target;
      try { await api('site_settings?on_conflict=key', { method: 'POST', body: F.map(([k, l]) => ({ key: k, label: 'Emails: ' + l, value: String(fm[k].value).trim() })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        toast('Saved'); d.close(); VIEWS.emails(m); } catch (ex) { toast(ex.message, true); } };
  };
};
