// lead-notify: emails the Firmcop team when a quote request arrives.
// Called by public.site_submit_quote_request (pg_net) with { lead_id } and the media secret.
// Needs the Edge Function secret RESEND_API_KEY. Optional: LEAD_EMAIL_TO (default info@firmcop.com)
// and LEAD_EMAIL_FROM (default "Firmcop website <onboarding@resend.dev>"; use an address on a domain
// verified in Resend, e.g. "Firmcop website <leads@firmcop.com>", once firmcop.com is verified).
// Every outcome is written to lead_events, so staff can see whether the email went out.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK, "content-type": "application/json" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...svc, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status}`);
  return r.status === 204 ? null : r.json();
}
const event = (lead_id: string, kind: string, note: string) =>
  rest("lead_events", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ lead_id, kind, note: note.slice(0, 500) }) }).catch(() => {});

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const secret = req.headers.get("x-media-secret") || "";
  const ok = secret.length >= 20 && (await rest("rpc/media_secret_ok", { method: "POST", body: JSON.stringify({ _s: secret }) }).catch(() => false)) === true;
  if (!ok) return json({ error: "Not allowed" }, 403);

  const { lead_id } = await req.json().catch(() => ({}));
  if (!lead_id) return json({ error: "lead_id needed" }, 400);
  const lead = (await rest(`leads?select=*&id=eq.${encodeURIComponent(lead_id)}`))[0];
  if (!lead) return json({ error: "No such lead" }, 404);

  const key = (Deno.env.get("RESEND_API_KEY") || "").trim();
  if (!key) { await event(lead.id, "notify_skipped", "Email not sent: RESEND_API_KEY is not set"); return json({ sent: false, reason: "no RESEND_API_KEY" }); }

  const c = lead.context || {}, base = "https://firmcop2-studio.vercel.app";
  const refUrl = c.ref_slug ? (c.source === "project" ? `${base}/projects/${c.ref_slug}` : `${base}/designs/${c.ref_slug}`) : "";
  const what = c.source === "design" ? "Quote this design" : c.source === "project" ? "Quote a similar project" : "General project brief";
  const rows: [string, string][] = [
    ["Reference", lead.code], ["Type", what], ...(c.ref_name ? [[c.source === "project" ? "Project" : "Design", c.ref_name] as [string, string]] : []),
    ["Name", lead.name], ["Phone / WhatsApp", lead.phone || ""], ["Email", lead.email || ""],
    ["Site", c.site_undecided ? "Not decided yet" : (c.site || "")], ["Budget", c.budget || ""], ["Timing", c.timing || ""],
    ["Sent from", lead.page || ""],
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1F1F1F">
    <p style="margin:0 0 12px">A new quote request came in through the website.</p>
    <table style="border-collapse:collapse">${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#666;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("")}</table>
    ${lead.message ? `<p style="margin:16px 0 4px;color:#666">Brief</p><p style="margin:0;white-space:pre-wrap">${esc(lead.message)}</p>` : ""}
    ${refUrl ? `<p style="margin:16px 0 0"><a href="${refUrl}">Open the ${c.source === "project" ? "project" : "design"} page</a></p>` : ""}
    <p style="margin:16px 0 0"><a href="${base}/admin.html">Open Leads in the admin</a></p></div>`;
  const text = rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n") + (lead.message ? `\n\nBrief:\n${lead.message}` : "") + (refUrl ? `\n\n${refUrl}` : "");

  const to = (Deno.env.get("LEAD_EMAIL_TO") || "info@firmcop.com").split(",").map((s) => s.trim()).filter(Boolean);
  const from = Deno.env.get("LEAD_EMAIL_FROM") || "Firmcop website <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to, reply_to: lead.email || undefined, subject: `Quote request ${lead.code}: ${c.ref_name || "custom project"} · ${lead.name}`, html, text }),
  });
  const body = await r.text();
  if (!r.ok) { await event(lead.id, "notify_failed", `Resend ${r.status}: ${body}`); return json({ sent: false, status: r.status }, 502); }
  await event(lead.id, "notified", `Emailed ${to.join(", ")}`);
  return json({ sent: true });
});
