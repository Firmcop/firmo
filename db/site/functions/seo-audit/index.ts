// seo-audit: the SEO agent's site audit. Opens every page in the live site's sitemap (up to 200) and records what search
// engines would trip over. Woken weekly by cron (seo_audit_kick, with the shared vault secret) or by staff (Admin › SEO › Run audit now).
// Results go to public.seo_audit_runs; the admin shows the latest run and the dashboard flags important problems.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const svc = { apikey: SRK, Authorization: "Bearer " + SRK, "content-type": "application/json" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-media-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
const rpcBool = (fn: string, body: unknown, auth?: string) => fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: auth ? { apikey: SRK, Authorization: auth, "content-type": "application/json" } : svc, body: JSON.stringify(body) })
  .then((r) => r.ok ? r.json() : false).catch(() => false);
const rest = async (p: string, init: RequestInit = {}) => { const r = await fetch(`${URL_}/rest/v1/${p}`, { ...init, headers: { ...svc, ...(init.headers || {}) } }); const t = await r.text(); if (!r.ok) throw new Error(t.slice(0, 200)); return t ? JSON.parse(t) : null; };

type Issue = { sev: "high" | "med" | "low"; what: string; url: string; fix: string };
const PRIVATE = /^\/(admin|portal|my-builds|invoice|unsubscribe|api)\b/;   // pages meant to stay out of search
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const meta = (h: string, name: string) => { const m = h.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, "i")); const c = m && m[0].match(/content=["']([^"']*)["']/i); return c ? decode(c[1]) : null; };

