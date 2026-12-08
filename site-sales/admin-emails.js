// ---------- Emails: what the site has emailed to customers, and email setup (added by site-sales/overlay.py) ----------
// Invoices, confirmations and newsletters go through email_outbox and the email-send function (your web host's mailbox over SMTP, or Resend).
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
  const skipped = rows.filter((r) => r.status === 'skipped' && /not set up|RESEND_API_KEY/.test(r.error || '')).length;
  m.innerHTML = `<div class="top"><div><p class="eb">Website · Customer emails</p><h1>Emails</h1></div><div class="tools"><button class="btn" id="enews">Send a newsletter</button><button class="btn line" id="etest">Send a test</button><button class="btn line" id="eprev">Preview emails</button><button class="btn line" id="eset">Email settings</button></div></div>
    ${st.error ? `<p class="muted">${esc(st.error)}</p>` : st.key ? `<p style="margin:0 0 14px;padding:12px 14px;background:#E4F2E8;border-radius:4px;max-width:860px"><b>Email is on.</b> Sending as ${esc(st.from || '')}${st.via === 'smtp' ? ' through your mailbox at ' + esc((st.smtp || {}).host || '') : ''}. Customers get their proforma invoices, deposit and payment confirmations, and a reply to every request that has an email address.</p>`
      : `<div style="margin:0 0 16px;padding:14px 16px;background:#FFF1D6;border-radius:4px;max-width:860px"><b>Email is not switched on yet.</b> ${skipped ? skipped + ' email' + (skipped === 1 ? '' : 's') + ' could not be sent. ' : ''}To switch it on:
        <ol style="margin:8px 0 0 18px;padding:0;line-height:1.7"><li>In your web host's control panel (cPanel › Email Accounts › Connect Devices, or similar), find the mailbox's <b>outgoing (SMTP) server</b>, e.g. mail.firmcop.com, and its <b>SSL port 465</b>.</li>
        <li>Press <b>Email settings</b> here and fill in the outgoing server, port 465 and the full email address${(st.smtp || {}).host ? ` <span class="muted">(saved: ${esc(st.smtp.host)}, ${esc(st.smtp.user || 'no address')})</span>` : ''}.</li>
        <li>In Supabase, open Edge Functions › Secrets and add <b>SMTP_PASSWORD</b> with that mailbox's password${(st.smtp || {}).password ? ' <span class="muted">(added)</span>' : ''}. Never type the password into this admin or a chat.</li>
        <li>Come back here and press <b>Send a test</b>.</li></ol></div>`}
    <div class="tablewrap"><table><thead><tr><th>When</th><th>Email</th><th>To</th><th>About</th><th>Status</th><th></th></tr></thead><tbody id="etb">
    ${rows.map((r) => `<tr data-e="${esc(r.id)}"><td class="small">${when(r.created_at)}</td><td>${esc(EM_NAME[r.template] || r.template)}</td><td class="small">${esc(r.to_email)}</td><td class="small">${esc(r.ref || '')}</td>
      <td>${badge(r.status)}${r.error && r.status !== 'sent' ? `<br><span class="small muted">${esc(r.error)}</span>` : ''}</td>
      <td>${['failed', 'skipped', 'sent'].includes(r.status) ? `<button class="btn line sm" data-a="retry">${r.status === 'sent' ? 'Send again' : 'Try again'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing emailed yet.</td></tr>'}</tbody></table></div>`;
  $('#etb', m).onclick = async (e) => { const b = e.target.closest('[data-a="retry"]'); if (!b) return; if (!confirmInline(b, 'Send it now?')) return;
    try { await rpc('email_retry', { _id: b.closest('tr').dataset.e }); toast('Sending'); setTimeout(() => VIEWS.emails(m), 2500); } catch (ex) { toast(ex.message, true); } };
  $('#enews', m).onclick = () => newsletterCompose(() => VIEWS.emails(m));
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
    const F = [['email_smtp_host', 'Outgoing mail server (SMTP), e.g. mail.firmcop.com'], ['email_smtp_port', 'Port: 465 (SSL). Ports 25 and 587 do not work from Supabase'], ['email_smtp_user', 'Mailbox address (also the login), e.g. info@firmcop.com'],
      ['email_smtp_per_run', 'Emails sent every 2 minutes (8 = 240 an hour; keep under your host\'s hourly limit)'],
      ['email_from', 'Sender name and address, e.g. Firmcop <info@firmcop.com> (must be the mailbox address above)'], ['email_reply_to', 'Replies go to'], ['email_site_url', 'Website address used in email links']];
    if (!sets.email_smtp_port) sets.email_smtp_port = '465'; if (!sets.email_smtp_per_run) sets.email_smtp_per_run = '8';
    const d = drawer('Email settings', 'Emails', `<form class="f" id="esf">${F.map(([k, l]) => `<label class="fl wide">${esc(l)}<input name="${k}" value="${esc(sets[k] || '')}"></label>`).join('')}<div class="wide tools"><button class="btn" type="submit">Save</button></div></form>`);
    $('#esf', d.el).onsubmit = async (ev) => { ev.preventDefault(); const fm = ev.target;
      try { await api('site_settings?on_conflict=key', { method: 'POST', body: F.map(([k, l]) => ({ key: k, label: 'Emails: ' + l, value: String(fm[k].value).trim() })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        toast('Saved'); d.close(); VIEWS.emails(m); } catch (ex) { toast(ex.message, true); } };
  };
};
// newsletter: write an issue, send yourself a test, then send it to everyone subscribed
async function newsletterCompose(after) {
  const [subs, issues] = await Promise.all([api('newsletter_subscribers?select=email&active=eq.true').catch(() => []), api('newsletter_issues?select=subject,recipients,created_at&order=created_at.desc&limit=10').catch(() => [])]);
  const d = drawer('Send a newsletter', 'Emails', `<form class="f" id="nlf">
    <p class="wide small muted" style="margin:0">Goes to <b>${subs.length}</b> subscriber${subs.length === 1 ? '' : 's'}. People who unsubscribed are left out. Leave a blank line between paragraphs.</p>
    <label class="fl wide">Subject<input name="subject" maxlength="200" required placeholder="e.g. New 40 ft high cubes in the yard this week"></label>
    <label class="fl wide">Message<textarea name="body" rows="10" maxlength="20000" required placeholder="Hello,&#10;&#10;This month we have…"></textarea></label>
    <label class="fl">Button link <span class="small muted">optional</span><input name="link_url" type="url" placeholder="https://firmcop2-studio.vercel.app/containers#stock"></label>
    <label class="fl">Button text<input name="link_label" maxlength="40" placeholder="See what is in stock"></label>
    <label class="fl wide">Send a test to<input name="test_to" type="email" placeholder="you@firmcop.com"></label>
    <div class="wide tools"><button class="btn line" type="button" id="nlt">Send me a test</button><button class="btn" type="submit">Send to ${subs.length} subscriber${subs.length === 1 ? '' : 's'}</button></div>
    <p class="wide small" id="nlr" role="status"></p>
    ${issues.length ? `<div class="wide"><p class="small" style="margin:8px 0 4px"><b>Sent before</b></p>${issues.map((i) => `<p class="small muted" style="margin:2px 0">${when(i.created_at)} · ${esc(i.subject)} · ${i.recipients} sent</p>`).join('')}</div>` : ''}</form>`);
  const f = $('#nlf', d.el), out = $('#nlr', d.el);
  const args = (test) => ({ _subject: f.subject.value, _body: f.body.value, _link_url: f.link_url.value || null, _link_label: f.link_label.value || null, _test_to: test || null });
  $('#nlt', d.el).onclick = async () => { if (!f.test_to.value) { f.test_to.focus(); out.textContent = 'Type your own email to send the test to.'; return; }
    try { await rpc('newsletter_send', args(f.test_to.value)); out.textContent = 'Test sent to ' + f.test_to.value + '. Check Admin › Emails if it does not arrive.'; } catch (ex) { out.textContent = ex.message; } };
  f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector('[type=submit]');
    if (!subs.length) { out.textContent = 'Nobody is subscribed yet.'; return; }
    if (!confirmInline(b, 'Send to all ' + subs.length + ' now?')) return;
    try { const r = await rpc('newsletter_send', args(null)); toast('Newsletter queued for ' + r.recipients); d.close(); if (after) after(); } catch (ex) { out.textContent = ex.message; } };
}
