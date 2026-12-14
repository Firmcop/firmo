// social-publish: sends approved social posts out.
//   Facebook + Instagram: directly through Meta's Graph API (page and Instagram business account).
//   TikTok, LinkedIn, Pinterest: handed to Buffer through its API, which publishes at the scheduled time.
// Woken by the database (social_kick after approval, social_tick every 5 minutes) with the shared vault secret,
// or by staff from Admin › Social. Nothing here publishes a post that staff have not approved.
//
// Secrets (Supabase › Edge Functions › Secrets), each optional; a channel without its secret waits:
//   META_PAGE_ID, META_PAGE_TOKEN (long-lived page access token), META_IG_USER_ID, META_GRAPH_VERSION (default v23.0)
//   BUFFER_API_KEY (buffer.com › Settings › API)
// Admins normally set these in Admin › Social › Set up connections, which keeps them in Supabase Vault;
// a value there wins over an Edge Function secret of the same name.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK };
let VAULT: Record<string, string> = {};
const E = (n: string) => String(VAULT[n] || Deno.env.get(n) || "").trim();
const META = { page: "", token: "", ig: "", v: "v23.0" };
let BUFFER_KEY = "";
async function loadKeys() {
  VAULT = await fetch(`${URL_}/rest/v1/rpc/social_get_secrets`, { method: "POST", headers: { ...svc, "content-type": "application/json" }, body: "{}" }).then((r) => r.ok ? r.json() : {}).catch(() => ({})) || {};
  Object.assign(META, { page: E("META_PAGE_ID"), token: E("META_PAGE_TOKEN"), ig: E("META_IG_USER_ID"), v: E("META_GRAPH_VERSION") || "v23.0" });
  BUFFER_KEY = E("BUFFER_API_KEY"); CHANNELS = null;
}
const store = (name: string, value: string) => fetch(`${URL_}/rest/v1/rpc/social_store_secret`, { method: "POST", headers: { ...svc, "content-type": "application/json" }, body: JSON.stringify({ _name: name, _value: value }) }).then(async (r) => { if (!r.ok) throw new Error("Could not save " + name + ": " + (await r.text()).slice(0, 160)); });
const BUFFER_CH = ["tiktok", "linkedin", "pinterest"];
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-media-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...svc, "content-type": "application/json", ...(init.headers || {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(`${path.split("?")[0]}: ${r.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
}
async function trusted(secret: string | null) {
  if (!secret || secret.length < 20) return false;
  return (await fetch(`${URL_}/rest/v1/rpc/media_secret_ok`, { method: "POST", headers: { ...svc, "content-type": "application/json" }, body: JSON.stringify({ _s: secret }) }).then((r) => r.ok ? r.json() : false).catch(() => false)) === true;
}
async function isAdmin(auth: string | null) {
  if (!auth) return false;
  return (await fetch(`${URL_}/rest/v1/rpc/ds_is_admin`, { method: "POST", headers: { apikey: SRK, Authorization: auth, "content-type": "application/json" }, body: "{}" }).then((r) => r.ok ? r.json() : false).catch(() => false)) === true;
}
async function isStaff(auth: string | null) {
  if (!auth) return false;
  return (await fetch(`${URL_}/rest/v1/rpc/ds_is_staff`, { method: "POST", headers: { apikey: SRK, Authorization: auth, "content-type": "application/json" }, body: "{}" }).then((r) => r.ok ? r.json() : false).catch(() => false)) === true;
}
async function settings() {
  const rows = await rest("site_settings?select=key,value&key=in.(seo_site_url,social_pinterest_board)").catch(() => []);
  const s = Object.fromEntries(rows.map((r: { key: string; value: string }) => [r.key, r.value]));
  return { base: String(s.seo_site_url || "https://firmcop.com").replace(/\/+$/, ""), board: String(s.social_pinterest_board || "").trim() };
}

// ---------- content ----------
type Post = { id: string; title: string; link_path: string | null; media: string[]; scheduled_at: string | null; status: string };
type Target = { id: string; post_id: string; channel: string; caption: string; status: string; external_id: string | null; attempts: number; updated_at: string };
const tagged = (base: string, p: Post, ch: string) => p.link_path ? `${base}${p.link_path}${p.link_path.includes("?") ? "&" : "?"}utm_source=${ch}&utm_medium=social&utm_campaign=post-${p.id.slice(0, 8)}` : "";
// photos as JPEG at a size every platform accepts, with the Firmcop Spaces watermark (the site's /api/wm stamps
// the clean original from storage; originals are never posted)
const photo = (base: string, u: string) => {
  if (!u) return "";
  if (u.startsWith("/")) return base + u;
  const m = u.match(/\/storage\/v1\/object\/public\/media\/([^?#]+)/);
  if (m) return `${base}/api/wm?p=${encodeURIComponent(decodeURIComponent(m[1])).replace(/%2F/g, "/")}&w=1440&f=jpg&v=5`;
  if (/\/storage\/v1\/object\/public\//.test(u)) return u.replace("/storage/v1/object/public/", "/storage/v1/render/image/public/") + (u.includes("?") ? "&" : "?") + "width=1440&quality=85";
  return u;
};
const textFor = (t: Target, p: Post, base: string) => {
  const link = tagged(base, p, t.channel), cap = t.caption.trim();
  // Instagram and TikTok captions cannot carry working links: the caption itself says where to look
  if (!link || t.channel === "instagram" || t.channel === "tiktok" || cap.includes(link)) return cap;
  return cap + "\n\n" + link;
};

// ---------- Meta (Facebook page + Instagram) ----------
async function graph(path: string, params: Record<string, string> = {}, method = "POST") {
  const body = new URLSearchParams({ ...params, access_token: META.token });
  const url = `https://graph.facebook.com/${META.v}/${path}`;
  const r = method === "GET" ? await fetch(url + "?" + body) : await fetch(url, { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Meta: " + (j.error ? `${j.error.message}${j.error.code ? " (code " + j.error.code + ")" : ""}` : r.status));
  return j;
}
async function toFacebook(p: Post, t: Target, base: string) {
  if (!META.page || !META.token) throw new Error("WAIT: Facebook is not connected yet (META_PAGE_ID and META_PAGE_TOKEN).");
  const message = textFor(t, p, base), imgs = p.media.map((u) => photo(base, u)).filter(Boolean).slice(0, 10);
  let id: string;
  if (imgs.length === 1) id = (await graph(`${META.page}/photos`, { url: imgs[0], message, published: "true" })).post_id;
  else if (imgs.length > 1) {
    const ids: string[] = [];
    for (const u of imgs) ids.push((await graph(`${META.page}/photos`, { url: u, published: "false" })).id);
    id = (await graph(`${META.page}/feed`, { message, attached_media: JSON.stringify(ids.map((m) => ({ media_fbid: m }))) })).id;
  } else id = (await graph(`${META.page}/feed`, { message, ...(p.link_path ? { link: tagged(base, p, "facebook") } : {}) })).id;
  return { id, url: `https://www.facebook.com/${id}` };
}
async function igReady(id: string) {
  for (let i = 0; i < 10; i++) {
    const s = await graph(id, { fields: "status_code" }, "GET");
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error("Meta: Instagram could not process the photo (" + s.status_code + ")");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Meta: Instagram is still processing the photo; it will be retried");
}
async function toInstagram(p: Post, t: Target, base: string) {
  if (!META.ig || !META.token) throw new Error("WAIT: Instagram is not connected yet (META_IG_USER_ID and META_PAGE_TOKEN).");
  const caption = textFor(t, p, base), imgs = p.media.map((u) => photo(base, u)).filter(Boolean).slice(0, 10);
  if (!imgs.length) throw new Error("Instagram needs at least one photo.");
  let creation: string;
  if (imgs.length === 1) creation = (await graph(`${META.ig}/media`, { image_url: imgs[0], caption })).id;
  else {
    const kids: string[] = [];
    for (const u of imgs) kids.push((await graph(`${META.ig}/media`, { image_url: u, is_carousel_item: "true" })).id);
    for (const k of kids) await igReady(k);
    creation = (await graph(`${META.ig}/media`, { media_type: "CAROUSEL", children: kids.join(","), caption })).id;
  }
  await igReady(creation);
  const id = (await graph(`${META.ig}/media_publish`, { creation_id: creation })).id;
  const link = await graph(id, { fields: "permalink" }, "GET").catch(() => ({}));
  return { id, url: link.permalink || "" };
}

// ---------- Buffer (TikTok, LinkedIn, Pinterest) ----------
async function buffer(query: string, variables: Record<string, unknown> = {}) {
  const r = await fetch("https://api.buffer.com", { method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer " + BUFFER_KEY }, body: JSON.stringify({ query, variables }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.errors && j.errors.length)) throw new Error("Buffer: " + (j.errors ? j.errors.map((e: { message: string }) => e.message).join("; ") : r.status));
  return j.data;
}
let CHANNELS: { id: string; service: string; name: string; org: string }[] | null = null;
async function bufferChannels() {
  if (CHANNELS) return CHANNELS;
  const orgs = (await buffer("query { account { organizations { id name } } }")).account.organizations;
  const out: { id: string; service: string; name: string; org: string }[] = [];
  for (const o of orgs) {
    const ch = (await buffer("query Ch($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name displayName service } }", { o: o.id })).channels;
    for (const c of ch) out.push({ id: c.id, service: String(c.service).toLowerCase(), name: c.displayName || c.name, org: o.id });
  }
  return (CHANNELS = out);
}
async function toBuffer(p: Post, t: Target, base: string, cfg: { board: string }) {
  if (!BUFFER_KEY) throw new Error("WAIT: Buffer is not connected yet (BUFFER_API_KEY).");
  const ch = (await bufferChannels()).find((c) => c.service === t.channel);
  if (!ch) throw new Error(`WAIT: ${t.channel} is not connected in Buffer yet.`);
  const due = p.scheduled_at ? new Date(p.scheduled_at) : new Date();
  const later = due.getTime() > Date.now() + 3 * 60 * 1000;
  const imgs = p.media.map((u) => photo(base, u)).filter(Boolean).slice(0, t.channel === "linkedin" ? 9 : 10);
  const metadata: Record<string, unknown> = {};
  if (t.channel === "pinterest") metadata.pinterest = { title: p.title.replace(/^(Project|Design|Blog):\s*/i, "").slice(0, 100), url: tagged(base, p, "pinterest") || undefined, ...(cfg.board ? { boardServiceId: cfg.board } : {}) };
  if (t.channel === "tiktok") metadata.tiktok = { title: p.title.replace(/^(Project|Design|Blog):\s*/i, "").slice(0, 90) };
  const input: Record<string, unknown> = { channelId: ch.id, text: textFor(t, p, base), schedulingType: "automatic", mode: later ? "customScheduled" : "shareNow", source: "firmcop-admin",
    assets: imgs.map((url) => ({ image: { url } })), ...(later ? { dueAt: due.toISOString() } : {}), ...(Object.keys(metadata).length ? { metadata } : {}) };
  const d = await buffer(`mutation Make($i: CreatePostInput!) { createPost(input: $i) { __typename ... on PostActionSuccess { post { id status dueAt } } ... on MutationError { message } } }`, { i: input });
  const res = d.createPost;
  if (!res || !res.post) throw new Error("Buffer: " + ((res && res.message) || "the post was not accepted"));
  return { id: res.post.id as string };
}
async function bufferResult(id: string) {
  let d;
  try { d = await buffer("query One($i: PostInput!) { post(input: $i) { id status sentAt externalLink error { message } } }", { i: { id } }); }
  catch (_) { d = await buffer("query One($i: PostInput!) { post(input: $i) { id status sentAt externalLink } }", { i: { id } }); }
  return d.post as { status: string; sentAt?: string; externalLink?: string; error?: { message?: string } };
}

// ---------- the run ----------
const patch = (table: string, filter: string, body: Record<string, unknown>) => rest(`${table}?${filter}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body) });
async function finishPost(postId: string) {
  const ts: Target[] = await rest(`social_targets?select=status&post_id=eq.${postId}`);
  const live = ts.filter((t) => t.status !== "skipped" && t.status !== "draft");
  if (!live.length || live.some((t) => ["queued", "sending", "handed_off"].includes(t.status))) return;
  const ok = live.filter((t) => t.status === "published").length;
  await patch("social_posts", `id=eq.${postId}`, { status: ok === live.length ? "done" : ok ? "partial" : "failed" });
}
async function dispatch() {
  const cfg = await settings(), log: unknown[] = [];
  const queued: (Target & { post: Post })[] = await rest("social_targets?select=*,post:social_posts!inner(*)&status=eq.queued&post.status=eq.approved&order=updated_at.asc&limit=20");
  const touched = new Set<string>();
  for (const t of queued) {
    const p = t.post, dueNow = !p.scheduled_at || new Date(p.scheduled_at).getTime() <= Date.now() + 60 * 1000;
    if (!BUFFER_CH.includes(t.channel) && !dueNow) continue; // Meta posts go out at their time; Buffer keeps its own schedule
    const claim = await patch("social_targets", `id=eq.${t.id}&status=eq.queued`, { status: "sending", attempts: t.attempts + 1 });
    if (!claim.length) continue; // another run took it
    try {
      if (t.channel === "facebook" || t.channel === "instagram") {
        const r = t.channel === "facebook" ? await toFacebook(p, t, cfg.base) : await toInstagram(p, t, cfg.base);
        await patch("social_targets", `id=eq.${t.id}`, { status: "published", external_id: r.id, external_url: r.url || null, error: null, sent_at: new Date().toISOString() });
        log.push({ channel: t.channel, ok: true });
      } else {
        const r = await toBuffer(p, t, cfg.base, cfg);
        await patch("social_targets", `id=eq.${t.id}`, { status: "handed_off", external_id: r.id, error: null });
        log.push({ channel: t.channel, ok: true, buffer: r.id });
      }
    } catch (e) {
      const msg = String((e as Error).message || e);
      // not connected yet: put it back in the queue and say why, so it goes out once the account is linked
      if (msg.startsWith("WAIT: ")) await patch("social_targets", `id=eq.${t.id}`, { status: "queued", error: msg.slice(6), attempts: t.attempts });
      else await patch("social_targets", `id=eq.${t.id}`, { status: "failed", error: msg.slice(0, 500) });
      log.push({ channel: t.channel, ok: false, error: msg.slice(0, 200) });
    }
    touched.add(t.post_id);
  }
  // Buffer posts: record when they actually went out
  if (BUFFER_KEY) {
    const waiting: Target[] = await rest(`social_targets?select=*&status=eq.handed_off&updated_at=lt.${new Date(Date.now() - 3 * 60 * 1000).toISOString()}&limit=30`);
    for (const t of waiting) {
      try {
        const b = await bufferResult(t.external_id || "");
        if (b.status === "sent") await patch("social_targets", `id=eq.${t.id}`, { status: "published", external_url: b.externalLink || null, sent_at: b.sentAt || new Date().toISOString() });
        else if (b.status === "error") await patch("social_targets", `id=eq.${t.id}`, { status: "failed", error: "Buffer: " + ((b.error && b.error.message) || "publishing failed; see Buffer for details") });
        else await patch("social_targets", `id=eq.${t.id}`, { error: null }); // still scheduled: just mark as checked
        touched.add(t.post_id);
      } catch (e) { log.push({ channel: t.channel, ok: false, error: String((e as Error).message).slice(0, 200) }); }
    }
  }
  // a send that never reported back: never retried automatically, to avoid posting twice
  const stuck: Target[] = await rest(`social_targets?select=id,post_id&status=eq.sending&updated_at=lt.${new Date(Date.now() - 15 * 60 * 1000).toISOString()}`);
  for (const t of stuck) { await patch("social_targets", `id=eq.${t.id}`, { status: "failed", error: "No answer from the platform. Check the channel before retrying, so the post does not go out twice." }); touched.add(t.post_id); }
  for (const id of touched) await finishPost(id);
  return { ran: log.length, log };
}

// ---------- connecting Facebook and Instagram from admin ----------
// The admin pastes a user token from Meta's Graph API Explorer. With the app ID and secret saved, it is first
// swapped for a long-lived token, so the page token taken from it does not expire. Tokens never go back to the browser.
async function metaGet(path: string, token: string) {
  const r = await fetch(`https://graph.facebook.com/${META.v}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Meta: " + (j.error ? j.error.message : r.status));
  return j;
}
async function longLived(userToken: string) {
  const id = E("META_APP_ID"), secret = E("META_APP_SECRET");
  if (!id || !secret) return { token: userToken, long: false };
  const j = await metaGet(`oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(id)}&client_secret=${encodeURIComponent(secret)}&fb_exchange_token=${encodeURIComponent(userToken)}`, userToken).catch((e) => { throw new Error(String(e.message) + " (check the App ID and App Secret)"); });
  return { token: j.access_token as string, long: true };
}
// what posting needs; a token without these can list pages but cannot read or post to them
const META_NEED = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"], META_IG_NEED = ["instagram_basic", "instagram_content_publish"];
async function metaPages(userToken: string) {
  if (!userToken || userToken.length < 20) throw new Error("Paste the access token from Meta's Graph API Explorer.");
  const perms = await metaGet("me/permissions", userToken.trim()).catch(() => null);
  if (perms && Array.isArray(perms.data)) {
    const granted = perms.data.filter((x: { status: string }) => x.status === "granted").map((x: { permission: string }) => x.permission);
    const missing = META_NEED.filter((x) => !granted.includes(x));
    if (missing.length) throw new Error("This token is missing the permission" + (missing.length > 1 ? "s " : " ") + missing.join(", ") + ". In the Graph API Explorer, add " + (missing.length > 1 ? "them" : "it") + " under Permissions, click Generate Access Token again, allow the Page, then paste the new token.");
  }
  const u = await longLived(userToken.trim());
  const j = await metaGet("me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50", u.token);
  return { long: u.long, pages: (j.data || []) as { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } }[] };
}
async function tokenExpiry(token: string) {
  const id = E("META_APP_ID"), secret = E("META_APP_SECRET"); if (!id || !secret) return null;
  const d = await metaGet(`debug_token?input_token=${encodeURIComponent(token)}`, `${id}|${secret}`).catch(() => null);
  return d && d.data ? (d.data.expires_at ? new Date(d.data.expires_at * 1000).toISOString() : "never") : null;
}

async function status() {
  const cfg = await settings();
  const out: Record<string, unknown> = { base: cfg.base, pinterest_board: !!cfg.board };
  if (META.page && META.token) {
    try { const pg = await graph(META.page, { fields: "name,link" }, "GET"); out.facebook = { ok: true, name: pg.name, link: pg.link }; }
    catch (e) { const m = String((e as Error).message); out.facebook = { ok: false, error: /pages_read_engagement|code 10\)|code 200\)/.test(m) ? "The saved Facebook connection does not have permission to read and post on the Page. Reconnect it in Set up connections: in the Graph API Explorer tick pages_read_engagement and pages_manage_posts (and instagram_basic, instagram_content_publish for Instagram)." : /code 190\)|expired|Session has expired/i.test(m) ? "The Facebook connection has expired. Reconnect it in Set up connections (save the Meta app ID and secret first so it lasts)." : m }; }
  } else out.facebook = { ok: false, missing: ["META_PAGE_ID", "META_PAGE_TOKEN"].filter((n) => !E(n)) };
  if (META.ig && META.token) {
    try { const ig = await graph(META.ig, { fields: "username" }, "GET"); out.instagram = { ok: true, name: "@" + ig.username }; } catch (e) { out.instagram = { ok: false, error: String((e as Error).message) }; }
  } else out.instagram = { ok: false, missing: ["META_IG_USER_ID", "META_PAGE_TOKEN"].filter((n) => !E(n)) };
  if (BUFFER_KEY) {
    try { const ch = await bufferChannels(); out.buffer = { ok: true, channels: ch.map((c) => ({ service: c.service, name: c.name })) }; } catch (e) { out.buffer = { ok: false, error: String((e as Error).message) }; }
  } else out.buffer = { ok: false, missing: ["BUFFER_API_KEY"] };
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const system = await trusted(req.headers.get("x-media-secret"));
  if (!system && !(await isStaff(req.headers.get("authorization")))) return json({ error: "Only Firmcop staff can use this" }, 403);
  let body: Record<string, unknown> = {}; try { body = await req.json(); } catch (_) { /* empty */ }
  await loadKeys();
  try {
    if (body.action === "status") {
      const s = await status();
      if (META.token) (s as Record<string, unknown>).meta_token_expires = await tokenExpiry(META.token);
      return json(s);
    }
    if (body.action === "meta_pages" || body.action === "meta_save") {
      if (system || !(await isAdmin(req.headers.get("authorization")))) return json({ error: "Only an admin can connect accounts" }, 403);
      const r = await metaPages(String(body.user_token || ""));
      if (body.action === "meta_pages") return json({ long: r.long, pages: r.pages.map((p) => ({ id: p.id, name: p.name, instagram: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username || "" } : null })) });
      const page = r.pages.find((p) => p.id === String(body.page_id || ""));
      if (!page) throw new Error("That page was not in the list for this token.");
      await store("META_PAGE_ID", page.id); await store("META_PAGE_TOKEN", page.access_token);
      await store("META_IG_USER_ID", page.instagram_business_account ? page.instagram_business_account.id : "");
      await loadKeys();
      return json({ saved: true, page: page.name, instagram: page.instagram_business_account ? page.instagram_business_account.username || page.instagram_business_account.id : null, long: r.long, expires: await tokenExpiry(page.access_token) });
    }
    if (body.action === "dispatch" || !body.action) return json(await dispatch());
    return json({ error: "Unknown action" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
