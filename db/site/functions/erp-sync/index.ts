// erp-sync: copies Firmcop-owned, available containers from the Portal ERP (port-pal-prod) into the website's container stock.
// The ERP's read-only web_stock_feed() gives number, size, height, type and grade; public.stock_sync_apply() adds new
// containers, updates known ones and takes containers that left the feed off the website. Prices and photos stay as staff set them.
// Woken every 15 minutes by cron (erp_sync_kick, with the shared vault secret) or by staff from Admin › Container stock › Sync now.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK, "content-type": "application/json" };
// the ERP project and its publishable key (public by design; the feed only returns what the shop shows)
const ERP_URL = Deno.env.get("ERP_URL") || "https://oagthtplaxgbvpijargj.supabase.co";
const ERP_KEY = Deno.env.get("ERP_PUBLISHABLE_KEY") || "sb_publishable_-QMMeFZLIr0fSGFmJHv1Sw_zmpj9IBq";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-media-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
const rpcBool = (fn: string, body: unknown, auth?: string) => fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: auth ? { apikey: SRK, Authorization: auth, "content-type": "application/json" } : svc, body: JSON.stringify(body) })
  .then((r) => r.ok ? r.json() : false).catch(() => false);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const secret = req.headers.get("x-media-secret") || "", auth = req.headers.get("authorization");
  const system = secret.length >= 20 && (await rpcBool("media_secret_ok", { _s: secret })) === true;
  const staff = !system && auth ? (await rpcBool("ds_is_staff", {}, auth)) === true : false;
  if (!system && !staff) return json({ error: "Only Firmcop staff can use this" }, 403);
  try {
    const f = await fetch(`${ERP_URL}/rest/v1/rpc/web_stock_feed`, { method: "POST", headers: { apikey: ERP_KEY, "content-type": "application/json" }, body: "{}" });
    const feed = await f.json().catch(() => null);
    if (!f.ok || !Array.isArray(feed)) throw new Error(`The Portal ERP did not answer (${f.status}${feed && feed.message ? ": " + feed.message : ""})`);
    // a feed that is suddenly empty is more likely a fault than a sold-out yard: keep the website as it is
    if (!feed.length) throw new Error("The Portal ERP returned no containers; the website stock was left unchanged");
    const r = await fetch(`${URL_}/rest/v1/rpc/stock_sync_apply`, { method: "POST", headers: svc, body: JSON.stringify({ _rows: feed }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Could not update the stock: " + (out.message || r.status));
    return json(out);
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 300);
    await fetch(`${URL_}/rest/v1/site_settings?key=eq.erp_last_sync`, { method: "PATCH", headers: svc, body: JSON.stringify({ value: JSON.stringify({ at: new Date().toISOString(), error: msg }) }) }).catch(() => {});
    return json({ error: msg }, 502);
  }
});
