// gsc-sync: reads Google Search Console data for firmcop.com into public.seo_gsc_runs / seo_gsc_rows.
// Signs in with a Google service account (secret GSC_SERVICE_ACCOUNT_JSON: the whole JSON key file) that has been added
// as a user of the Search Console property. Finds the property itself (the domain property sc-domain:firmcop.com, or the
// https://www.firmcop.com/ URL property), or uses site setting gsc_property if set.
// Reads the last 28 days that Google has finished (ending 3 days ago): each page's totals, and each search phrase per page.
// Woken weekly by cron (seo_gsc_kick, with the shared vault secret) or by staff (Admin › SEO › Google searches › Refresh).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK, "content-type": "application/json" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-media-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
const rpcBool = (fn: string, body: unknown, auth?: string) => fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: auth ? { apikey: SRK, Authorization: auth, "content-type": "application/json" } : svc, body: JSON.stringify(body) })
  .then((r) => r.ok ? r.json() : false).catch(() => false);
const rest = async (p: string, init: RequestInit = {}) => { const r = await fetch(`${URL_}/rest/v1/${p}`, { ...init, headers: { ...svc, ...(init.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`${p.split("?")[0]}: ${r.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null; };

const SETUP = "Search Console is not connected yet. Add the Google service account key as the Supabase secret GSC_SERVICE_ACCOUNT_JSON (see Admin › SEO › Google searches for the steps).";

// ---- Google sign-in with a service account (JWT bearer), no libraries ----
const b64url = (b: ArrayBuffer | Uint8Array | string) => { const s = typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
function serviceAccount() {
  let raw = (Deno.env.get("GSC_SERVICE_ACCOUNT_JSON") || "").trim();
  if (!raw) throw new Error(SETUP);
  if (!raw.startsWith("{")) { try { raw = atob(raw); } catch (_) { /* not base64 either */ } }
  let k: { client_email?: string; private_key?: string };
  try { k = JSON.parse(raw); } catch (_) { throw new Error("The secret GSC_SERVICE_ACCOUNT_JSON is not a valid JSON key file. Paste the whole downloaded .json file."); }
  if (!k.client_email || !k.private_key) throw new Error("The secret GSC_SERVICE_ACCOUNT_JSON is missing client_email or private_key. Paste the whole downloaded .json file.");
  return { email: k.client_email, pem: k.private_key.replace(/\\n/g, "\n") };
}
async function googleToken() {
  const sa = serviceAccount(), now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(sa.pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Google refused the service account sign-in: " + String(j.error_description || j.error || r.status).slice(0, 200));
  return { token: j.access_token as string, email: sa.email };
}
async function gsc(token: string, path: string, body?: unknown) {
  const r = await fetch("https://searchconsole.googleapis.com/webmasters/v3/" + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + token, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const m = String(j.error?.message || r.status); if (r.status === 403 && /api has not been used|disabled/i.test(m)) throw new Error("Turn on the Google Search Console API in the service account's Google Cloud project, then try again."); throw new Error("Search Console: " + m.slice(0, 220)); }
  return j;
}
// which Search Console property to read: the setting, else the domain property, else the www / bare URL property
async function pickProperty(token: string, email: string, wanted: string) {
  const sites = ((await gsc(token, "sites")).siteEntry || []) as { siteUrl: string; permissionLevel: string }[];
  const ok = sites.filter((s) => s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl);
  if (wanted) { if (ok.includes(wanted)) return wanted; throw new Error(`The service account (${email}) has no access to ${wanted}. Add it as a user of that property in Search Console.`); }
  for (const c of ["sc-domain:firmcop.com", "https://www.firmcop.com/", "https://firmcop.com/"]) if (ok.includes(c)) return c;
  if (ok.length === 1) return ok[0];
  throw new Error(`The service account (${email}) has not been added to the firmcop.com property yet. In Search Console › Settings › Users and permissions, add ${email} with Restricted access.` + (ok.length ? " It can see: " + ok.join(", ") : ""));
}
const day = (d: Date) => d.toISOString().slice(0, 10);
const pathOf = (u: string) => { try { const x = new URL(u); return (x.pathname || "/") + (x.search || ""); } catch (_) { return u; } };

async function sync() {
  const set = await rest("site_settings?select=key,value&key=in.(gsc_property)").catch(() => []);
  const wanted = String((set.find((r: { key: string }) => r.key === "gsc_property") || {}).value || "").trim();
  const { token, email } = await googleToken();
  const property = await pickProperty(token, email, wanted);
  const end = new Date(Date.now() - 3 * 864e5), start = new Date(end.getTime() - 27 * 864e5);
  const site = encodeURIComponent(property), range = { startDate: day(start), endDate: day(end) };
  const read = async (dimensions: string[], max: number) => {
    const out: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[] = [];
    for (let startRow = 0; startRow < max; startRow += 25000) {
      const j = await gsc(token, `sites/${site}/searchAnalytics/query`, { ...range, dimensions, rowLimit: Math.min(25000, max - startRow), startRow, type: "web" });
      out.push(...(j.rows || [])); if (!j.rows || j.rows.length < 25000) break;
    }
    return out;
  };
  const [pages, pairs, tot] = await Promise.all([read(["page"], 5000), read(["page", "query"], 50000), gsc(token, `sites/${site}/searchAnalytics/query`, { ...range, type: "web" })]);
  const rows = [
    ...pages.map((r) => ({ page: pathOf(r.keys[0]), query: "", clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
    ...pairs.map((r) => ({ page: pathOf(r.keys[0]), query: String(r.keys[1] || "").slice(0, 300), clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })),
  ];
  const t = (tot.rows || [])[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  return { property, ...range, rows, totals: { clicks: t.clicks, impressions: t.impressions, ctr: t.ctr, position: t.position, pages: pages.length, phrases: new Set(pairs.map((r) => r.keys[1])).size } };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const secret = req.headers.get("x-media-secret") || "", auth = req.headers.get("authorization");
  const system = secret.length >= 20 && (await rpcBool("media_secret_ok", { _s: secret })) === true;
  const staff = !system && auth ? (await rpcBool("ds_is_staff", {}, auth)) === true : false;
  if (!system && !staff) return json({ error: "Only Firmcop staff can use this" }, 403);
  const run = (await rest("seo_gsc_runs", { method: "POST", headers: { Prefer: "return=representation" }, body: "{}" }))[0];
  const work = (async () => {
    try {
      const r = await sync();
      for (let i = 0; i < r.rows.length; i += 2000)
        await rest("seo_gsc_rows", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(r.rows.slice(i, i + 2000).map((x) => ({ ...x, run_id: run.id }))) });
      await rest(`seo_gsc_runs?id=eq.${run.id}`, { method: "PATCH", body: JSON.stringify({ finished_at: new Date().toISOString(), property: r.property, start_date: r.startDate, end_date: r.endDate, rows: r.rows.length, totals: r.totals }) });
    } catch (e) {
      await rest(`seo_gsc_runs?id=eq.${run.id}`, { method: "PATCH", body: JSON.stringify({ finished_at: new Date().toISOString(), error: String((e as Error).message).slice(0, 400) }) }).catch(() => {});
    }
  })();
  // answer straight away; the sync carries on in the background
  // @ts-ignore EdgeRuntime is provided by Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
  return json({ started: true, id: run.id });
});
