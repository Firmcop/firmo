// email-send: sends what the site queues in public.email_outbox, through Resend.
// Woken by the database (email_kick, and every 2 minutes by cron) with the shared vault secret, or by staff
// from Admin › Emails ("status", "test", "preview"). Each template is rendered here from its saved data.
// Sends through your own mailbox (SMTP: site settings email_smtp_host / _port / _user, password in the Supabase secret SMTP_PASSWORD),
// or through Resend if RESEND_API_KEY is set instead. Sender, reply-to and link address are site settings.
// Supabase blocks outgoing ports 25 and 587, so SMTP uses port 465 (SSL).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK, "content-type": "application/json" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-media-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const kes = (n: unknown) => "KES " + Math.round(Number(n) || 0).toLocaleString("en-KE");
const when = (d: unknown) => d ? new Date(String(d)).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...svc, ...(init.headers || {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const rpcBool = (fn: string, body: unknown, auth?: string) => fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: auth ? { apikey: SRK, Authorization: auth, "content-type": "application/json" } : svc, body: JSON.stringify(body) })
  .then((r) => r.ok ? r.json() : false).catch(() => false);

type S = Record<string, string>;
async function settings(): Promise<S> {
  const rows = await rest("site_settings?select=key,value&or=(key.like.shop_*,key.like.email_*,key.like.contact_*,key.eq.whatsapp_number)").catch(() => []);
  return Object.fromEntries(rows.map((r: { key: string; value: string }) => [r.key, r.value || ""]));
}