async function audit(base: string, publicBase: string) {
  const preview = (() => { try { return new URL(base).host !== new URL(publicBase).host; } catch { return true; } })();
  const issues: Issue[] = [], notes: string[] = [], add = (sev: Issue["sev"], what: string, url: string, fix: string) => issues.push({ sev, what, url, fix });
  const sm = await fetch(base + "/sitemap.xml");
  if (!sm.ok) throw new Error("The sitemap could not be opened (" + sm.status + ")");
  const xml = await sm.text();
  const urls = [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decode(m[1])))].slice(0, 200);
  // the sitemap may list the public domain while the site still runs elsewhere: check the pages where they live now
  const local = (u: string) => { try { const x = new URL(u); return base + x.pathname + x.search; } catch { return u; } };
  const pages: { url: string; path: string; status: number; title: string; desc: string; links: string[] }[] = [];
  const queue = urls.slice(); let siteNoindex = false;
  async function one(u: string) {
    const url = local(u), path = new URL(url).pathname;
    try {
      const r = await fetch(url, { redirect: "manual", headers: { "user-agent": "FirmcopSiteAudit/1.0 (+https://firmcop.com)" } });
      if (r.status >= 300 && r.status < 400) { add("med", "Sitemap lists a page that redirects", path, "List the final address in the sitemap, not one that redirects"); return; }
      if (r.status >= 400) { add("high", `Page does not open (${r.status})`, path, "Fix the page or take it out of the sitemap"); return; }
      if (/noindex/i.test(r.headers.get("x-robots-tag") || "")) siteNoindex = true;
      const h = await r.text();
      const title = decode((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ""), desc = meta(h, "description") || "";
      const body = h.replace(/<head[\s\S]*?<\/head>|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, " ");
      const h1 = (body.match(/<h1\b/gi) || []).length, words = decode(body.replace(/<[^>]+>/g, " ")).split(" ").filter((w) => /\w/.test(w)).length;
      const canon = (h.match(/<link[^>]+rel=["']canonical["'][^>]*>/i) || [""])[0].match(/href=["']([^"']+)["']/i);
      const robots = meta(h, "robots") || "";
      const imgs = [...body.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]), noAlt = imgs.filter((t) => !/\balt=["'][^"']+["']/i.test(t) && !/aria-hidden|role=["']presentation/i.test(t)).length;
      if (!title) add("high", "No page title", path, "Every page needs a title for the search result");
      else if (title.length > 65) add("low", `Title too long (${title.length} characters)`, path, "Keep it under about 60 characters so Google shows all of it");
      else if (title.length < 20) add("low", "Title very short", path, "Say what the page offers and where, e.g. the product and Kenya");
      if (!desc) add("med", "No meta description", path, "Write a 120 to 160 character summary that makes people click");
      else if (desc.length > 170) add("low", `Description too long (${desc.length})`, path, "Keep it under 160 characters");
      if (!h1 && !/<\/h1>/i.test(h)) add("med", "No main heading (H1)", path, "Give the page one clear main heading");
      else if (h1 > 1) add("low", `${h1} main headings (H1)`, path, "Use one H1; make the others H2");
      if (!canon) add("low", "No canonical link", path, "Add a canonical link so search engines know the main address");
      if (!meta(h, "og:image")) add("low", "No share image", path, "Add an og:image so links shared on WhatsApp and Facebook show a picture");
      if (/noindex/i.test(robots)) siteNoindex = siteNoindex || preview;
      if (/noindex/i.test(robots) && !preview) add("high", "Page hidden from search (noindex)", path, "Remove noindex if this page should appear in Google");
      if (noAlt) add("low", `${noAlt} image${noAlt === 1 ? "" : "s"} without a description (alt)`, path, "Describe each photo; it helps Google Images and screen readers");
      if (words < 40 && /class=["']skel/.test(body)) add("med", "Text appears only after scripts run", path, "Search engines first see an empty page: have the main text in the page itself");
      else if (words < 120 && !/^\/(quote|contact|unsubscribe)/.test(path)) add("low", `Short page (${words} words)`, path, "Add a few useful paragraphs: what it is, sizes, uses, how to order");
      const links = [...h.replace(/<script[\s\S]*?<\/script>/gi, " ").matchAll(/<a\b[^>]*href=["']([^"'#$]+)["']/gi)].map((m) => m[1]).filter((x) => x.startsWith("/") && !x.startsWith("//") && !PRIVATE.test(x)).map((x) => x.split("?")[0]);
      pages.push({ url, path, status: r.status, title, desc, links: [...new Set(links)] });
    } catch (e) { add("high", "Page could not be opened", path, String((e as Error).message).slice(0, 120)); }
  }
  // a few at a time, so the site is not hammered
  const workers = Array.from({ length: 5 }, async () => { while (queue.length) await one(queue.shift()!); });
  await Promise.all(workers);
  // duplicates across pages
  const dup = (key: "title" | "desc", label: string) => { const by: Record<string, string[]> = {}; pages.forEach((p) => { if (p[key]) (by[p[key]] = by[p[key]] || []).push(p.path); });
    Object.entries(by).filter(([, l]) => l.length > 1).forEach(([v, l]) => add("med", `Same ${label} on ${l.length} pages`, l.slice(0, 4).join(", ") + (l.length > 4 ? "…" : ""), `Give each page its own ${label}: "${v.slice(0, 70)}"`)); };
  dup("title", "title"); dup("desc", "description");
  // internal links to pages that do not exist
  const known = new Set(pages.map((p) => p.path)), seen = new Map<string, string>();
  pages.forEach((p) => p.links.forEach((l) => { if (!known.has(l) && !seen.has(l)) seen.set(l, p.path); }));
  const toCheck = [...seen.entries()].slice(0, 80);
  await Promise.all(Array.from({ length: 5 }, async () => { while (toCheck.length) { const [l, from] = toCheck.shift()!;
    try { const r = await fetch(base + l, { method: "GET", redirect: "follow" }); if (r.status >= 400) add("high", `Broken link (${r.status})`, from, `The link to ${l} leads nowhere: fix or remove it`); await r.body?.cancel(); } catch { /* network blip */ } } }));
  if (siteNoindex) notes.push(`Search engines are told not to index ${new URL(base).host}. That is expected while the site runs at its preview address; it changes when ${new URL(publicBase).host} points to the new site.`);
  if (urls.length >= 200) notes.push("Only the first 200 pages in the sitemap were checked.");
  return { pages: pages.length, issues, notes };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const secret = req.headers.get("x-media-secret") || "", auth = req.headers.get("authorization");
  const system = secret.length >= 20 && (await rpcBool("media_secret_ok", { _s: secret })) === true;
  const staff = !system && auth ? (await rpcBool("ds_is_staff", {}, auth)) === true : false;
  if (!system && !staff) return json({ error: "Only Firmcop staff can use this" }, 403);
  const set = await rest("site_settings?select=key,value&key=in.(email_site_url,seo_site_url)").catch(() => []);
  const S = Object.fromEntries(set.map((r: { key: string; value: string }) => [r.key, r.value]));
  const base = String(S.email_site_url || S.seo_site_url || "https://firmcop2-studio.vercel.app").replace(/\/+$/, ""), publicBase = String(S.seo_site_url || base).replace(/\/+$/, "");
  const run = (await rest("seo_audit_runs", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ base_url: base }) }))[0];
  const work = (async () => {
    try {
      const r = await audit(base, publicBase), c = (s: string) => r.issues.filter((i) => i.sev === s).length;
      const order = { high: 0, med: 1, low: 2 }; r.issues.sort((a, b) => order[a.sev] - order[b.sev]);
      await rest(`seo_audit_runs?id=eq.${run.id}`, { method: "PATCH", body: JSON.stringify({ finished_at: new Date().toISOString(), pages: r.pages, high: c("high"), med: c("med"), low: c("low"), issues: r.issues.slice(0, 500), notes: r.notes }) });
    } catch (e) { await rest(`seo_audit_runs?id=eq.${run.id}`, { method: "PATCH", body: JSON.stringify({ finished_at: new Date().toISOString(), error: String((e as Error).message).slice(0, 300) }) }).catch(() => {}); }
  })();
  // answer straight away; the audit carries on in the background
  // @ts-ignore EdgeRuntime is provided by Supabase
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
  return json({ started: true, id: run.id });
});