// ---------- layout ----------
function layout(s: S, o: { preview: string; title: string; body: string; unsub?: string; marketing?: boolean }) {
  const site = (s.email_site_url || "https://firmcop.com").replace(/\/+$/, "");
  const wa = s.whatsapp_number ? `https://wa.me/${s.whatsapp_number.replace(/\D/g, "")}` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#F1F2F3;font-family:Arial,Helvetica,sans-serif;color:#181A1D">
<span style="display:none;max-height:0;overflow:hidden">${esc(o.preview)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F2F3"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:4px;overflow:hidden">
<tr><td style="background:#181A1D;padding:18px 28px"><a href="${site}" style="text-decoration:none"><img src="${site}/brand/firmcop-icon.png" width="28" height="28" alt="" style="vertical-align:middle;border:0">
  <span style="color:#ffffff;font:700 18px Montserrat,Arial,sans-serif;letter-spacing:.04em;vertical-align:middle;margin-left:8px">FIRMCOP</span>
  <span style="color:#F26419;font:700 10px Arial,sans-serif;letter-spacing:.2em;vertical-align:middle;margin-left:6px">SPACES</span></a></td></tr>
<tr><td style="height:4px;background:#F26419;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 8px">
<h1 style="margin:0 0 16px;font:700 22px/1.25 Montserrat,Arial,sans-serif;color:#181A1D">${esc(o.title)}</h1>
${o.body}
</td></tr>
<tr><td style="padding:20px 28px 26px;border-top:1px solid #E3E4E6;font-size:12.5px;line-height:1.6;color:#6A6E75">
Firmcop Spaces · ${esc(s.contact_address || "Utawala, Eastern Bypass, Nairobi, Kenya")}<br>
${s.contact_phone ? esc(s.contact_phone) + " · " : ""}<a href="mailto:${esc(s.contact_email || "info@firmcop.com")}" style="color:#6A6E75">${esc(s.contact_email || "info@firmcop.com")}</a>${wa ? ` · <a href="${wa}" style="color:#6A6E75">WhatsApp</a>` : ""} · <a href="${site}" style="color:#6A6E75">${esc(site.replace(/^https?:\/\//, ""))}</a>
${o.unsub ? `<br><a href="${o.unsub}" style="color:#9A9EA5">${o.marketing ? "Unsubscribe" : "Stop emails like this"}</a>` : ""}
</td></tr></table></td></tr></table></body></html>`;
}
const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6">${t}</p>`;
const btn = (href: string, label: string, dark = false) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="background:${dark ? "#181A1D" : "#F26419"};border-radius:3px">
  <a href="${href}" style="display:inline-block;padding:13px 22px;font:700 14px Arial,sans-serif;color:${dark ? "#ffffff" : "#000000"};text-decoration:none">${esc(label)}</a></td></tr></table>`;
const box = (rows: [string, string][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;background:#F7F7F8;border-left:3px solid #F26419">
  ${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:8px 14px;font-size:13.5px;color:#6A6E75;width:42%">${esc(k)}</td><td style="padding:8px 14px;font-size:14.5px;font-weight:700">${v}</td></tr>`).join("")}</table>`;
function payBlock(s: S, code: string) {
  return `<h2 style="margin:18px 0 8px;font:700 16px Montserrat,Arial,sans-serif">How to pay</h2>
  ${box([["M-Pesa Paybill", esc(s.shop_paybill || "")], ["Account number", esc(s.shop_paybill_account || "")], ["Reference", esc(code)]])}
  ${s.shop_bank ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.6"><b>Bank transfer</b><br>${esc(s.shop_bank).replace(/\n/g, "<br>")}</p>` : ""}
  ${p("Once you have paid, send the M-Pesa message or bank slip to us on WhatsApp with your invoice number, and we will confirm.")}`;
}

// ---------- templates ----------
type D = Record<string, any>;
type T = { subject: (d: D, s: S) => string; preview: (d: D) => string; title: (d: D) => string; body: (d: D, s: S, site: string) => string; staff?: boolean };
const KIND: Record<string, string> = { quote: "quote request", visit: "yard visit request", reservation: "reservation", callback: "call-back request", survey: "site survey request", contact: "message" };
const T: Record<string, T> = {
  proforma: {
    subject: (d) => `Proforma invoice ${d.code}: ${d.item}`,
    preview: (d) => `${d.kind === "reserve" ? "Deposit" : "Amount"} to pay: ${kes(d.due_now)}`,
    title: (d) => `Your proforma invoice ${d.code}`,
    body: (d, s, site) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) +
      p(d.kind === "reserve" ? `Thank you for reserving with Firmcop. Pay the deposit below and we will hold your unit for 24 hours from when we confirm it.` : `Thank you for buying with Firmcop. Your proforma invoice is below.`) +
      box([["Item", esc((d.qty > 1 ? d.qty + " × " : "") + d.item)], ["Total" + (d.vat ? " (incl. VAT)" : ""), kes(d.total)], [d.kind === "reserve" ? "Deposit to pay now" : "To pay now", `<span style="color:#C2410C">${kes(d.due_now)}</span>`], ["Pay by", when(d.expires_at)]]) +
      btn(`${site}/invoice/${encodeURIComponent(d.token)}`, "View or print your invoice") + payBlock(s, d.code) +
      p(`<span style="font-size:13px;color:#6A6E75">An unpaid proforma lapses after 24 hours. Delivery is quoted separately. A KRA eTIMS tax invoice is issued once payment is received.</span>`),
  },
  deposit_received: {
    subject: (d) => `Deposit received: ${d.item} is held for you (${d.code})`,
    preview: (d) => `Held until ${when(d.hold_until)}`,
    title: () => "Your unit is held for you",
    body: (d, _s, site) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`We have received your deposit. Your unit is held for you until <b>${esc(when(d.hold_until))}</b>.`) +
      box([["Item", esc(d.item)], ["Invoice", esc(d.code)], ["Total", kes(d.total)]]) + btn(`${site}/invoice/${encodeURIComponent(d.token)}`, "View your invoice") +
      p("Pay the balance before the hold ends, or talk to us on WhatsApp if you need more time."),
  },
  payment_received: {
    subject: (d) => `Payment received, thank you (${d.code})`,
    preview: () => "Your unit is paid for",
    title: () => "Payment received, thank you",
    body: (d, _s, site) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`We have received your payment for <b>${esc(d.item)}</b>. Our team will call you to arrange collection or delivery.`) +
      box([["Invoice", esc(d.code)], ["Total", kes(d.total)]]) + btn(`${site}/invoice/${encodeURIComponent(d.token)}`, "View your invoice") +
      p("Your KRA eTIMS tax invoice follows separately."),
  },
  request_received: {
    subject: (d) => `We have your ${KIND[d.kind] || "request"} (${d.code})`,
    preview: () => "We will be in touch within one working day",
    title: (d) => `We have your ${KIND[d.kind] || "request"}`,
    body: (d, s) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`Thank you for getting in touch with Firmcop. Our team will call or WhatsApp you within one working day.`) +
      box([["Reference", esc(d.code)], ["About", esc(d.ref_name || "")]]) +
      (d.message ? `<p style="margin:0 0 6px;font-size:13px;color:#6A6E75">What you told us</p><p style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.message)}</p>` : "") +
      (s.whatsapp_number ? btn(`https://wa.me/${s.whatsapp_number.replace(/\D/g, "")}?text=${encodeURIComponent("Hello Firmcop, my reference is " + d.code + ".")}`, "WhatsApp us now", true) : ""),
  },
  newsletter_welcome: {
    subject: () => "You are on the Firmcop list",
    preview: () => "New builds, stock and offers, about once a month",
    title: () => "Thanks for subscribing",
    body: (d, _s, site) => p(`Hello${d.name ? " " + esc(String(d.name).split(" ")[0]) : ""},`) + p("You will hear from us about once a month: new builds, containers and ready-made units in stock, and offers. No spam.") +
      btn(`${site}/containers#stock`, "See what is in stock now"),
  },
  brochure: {
    subject: (d) => `Your Firmcop ${d.brand} brochure`,
    preview: () => "The PDF with our designs, and how to order",
    title: (d) => `Your ${d.brand} brochure`,
    body: (d) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`Thank you for your interest in Firmcop. Here is the ${esc(d.brand)} brochure with our current designs.`) +
      (/^https?:\/\//.test(d.url || "") ? btn(d.url, "Open the brochure (PDF)") : "") +
      p("When you know roughly what you need and where it will go, reply to this email or WhatsApp us, and we will send you a quote."),
  },
  newsletter: {
    subject: (d) => String(d.subject || "News from Firmcop"),
    preview: (d) => String(d.body || "").replace(/\s+/g, " ").slice(0, 110),
    title: (d) => String(d.subject || "News from Firmcop"),
    body: (d) => (d.test ? `<p style="margin:0 0 16px;padding:8px 12px;background:#FFF1D6;font-size:13px">Test copy: only you got this. Subscribers get it when you press Send in the admin.</p>` : "") +
      String(d.body || "").split(/\n\s*\n/).map((para) => p(esc(para.trim()).replace(/\n/g, "<br>"))).join("") +
      (d.link_url && /^https?:\/\//.test(d.link_url) ? btn(d.link_url, d.link_label || "Read more") : ""),
  },
  career_received: {
    subject: (d) => `Application received: ${d.title}`,
    preview: (d) => `Your reference is ${d.code}`,
    title: () => "We have your application",
    body: (d) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`Thank you for applying for <b>${esc(d.title)}</b> at Firmcop. Our team reads every application and will get back to you.`) +
      box([["Role", esc(d.title)], ["Your reference", esc(d.code)]]) + p("If you are shortlisted we will email you to arrange an interview."),
  },
  career_alert: {
    subject: (d) => `New application: ${d.name} for ${d.title}`,
    preview: (d) => `${d.code}${d.cv ? " · CV attached in the admin" : ""}`,
    title: (d) => `New application for ${d.title}`,
    body: (d) => box([["Name", esc(d.name)], ["Email", esc(d.email)], ["Phone", esc(d.phone || "")], ["Reference", esc(d.code)], ["CV", d.cv ? "Uploaded" : "None"]]) +
      (d.note ? `<p style="margin:0 0 6px;font-size:13px;color:#6A6E75">About them</p><p style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.note)}</p>` : "") +
      (/^https?:\/\//.test(d.admin || "") ? btn(d.admin, "Open in the admin", true) : ""),
  },
  career_status: {
    subject: (d) => `${d.title}: an update on your application`,
    preview: (d) => ({ reviewing: "Your application is being reviewed", shortlisted: "You are on the shortlist", offer: "We would like to make you an offer", hired: "Welcome to Firmcop", rejected: "An update on your application" } as Record<string, string>)[d.status] || "An update on your application",
    title: (d) => ({ reviewing: "Your application is being reviewed", shortlisted: "You are on the shortlist", offer: "We would like to make you an offer", hired: "Welcome to Firmcop", rejected: "An update on your application" } as Record<string, string>)[d.status] || "An update on your application",
    body: (d) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(({
        reviewing: `Our team is now reviewing your application for <b>${esc(d.title)}</b>. We will be in touch about next steps.`,
        shortlisted: `Good news: you are on the shortlist for <b>${esc(d.title)}</b>. We will contact you shortly to arrange an interview.`,
        offer: `We would like to offer you the role of <b>${esc(d.title)}</b>. We will send the details and next steps separately.`,
        hired: `Welcome to Firmcop. We look forward to working with you as <b>${esc(d.title)}</b>.`,
        rejected: `Thank you for applying for <b>${esc(d.title)}</b> and for your interest in Firmcop. After careful thought we will not be taking your application further this time. We wish you well, and you are welcome to apply for future roles.`,
      } as Record<string, string>)[d.status] || `Your application for <b>${esc(d.title)}</b> has been updated.`) +
      (d.message ? `<p style="margin:0 0 16px;padding:12px 14px;background:#F7F7F8;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.message)}</p>` : ""),
  },
  career_interview: {
    subject: (d) => `Interview for ${d.title}: ${when(d.starts)}`,
    preview: (d) => `${when(d.starts)}, ${d.mode === "video" ? "video call" : d.mode === "phone" ? "phone call" : "at " + (d.place || "our yard")}`,
    title: () => "Your interview",
    body: (d) => { const st = new Date(String(d.starts)), en = new Date(st.getTime() + (Number(d.minutes) || 45) * 60000), f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
      const cal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent("Firmcop interview: " + d.title)}&dates=${f(st)}/${f(en)}&details=${encodeURIComponent(d.agenda || "")}&location=${encodeURIComponent(d.place || "")}`;
      return p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`We would like to meet you for the <b>${esc(d.title)}</b> role.`) +
        box([["When", esc(when(d.starts)) + ` (${Number(d.minutes) || 45} minutes)`], ["How", d.mode === "video" ? "Video call" : d.mode === "phone" ? "Phone call" : "In person"],
          [d.mode === "video" ? "Link" : d.mode === "phone" ? "Number" : "Where", esc(d.place || (d.mode === "in_person" ? "Firmcop yard, Utawala, Eastern Bypass, Nairobi" : ""))], ["With", esc(d.interviewer || "")]]) +
        (d.agenda ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(d.agenda)}</p>` : "") +
        btn(cal, "Add to Google Calendar", true) + p("If this time does not work for you, reply to this email and we will find another.");
    },
  },
  career_reminder: {
    subject: (d) => `Reminder: your Firmcop interview tomorrow (${d.title})`,
    preview: (d) => when(d.starts),
    title: () => "See you tomorrow",
    body: (d) => p(`Hello ${esc(String(d.name || "").split(" ")[0])},`) + p(`A reminder of your interview for <b>${esc(d.title)}</b>.`) +
      box([["When", esc(when(d.starts))], ["How", d.mode === "video" ? "Video call" : d.mode === "phone" ? "Phone call" : "In person"], ["Where", esc(d.place || (d.mode === "in_person" ? "Firmcop yard, Utawala, Eastern Bypass, Nairobi" : ""))]]) +
      p("If something has come up, reply to this email."),
  },
  test: {
    subject: () => "Test email from your Firmcop website",
    preview: () => "Email is working",
    title: () => "Email is working",
    body: () => p("This is a test from Admin › Emails. Customers will now get their invoices and confirmations by email."),
  },
};

async function render(row: { template: string; data: D; to_email: string; marketing: boolean }, s: S) {
  const t = T[row.template]; if (!t) throw new Error("No such email template: " + row.template);
  const site = (s.email_site_url || "https://firmcop.com").replace(/\/+$/, "");
  const tok = (await rest(`email_tokens?select=token&email=eq.${encodeURIComponent(row.to_email)}`).catch(() => []))[0];
  const unsub = tok ? `${site}/unsubscribe?t=${tok.token}` : "";
  const html = layout(s, { preview: t.preview(row.data), title: t.title(row.data), body: t.body(row.data, s, site), unsub, marketing: row.marketing });
  const text = html.replace(/<head>[\s\S]*?<\/head>|<style[\s\S]*?<\/style>|<span style="display:none[\s\S]*?<\/span>/g, "").replace(/<br\s*\/?>/g, "\n").replace(/<\/(p|tr|h1|h2)>/g, "\n").replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, "$2 ($1)")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").trim();
  return { subject: t.subject(row.data, s), html, text, unsub };
}

function smtpConf(s: S) {
  const host = (s.email_smtp_host || "").trim(), user = (s.email_smtp_user || "").trim(), pass = (Deno.env.get("SMTP_PASSWORD") || "").trim();
  return { host, user, pass, port: Number(s.email_smtp_port) || 465, ready: !!(host && user && pass) };
}
// the sender must be the mailbox itself, or most hosts refuse the email
function smtpFrom(s: S, user: string) {
  const f = (s.email_from || "").trim();
  return f.toLowerCase().includes(user.toLowerCase()) ? f : `Firmcop <${user}>`;
}
async function sendSmtp(client: SMTPClient, s: S, user: string, row: any) {
  const m = await render(row, s);
  await client.send({ from: smtpFrom(s, user), to: row.to_email, replyTo: s.email_reply_to || s.contact_email || undefined, subject: m.subject, content: m.text, html: m.html,
    ...(m.unsub ? { headers: { "List-Unsubscribe": `<${m.unsub}>` } } : {}) });
  return "smtp";
}
async function sendOne(key: string, s: S, row: any) {
  const m = await render(row, s);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json", "Idempotency-Key": row.id },
    body: JSON.stringify({ from: s.email_from || "Firmcop <hello@firmcop.com>", to: [row.to_email], reply_to: s.email_reply_to || s.contact_email || undefined,
      subject: m.subject, html: m.html, text: m.text, ...(m.unsub ? { headers: { "List-Unsubscribe": `<${m.unsub}>` } } : {}) }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Resend ${r.status}: ${body.message || body.name || "error"}`);
  return body.id as string;
}

async function dispatch() {
  const s = await settings(), key = (Deno.env.get("RESEND_API_KEY") || "").trim(), log: unknown[] = [], sm = smtpConf(s);
  // a mailbox on a web host usually allows a few hundred emails an hour, so send a few at a time (every 2 minutes)
  const per = sm.ready ? Math.max(1, Math.min(25, Number(s.email_smtp_per_run) || 8)) : 25;
  const due = await rest(`email_outbox?select=*&status=eq.queued&next_try=lte.${new Date().toISOString()}&order=created_at.asc&limit=${per}`);
  let client: SMTPClient | null = null;
  for (const row of due) {
    const claim = await rest(`email_outbox?id=eq.${row.id}&status=eq.queued`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "sending", attempts: row.attempts + 1 }) });
    if (!claim.length) continue;
    const set = (b: D) => rest(`email_outbox?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify(b) });
    try {
      if (row.marketing && (await rest(`email_suppressed?select=email&email=eq.${encodeURIComponent(row.to_email)}`)).length) { await set({ status: "skipped", error: "This address unsubscribed" }); continue; }
      if (!sm.ready && !key) { await set({ status: "skipped", error: "Email is not set up yet: add the mailbox settings in Admin › Emails" }); log.push({ id: row.id, skipped: true }); continue; }
      let pid: string;
      if (sm.ready) {
        if (!client) client = new SMTPClient({ connection: { hostname: sm.host, port: sm.port, tls: sm.port === 465, auth: { username: sm.user, password: sm.pass } } });
        pid = await sendSmtp(client, s, sm.user, row);
      } else pid = await sendOne(key, s, row);
      await set({ status: "sent", provider_id: pid, error: null, sent_at: new Date().toISOString() });
      if (row.lead_id) await rest("lead_events", { method: "POST", body: JSON.stringify({ lead_id: row.lead_id, kind: "emailed", note: `${row.template} emailed to ${row.to_email}` }) }).catch(() => {});
      log.push({ id: row.id, sent: true });
    } catch (e) {
      const msg = String((e as Error).message || e).slice(0, 500), n = row.attempts + 1;
      const final = n >= 5 || /Resend 4(0[0-3]|22)/.test(msg) || /\b(535|550|553|554)\b|authenticat/i.test(msg);   // a rejected address or wrong password will not fix itself
      if (sm.ready && client) { try { await client.close(); } catch (_) { /* ignore */ } client = null; }
      await set(final ? { status: "failed", error: msg } : { status: "queued", error: msg, next_try: new Date(Date.now() + 2 ** n * 60000).toISOString() });
      log.push({ id: row.id, error: msg });
    }
  }
  if (client) { try { await client.close(); } catch (_) { /* ignore */ } }
  return { ran: log.length, log };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const secret = req.headers.get("x-media-secret") || "", auth = req.headers.get("authorization");
  const system = secret.length >= 20 && (await rpcBool("media_secret_ok", { _s: secret })) === true;
  const staff = !system && auth ? (await rpcBool("ds_is_staff", {}, auth)) === true : false;
  if (!system && !staff) return json({ error: "Only Firmcop staff can use this" }, 403);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "status") {
      const s = await settings(), sm = smtpConf(s), rk = !!(Deno.env.get("RESEND_API_KEY") || "").trim();
      return json({ key: sm.ready || rk, via: sm.ready ? "smtp" : rk ? "resend" : "", from: sm.ready ? smtpFrom(s, sm.user) : s.email_from, reply_to: s.email_reply_to, site: s.email_site_url,
        smtp: { host: sm.host, port: sm.port, user: sm.user, password: !!sm.pass }, templates: Object.keys(T) });
    }
    if (body.action === "preview") {
      const s = await settings(); const t = String(body.template || "proforma");
      const sample: D = { code: "FC-2026-0001", token: "sample", name: "Jane Wanjiku", item: "20 ft · Studio house · New build", qty: 1, kind: "reserve", total: 950000, due_now: 95000, vat: false,
        expires_at: new Date(Date.now() + 864e5).toISOString(), hold_until: new Date(Date.now() + 864e5).toISOString(), ref_name: "20 ft Studio house", message: "I would like it delivered to Kitengela.", ...(body.data || {}) };
      const m = await render({ template: t, data: sample, to_email: "sample@example.com", marketing: false }, s);
      return json({ subject: m.subject, html: m.html });
    }
    if (body.action === "test") {
      if (!staff) return json({ error: "Staff only" }, 403);
      const to = String(body.to || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: "Give an email address to send the test to" }, 400);
      await rest("email_tokens?on_conflict=email", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ email: to }) });
      await rest("email_outbox", { method: "POST", body: JSON.stringify({ template: "test", to_email: to, data: {}, ref: "test" }) });
      return json(await dispatch());
    }
    return json(await dispatch());
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
