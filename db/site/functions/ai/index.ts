// ai: Firmcop's own AI service. Every AI feature in the admin calls this one function, so the AI provider,
// model, monthly limit and usage log live in one place.
// Provider: whichever key is set in Supabase (Edge Functions > Secrets), or the one named in site setting ai_provider:
//   GEMINI_API_KEY (Google AI Studio)  ·  ANTHROPIC_API_KEY (Claude)  ·  OPENAI_API_KEY  ·  AI_API_KEY (OpenRouter)
// Tasks: status, test, blog_draft, invest_description, product_description, social_caption, work_writeup, job_posting, job_grade, seo_fixes,
//   photo_read (looks at up to 8 photos of a design or project: what each shows, which is the best cover, a draft write-up).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const env = (...names: string[]) => { for (const n of names) { const v = (Deno.env.get(n) || "").trim(); if (v) return v; } return ""; };
const KEYS: Record<string, string> = {
  gemini: env("GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_AI_API_KEY", "GOOGLE_GEMINI_API_KEY", "GEMINI_KEY", "GOOGLE_AI_STUDIO_KEY"),
  anthropic: env("ANTHROPIC_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_KEY"),
  openai: env("OPENAI_API_KEY", "OPENAI_KEY"),
  openrouter: env("AI_API_KEY", "OPENROUTER_API_KEY", "OPENROUTER_KEY"),
};
// a key pasted under an unexpected name: guess the service from the key itself
if (!Object.values(KEYS).some(Boolean)) {
  for (const [n, v] of Object.entries(Deno.env.toObject())) {
    if (/^SUPABASE_|^SB_|^DENO_|^PATH$|^HOME$/.test(n) || !v) continue;
    const t = v.trim().replace(/^["']|["']$/g, "");
    if (/gemini|google/i.test(n) && t.length > 20) KEYS.gemini = KEYS.gemini || t;
    else if (/anthropic|claude/i.test(n) && t.length > 20) KEYS.anthropic = KEYS.anthropic || t;
    else if (/openrouter/i.test(n) && t.length > 20) KEYS.openrouter = KEYS.openrouter || t;
    else if (/openai|chatgpt|gpt/i.test(n) && t.length > 20) KEYS.openai = KEYS.openai || t;
    else if (/^AIza[\w-]{30,}$/.test(t)) KEYS.gemini = KEYS.gemini || t;
    else if (/^sk-ant-/.test(t)) KEYS.anthropic = KEYS.anthropic || t;
    else if (/^sk-or-/.test(t)) KEYS.openrouter = KEYS.openrouter || t;
    else if (/^sk-(proj-)?[\w-]{20,}$/.test(t)) KEYS.openai = KEYS.openai || t;
  }
}
// names (never values) of the secrets this project has, to help when a key is not picked up
const SECRET_NAMES = Object.keys(Deno.env.toObject()).filter((n) => !/^SUPABASE_|^SB_|^DENO_|^(PATH|HOME|HOSTNAME|PWD|LANG|TZ|NO_COLOR|EDGE_RUNTIME.*|VERBOSE|WORKER_.*)$/.test(n)).sort();
const DEFAULT_MODEL: Record<string, string> = { gemini: "gemini-2.5-flash", anthropic: "claude-sonnet-5-5", openai: "gpt-4.1-mini", openrouter: "google/gemini-2.5-flash" };
const CHAT_URL: Record<string, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  openrouter: Deno.env.get("AI_GATEWAY_URL") || "https://openrouter.ai/api/v1/chat/completions",
};
const KEY_NAME: Record<string, string> = { gemini: "GEMINI_API_KEY", anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", openrouter: "AI_API_KEY" };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const svc = { apikey: SRK, Authorization: "Bearer " + SRK };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...svc, "content-type": "application/json", ...(init.headers || {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(`${path}: ${r.status} ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
}
// internal checks from the database (pg_net) carry the same vault secret the photo optimiser uses
async function trusted(secret: string | null) {
  if (!secret || secret.length < 20) return false;
  return (await fetch(`${URL_}/rest/v1/rpc/media_secret_ok`, { method: "POST", headers: { ...svc, "content-type": "application/json" }, body: JSON.stringify({ _s: secret }) }).then((r) => r.ok ? r.json() : false).catch(() => false)) === true;
}
async function staffUser(auth: string | null): Promise<string | null> {
  if (!auth) return null;
  const ok = await fetch(`${URL_}/rest/v1/rpc/ds_is_staff`, { method: "POST", headers: { apikey: SRK, Authorization: auth, "content-type": "application/json" }, body: "{}" }).then((r) => r.ok ? r.json() : false).catch(() => false);
  if (ok !== true) return null;
  const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SRK, Authorization: auth } }).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
  return (u && u.id) || "staff";
}
async function config() {
  const rows = await rest("site_settings?select=key,value&key=in.(ai_provider,ai_model,ai_monthly_cap)").catch(() => []);
  const s = Object.fromEntries(rows.map((r: { key: string; value: string }) => [r.key, r.value]));
  const want = String(s.ai_provider || "auto").toLowerCase();
  const provider = want !== "auto" && KEYS[want] ? want : (["gemini", "anthropic", "openai", "openrouter"].find((p) => KEYS[p]) || "");
  return { provider, wanted: want, model: (s.ai_model || "").trim() || (provider ? DEFAULT_MODEL[provider] : ""), cap: Number(s.ai_monthly_cap) || 300 };
}
async function usedThisMonth() {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const r = await fetch(`${URL_}/rest/v1/ai_usage?select=id&ok=eq.true&at=gte.${start.toISOString()}`, { headers: { ...svc, Prefer: "count=exact", Range: "0-0" } });
  return Number((r.headers.get("content-range") || "").split("/")[1]) || 0;
}
const tidy = (h: string) => String(h || "").replace(/<(?!\/?(p|h2|h3|ul|ol|li|strong|em|a|blockquote|table|thead|tbody|tr|th|td|br)\b)[^>]*>/gi, "").replace(/\son\w+="[^"]*"/gi, "").replace(/href="javascript:[^"]*"/gi, 'href="#"');

// models this key can use (OpenAI-style list), newest first; used to recover when a default model is retired
async function listModels(p: string): Promise<string[]> {
  const base = p === "gemini" ? "https://generativelanguage.googleapis.com/v1beta/openai/models" : p === "openai" ? "https://api.openai.com/v1/models" : p === "openrouter" ? "https://openrouter.ai/api/v1/models" : "https://api.anthropic.com/v1/models";
  const headers: Record<string, string> = p === "anthropic" ? { "x-api-key": KEYS[p], "anthropic-version": "2023-06-01" } : { Authorization: "Bearer " + KEYS[p] };
  const r = await fetch(base, { headers }); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(friendly(r.status, (Array.isArray(j) ? j[0]?.error?.message : j.error?.message) || ""));
  return ((j.data || j.models || []) as Array<{ id?: string; name?: string }>).map((m) => String(m.id || m.name || "").replace(/^models\//, "")).filter(Boolean);
}
function bestModel(p: string, ids: string[]) {
  const num = (id: string) => (id.match(/(\d+(?:\.\d+)?)/) || [])[1] ? Number((id.match(/(\d+(?:\.\d+)?)/) || [])[1]) : 0;
  const pick = (re: RegExp) => ids.filter((id) => re.test(id) && !/(image|tts|audio|live|embedding|vision|thinking-exp|lite)/i.test(id)).sort((a, b) => num(b) - num(a) || a.length - b.length)[0];
  if (p === "gemini") return pick(/^gemini-[\d.]+-flash$/) || pick(/^gemini-[\d.]+-flash/) || pick(/^gemini-[\d.]+-pro/) || "";
  if (p === "anthropic") return pick(/sonnet/) || ids[0] || "";
  if (p === "openai") return pick(/^gpt-[\d.]+-mini$/) || pick(/^gpt-/) || "";
  return pick(/gemini.*flash/) || ids[0] || "";
}
// one call to the chosen provider; if the model has been retired, pick the newest suitable one, remember it, retry once
type Img = { mime: string; data: string };
async function ask(cfg: { provider: string; model: string }, system: string, user: string, maxTokens = 6000, images: Img[] = []): Promise<{ text: string; inT?: number; outT?: number; model?: string }> {
  try { const r = await ask1(cfg, system, user, maxTokens, images); return { ...r, model: cfg.model }; }
  catch (e) {
    if (!/model was not found/.test(String((e as Error).message))) throw e;
    const m = bestModel(cfg.provider, await listModels(cfg.provider)); if (!m || m === cfg.model) throw e;
    await rest("site_settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "ai_model", value: m, updated_at: new Date().toISOString() }) }).catch(() => {});
    const r = await ask1({ ...cfg, model: m }, system, user, maxTokens, images); return { ...r, model: m };
  }
}
async function ask1(cfg: { provider: string; model: string }, system: string, user: string, maxTokens = 6000, images: Img[] = []) {
  const p = cfg.provider, key = KEYS[p];
  // photos go with the question: each provider has its own way of attaching them
  const userA = images.length ? [...images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.mime, data: im.data } })), { type: "text", text: user }] : user;
  const userO = images.length ? [...images.map((im) => ({ type: "image_url", image_url: { url: `data:${im.mime};base64,${im.data}` } })), { type: "text", text: user }] : user;
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: userA }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(friendly(r.status, j.error && j.error.message));
    return { text: (j.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join(""), inT: j.usage?.input_tokens, outT: j.usage?.output_tokens };
  }
  const headers: Record<string, string> = { Authorization: "Bearer " + key, "content-type": "application/json" };
  if (p === "openrouter") { headers["HTTP-Referer"] = "https://firmcop.com"; headers["X-Title"] = "Firmcop admin"; }
  const r = await fetch(CHAT_URL[p], { method: "POST", headers, body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens + (p === "gemini" ? 4000 : 0), ...(p === "gemini" ? { reasoning_effort: "low" } : {}), response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: userO }] }) });
  const j = await r.json().catch(() => ({}));
  const err = Array.isArray(j) ? j[0]?.error?.message : j.error?.message;
  if (!r.ok) throw new Error(friendly(r.status, err));
  return { text: String(j.choices?.[0]?.message?.content || ""), inT: j.usage?.prompt_tokens, outT: j.usage?.completion_tokens };
}
function friendly(status: number, msg?: string) {
  if (status === 401 || status === 403) return "The AI key was refused. Check the key in Supabase (Edge Functions > Secrets).";
  if (status === 429) return "The AI service is busy or the free limit is reached" + (msg ? " (" + String(msg).slice(0, 220) + ")" : "") + ". Try again in a minute.";
  if (status === 402) return "The AI account needs billing or credit" + (msg ? " (" + String(msg).slice(0, 220) + ")" : "") + ".";
  if (status === 404) return "The AI model was not found" + (msg ? " (" + String(msg).slice(0, 160) + ")" : "") + ". Clear the model name in Admin › AI helper to use the default.";
  return "AI service error " + status + (msg ? ": " + String(msg).slice(0, 200) : "");
}
const parseJSON = (t: string) => { const m = String(t).replace(/```(?:json)?/g, "").match(/\{[\s\S]*\}/); if (!m) throw new Error("The AI reply could not be read (" + (String(t).trim() ? "no JSON in: " + String(t).slice(0, 80) : "empty reply") + "). Try again."); return JSON.parse(m[0]); };

async function catalogue() {
  const prods = await rest("catalog_products?select=slug,name,kind,summary,price_mode,base_price,unit,lead_time_weeks,category:catalog_categories(name)&published=eq.true&order=name.asc&limit=400");
  const works = await rest("works?select=slug,title,type,location,brief&published=eq.true&limit=60").catch(() => []);
  const list = prods.map((x: Record<string, any>) => `- ${x.name} [${x.slug}] (${x.category ? x.category.name : x.kind})${x.price_mode !== "quote" && Number(x.base_price) > 0 ? `: from KES ${Math.round(Number(x.base_price)).toLocaleString("en-GB")}${x.unit ? " per " + x.unit : ""}` : ": price on quote"}${x.lead_time_weeks ? `, about ${x.lead_time_weeks} weeks` : ""}${x.summary ? ". " + String(x.summary).slice(0, 140) : ""}`).join("\n");
  const projects = works.map((w: Record<string, any>) => `- ${w.title} [${w.slug}]${w.type ? " (" + w.type + ")" : ""}${w.location ? ", " + w.location : ""}${w.brief ? ": " + String(w.brief).slice(0, 140) : ""}`).join("\n");
  return { prods, list, projects };
}
// a photo for the AI to look at: only our own storage (shrunk to 768 px) or the stock-photo hosts the site uses; at most 4 MB
async function aiPhoto(u: string): Promise<Img | null> {
  let url: URL; try { url = new URL(u); } catch (_) { return null; }
  const own = url.origin === new URL(URL_).origin, m = url.pathname.match(/^\/storage\/v1\/(?:object|render\/image)\/public\/(.+)$/);
  let src = "";
  if (own && m) src = `${URL_}/storage/v1/render/image/public/${m[1]}?width=768&quality=70`;
  else if (url.protocol === "https:" && /^(images\.unsplash\.com|drive\.google\.com|lh3\.googleusercontent\.com)$/.test(url.hostname)) src = url.href;
  else return null;
  const r = await fetch(src, { redirect: "follow" }); if (!r.ok) return null;
  const mime = (r.headers.get("content-type") || "").split(";")[0].trim(); if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
  const buf = await r.arrayBuffer(); if (buf.byteLength > 4e6) return null;
  return { mime, data: b64(buf) };
}
const VOICE = "Write for Kenyan buyers and investors: plain, warm, practical British English. Short paragraphs. No hype, no filler, no emojis. Never invent a Firmcop price, client, project, statistic, law, fee, return or date. Where a fact is needed that you are not given, write a sensible placeholder and mark it [CHECK: what to verify].";

const TASKS: Record<string, (body: Record<string, any>) => Promise<{ system: string; user: string; max?: number; images?: Img[]; finish: (o: any) => Promise<unknown> | unknown }>> = {
  test: async () => ({ system: "Reply with JSON only.", user: 'Reply with {"ok": true, "hello": "a one-line greeting for the Firmcop team in Nairobi"}', max: 600, finish: (o) => o }),
  blog_draft: async (b) => {
    const id = String(b.post_id || b.id || ""); if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Which post?");
    const p = (await rest(`blog_posts?select=*&id=eq.${id}`))[0]; if (!p) throw new Error("That post is gone");
    const c = await catalogue(); const cat = p.category ? (await rest(`blog_categories?select=name&slug=eq.${encodeURIComponent(p.category)}`))[0] : null;
    return {
      system: `You write first drafts of blog posts for Firmcop, a modular building company in Nairobi, Kenya (container homes and offices, A-frame houses, cabins, steel structures, water tanks). Staff edit and fact-check every draft before it is published.
${VOICE}
- Answer the search phrase fully and early: the first paragraph says what the reader will learn and gives the short answer.
- 1,200 to 1,800 words under 4 to 7 <h2> headings (<h3> sparingly). Use a <table> when comparing options or prices. Include a short FAQ with 3 to 5 questions as <h3> items.
- Prices: only Firmcop prices from the product list below, written as "from KES …".
- Link 2 to 5 relevant products in the text: <a href="/designs/SLUG"> for buildings and designs, <a href="/atelier/SLUG"> for other items, only slugs from the list. You may link /3d-studio and /projects/SLUG.
- End with a short section inviting the reader to design it in the 3D Studio or ask Firmcop for a quote.
- HTML only with p, h2, h3, ul, ol, li, strong, em, a, blockquote, table, thead, tbody, tr, th, td. No h1, images, styles or classes.

Firmcop products (name [slug] (category): price):
${c.list}

Firmcop projects (title [slug]):
${c.projects || "(none listed)"}`,
      user: `Title: ${p.title}\nCategory: ${cat ? cat.name : p.category || ""}\nSearch phrase: ${p.search_phrase || "(none: infer it from the title)"}\nBrief from the team: ${p.brief || "(none)"}
${p.body_html && String(p.body_html).length > 200 ? `Existing text to improve and expand (keep what is correct, remove anything that looks invented, mark doubtful facts with [CHECK: ...]):\n${String(p.body_html).slice(0, 12000)}` : ""}

Reply with one JSON object and nothing else:
{"body_html": "...", "excerpt": "one or two sentences for the blog list", "seo_title": "up to 60 characters", "seo_description": "120 to 160 characters with the search phrase", "related_products": ["slug"], "checks": ["each fact the editor must verify"]}`,
      max: 8000,
      finish: async (o) => {
        const slugs = new Set(c.prods.map((x: { slug: string }) => x.slug));
        const res = { body_html: tidy(o.body_html), excerpt: String(o.excerpt || "").slice(0, 300), seo_title: String(o.seo_title || "").slice(0, 70), seo_description: String(o.seo_description || "").slice(0, 170),
          related_products: (o.related_products || []).filter((s: string) => slugs.has(s)).slice(0, 6), checks: (o.checks || []).slice(0, 30) };
        await rest(`blog_posts?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ai: { at: new Date().toISOString(), checks: res.checks } }) });
        return res;
      },
    };
  },
  invest_description: async (b) => {
    const id = String(b.id || ""); if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Which model?");
    const o = (await rest(`investment_opportunities?select=*&id=eq.${id}`))[0]; if (!o) throw new Error("That model is gone");
    const work = o.work_slug ? (await rest(`works?select=title,location,type,brief,story,area_m2,weeks,outcome&slug=eq.${encodeURIComponent(o.work_slug)}`))[0] : null;
    const prod = o.product_slug ? (await rest(`catalog_products?select=name,summary,description,base_price,features,specs&slug=eq.${encodeURIComponent(o.product_slug)}`))[0] : null;
    const facts = { name: o.name, stage: o.stage, sector: o.sector, unit_type: o.unit_type, place: o.place, county: o.county, size_m2: o.size_m2, bedrooms: o.bedrooms, bathrooms: o.bathrooms, units: o.units, price_per_unit_kes: o.price, deposit_pct: o.deposit_pct,
      payment_plan: o.payment_plan, projected_yield: o.yield_lo ? `${o.yield_lo}-${o.yield_hi}%` : null, nightly_rate_kes: o.rent_night, monthly_rent_kes: o.rent_month, occupancy_pct: o.occupancy_pct, management_fee_pct: o.mgmt_fee_pct, operator: o.operator, income_split: o.split, ownership: o.own_terms,
      completion: o.completion_date, handover: o.handover, existing_notes: o.story, based_on_build: work, based_on_plan: prod };
    return {
      system: `You write investment listings for Firmcop, a modular building company in Nairobi, Kenya. Each listing is a building model investors can buy units in (off-plan, building, ready, or completed and earning). Staff check every figure before publishing.
${VOICE}
Use only the facts given. Returns are projections, never promises: say "projected" and never "guaranteed". Do not give financial or legal advice.`,
      user: `Facts about this model (JSON):\n${JSON.stringify(facts)}\n\nReply with one JSON object and nothing else:
{"summary": "one or two sentences for the card, under 200 characters", "story": "4 to 6 short paragraphs of plain text separated by blank lines: the place, the unit, who it is for (guests or tenants), how it is managed and how income works, the stage and what happens next", "highlights": ["4 to 6 short highlights, each under 60 characters"]}`,
      max: 2500,
      finish: (r) => ({ summary: String(r.summary || "").slice(0, 220), story: String(r.story || "").slice(0, 5000), highlights: (r.highlights || []).map((x: string) => String(x).slice(0, 80)).slice(0, 8) }),
    };
  },
  social_caption: async (b) => {
    const id = String(b.post_id || ""); if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Which post?");
    const p = (await rest(`social_posts?select=*&id=eq.${id}`))[0]; if (!p) throw new Error("That post is gone");
    const want = (Array.isArray(b.channels) && b.channels.length ? b.channels : ["facebook", "instagram", "tiktok", "linkedin", "pinterest"]).filter((c: string) => ["facebook", "instagram", "tiktok", "linkedin", "pinterest"].includes(c));
    let facts: Record<string, unknown> = { title: p.title, notes: p.notes };
    if (p.source_kind === "project" && p.source_slug) {
      const w = (await rest(`works?select=title,type,location,brief,story,outcome,area_m2,weeks&slug=eq.${encodeURIComponent(p.source_slug)}`))[0];
      if (w) facts = { kind: /concept/i.test(w.title) ? "concept design shown as 3D renders, not built yet" : "completed Firmcop build; the photos are real", ...w, notes: p.notes };
    } else if (p.source_kind === "design" && p.source_slug) {
      const d = (await rest(`catalog_products?select=name,summary,description,features,category:catalog_categories(name)&slug=eq.${encodeURIComponent(p.source_slug)}`))[0];
      if (d) facts = { kind: "design from the Firmcop catalogue; the images are 3D renders or illustrations, not photos of a finished build", ...d, notes: p.notes };
    } else if (p.source_kind === "blog" && p.source_slug) {
      const a = (await rest(`blog_posts?select=title,excerpt&slug=eq.${encodeURIComponent(p.source_slug)}`).catch(() => []))[0];
      if (a) facts = { kind: "blog article on the Firmcop website", ...a, notes: p.notes };
    }
    return {
      system: `You write social media captions for Firmcop, a modular building company with a fabrication yard in Utawala, Nairobi, Kenya. Staff read and edit every caption before it is posted.
${VOICE}
- Use only the facts given. Never mention a price, a delivery time, a client's name or a location that is not in the facts.
- If the images are 3D renders or illustrations, say so plainly (for example "3D render of the design"); never describe them as a finished build.
- End with one clear next step: get a quote, or message on WhatsApp.
- facebook: 2 to 4 short sentences; the link is added automatically, do not write a URL.
- instagram: a strong first line, 2 to 4 short sentences, then "Link in bio to get a quote." then 5 to 8 relevant hashtags on the last line.
- tiktok: one or two punchy lines plus 3 to 5 hashtags; no URL.
- linkedin: 3 to 5 sentences for businesses and project managers (site offices, camps, commercial use where it fits); no hashtags beyond 3; no URL.
- pinterest: one descriptive sentence under 200 characters with key words a buyer would search; no hashtags, no URL.
- Kenyan context hashtags such as #Kenya #Nairobi #ContainerHomesKenya #ModularBuildings only where they fit.`,
      user: `Facts (JSON):\n${JSON.stringify(facts)}\n\nWrite captions for: ${want.join(", ")}.\nReply with one JSON object and nothing else, with exactly those keys, each a string.`,
      max: 1800,
      finish: (o) => Object.fromEntries(want.map((c: string) => [c, String(o[c] || "").replace(/https?:\/\/\S+/g, "").trim().slice(0, c === "pinterest" ? 480 : 2000)])),
    };
  },
  work_writeup: async (b) => {
    const notes = String(b.notes || "").trim().slice(0, 3000); if (notes.length < 10) throw new Error("Write a few notes first");
    const facts = { notes, built_as: String(b.type || ""), town_or_county: String(b.location || "").slice(0, 80), status: b.concept ? "concept: renders or illustrations, not built yet" : "finished Firmcop build with real photos",
      build_time_weeks: String(b.weeks || "") || null, floor_area_m2: String(b.area_m2 || "") || null, based_on_design: String(b.design || "") || null, photo_count: Number(b.photos) || 0 };
    return {
      system: `You turn site notes into a project write-up for the Firmcop website (modular buildings, Nairobi, Kenya). Staff check it before it is published.
${VOICE}
- Use only the facts given. Do not add sizes, materials, dates, durations, client names, prices or results that are not in the facts. If something useful is missing, leave it out rather than mark it.
- Never name or describe a private client beyond what the notes say (\"a client in Nakuru\" is fine).
- If the status is a concept, say plainly that it is a concept and has not been built.
- title: under 60 characters, what it is and where, e.g. \"20 ft Container Office, Nyahururu\". No \"Concept\" in the title.
- brief: one or two sentences on what the client needed.
- story: two or three short paragraphs separated by a blank line: what we built, the main features, and how it came together (yard fabrication, delivery, installation) only where the notes support it.`,
      user: `Facts (JSON):\n${JSON.stringify(facts)}\n\nReply with one JSON object and nothing else: {"title": "...", "brief": "...", "story": "..."}`,
      max: 1500,
      finish: (o) => ({ title: String(o.title || "").replace(/\s*·?\s*concept\s*$/i, "").slice(0, 90), brief: String(o.brief || "").slice(0, 400), story: String(o.story || "").slice(0, 3000) }),
    };
  },
  // SEO › Checks › AI suggestions: a search title and description for each page the audit flagged. Staff review every one before it is saved.
  seo_fixes: async (b) => {
    const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 10).map((x: Record<string, any>) => ({
      key: clip(x.key, 60), page: clip(x.path, 200), problems: (Array.isArray(x.problems) ? x.problems : []).slice(0, 6).map((p: unknown) => clip(p, 120)),
      current_title: clip(x.title, 200), current_description: clip(x.description, 400), main_heading: clip(x.h1, 160), kind_of_page: clip(x.kind, 60),
      facts: clip(x.facts, 1500),
      // real Google searches this page appears for (Search Console, last 28 days): phrase, views, clicks, average position
      google_searches: (Array.isArray(x.searches) ? x.searches : []).slice(0, 8).map((q: Record<string, any>) => ({ phrase: clip(q.q, 120), views: Math.round(Number(q.i) || 0), clicks: Math.round(Number(q.c) || 0), position: Math.round((Number(q.p) || 0) * 10) / 10 })).filter((q: { phrase: string }) => q.phrase) })).filter((x: { key: string; page: string }) => x.key && x.page);
    if (!items.length) throw new Error("No pages to fix");
    const taken = (Array.isArray(b.other_titles) ? b.other_titles : []).slice(0, 120).map((t: unknown) => clip(t, 90)).filter(Boolean);
    return {
      system: `You fix search titles and meta descriptions for pages of www.firmcop.com: Firmcop designs, fabricates and installs container buildings, A-frames, pods and cabins and steel structures from its yard in Utawala, Nairobi, Kenya. An editor checks every suggestion before it is saved.
${VOICE}
Rules for each page:
- Use only what the page's facts, heading and current text say. Never add a price, size, lead time, warranty, client, award, statistic or claim that is not there. Never write placeholders or [CHECK] marks: if a fact is missing, leave it out.
- title: 30 to 60 characters. Say what the page offers, and "Kenya" or the place where it fits naturally. End with " · Firmcop" only if it still fits in 60 characters. No ALL CAPS, no clickbait, no keyword stuffing.
- description: 120 to 155 characters, one or two plain sentences that make a buyer want to click: what it is, who it is for, and a soft next step (see designs, get a quote, visit the yard) where it fits.
- Every title must be different from the other pages' titles listed, and from each other.
- If the current title or description is already good and has no problem listed, return null for it instead of rewriting it.
- google_searches, when given, are real searches this page already appears for on Google. Build the title and description around the most valuable one that truly matches the page: usually the phrase with the most views where the page ranks between 3 and 20. Use its words naturally (exact phrase where it reads well); do not stuff in several phrases. Ignore phrases about something the page does not offer.
- If a problem says the page is shown often but rarely clicked, make the title and description more specific and appealing for that search, without promising anything the page does not say.
- why: one short sentence for the editor on what you changed and why, naming the search phrase you targeted if any.
- tip: one concrete change to the page itself that would help it rank for that phrase (for example a heading or a short section answering a question buyers search), or null. Only suggest content the business can truthfully add; never suggest adding prices or claims.`,
      user: `Titles already used by other pages (do not repeat): ${JSON.stringify(taken)}

Pages (JSON):
${JSON.stringify(items)}

Reply with one JSON object and nothing else: {"fixes": [{"key": "...", "title": "... or null", "description": "... or null", "why": "...", "target": "the search phrase targeted, or null", "tip": "... or null"}]}`,
      max: 3500,
      finish: (o) => {
        const keys = new Set(items.map((x: { key: string }) => x.key));
        const fixes = (Array.isArray(o.fixes) ? o.fixes : []).filter((f: Record<string, any>) => f && keys.has(String(f.key))).map((f: Record<string, any>) => {
          const bad = (v: string) => /\[CHECK|\bTODO\b|\bnull\b/i.test(v); // a suggestion with a placeholder is not offered
          const t = f.title == null ? null : clip(f.title, 70), d = f.description == null ? null : clip(f.description, 170);
          return { key: String(f.key), title: t && !bad(t) ? t : null, description: d && !bad(d) ? d : null, why: clip(f.why, 240), target: f.target ? clip(f.target, 120) : null, tip: f.tip && !bad(String(f.tip)) ? clip(f.tip, 300) : null };
        });
        return { fixes };
      },
    };
  },
  product_description: async (b) => {
    const id = String(b.id || ""); const p = (await rest(`catalog_products?select=name,kind,summary,description,features,specs,unit,base_price,category:catalog_categories(name)&id=eq.${encodeURIComponent(id)}`))[0]; if (!p) throw new Error("That product is gone");
    return { system: `You write product descriptions for Firmcop, a modular building company in Nairobi, Kenya. ${VOICE}`,
      user: `Product facts (JSON):\n${JSON.stringify(p)}\n\nReply with one JSON object: {"summary": "one sentence under 160 characters", "description": "2 to 4 short paragraphs of plain text separated by blank lines", "features": ["3 to 8 short features"]}`, max: 1500,
      finish: (r) => ({ summary: String(r.summary || "").slice(0, 200), description: String(r.description || "").slice(0, 4000), features: (r.features || []).slice(0, 10) }) };
  },
  photo_read: async (b) => {
    const urls = (Array.isArray(b.images) ? b.images : []).map(String).filter(Boolean).slice(0, 8);
    if (!urls.length) throw new Error("Add some photos first");
    const images: Img[] = []; const skipped: number[] = [];
    for (let i = 0; i < urls.length; i++) { const im = await aiPhoto(urls[i]).catch(() => null); if (im) images.push(im); else skipped.push(i + 1); }
    if (!images.length) throw new Error("Could not open any of the photos");
    const design = b.for === "design";
    const facts = { what: design ? "a design in the Firmcop catalogue" : b.concept ? "a concept project (renders or illustrations, not built yet)" : "a finished Firmcop build",
      name: String(b.name || "").slice(0, 120) || null, category: String(b.category || "").slice(0, 120) || null, built_as: String(b.type || "").slice(0, 60) || null,
      town_or_county: String(b.location || "").slice(0, 80) || null, build_time_weeks: String(b.weeks || "").slice(0, 10) || null, floor_area_m2: String(b.area_m2 || "").slice(0, 10) || null,
      notes_from_staff: String(b.notes || "").slice(0, 3000) || null, photo_count: images.length,
      categories: design && Array.isArray(b.categories) ? b.categories.map((c: unknown) => String(c).slice(0, 80)).slice(0, 80) : undefined };
    const catNames = new Set(facts.categories || []);
    return {
      images,
      system: `You look at photos for the Firmcop website (modular buildings: shipping containers, A-frames, timber cabins and steel structures, Nairobi, Kenya) and draft words for staff to check before publishing.
${VOICE}
- notes_from_staff are facts from the Firmcop team: treat them as true and use every useful one (sizes, number of containers, rooms, finishes, materials, what it is for, who it suits, the client's need, build time, place). Work them into the name or title, the summary, the description and the features. Where the notes and the photos disagree, follow the notes. Do not drop a fact from the notes because you cannot see it.
- Apart from the facts given, describe only what you can see. Never guess sizes, floor areas, prices, materials you cannot see, the client, the build time or the place.
- For each photo say what kind of picture it is: "site photo" (a real camera photo of a built thing), "3D render", "illustration", "floor plan", "drawing" or "other". Be strict: clean, perfect lighting with no real-world wear usually means a 3D render.
- If the photos are renders or illustrations, never write as if the building exists or has been built.
- caption: alt text for that photo, under 120 characters, plain description, e.g. "40 ft container café with a fold-down serving hatch and a timber deck". No "image of" or "photo of".
- cover: the number of the photo that best shows the whole building from outside, sharp and well lit.
- features: 3 to 8 short items, first the key facts from the notes (e.g. "2 bedrooms", "Two 40 ft containers"), then things clearly visible (e.g. "Covered veranda", "Full-height sliding glass doors"). Nothing that is neither in the facts nor visible.
${design ? '- name: the design\'s name, under 50 characters, plain and descriptive, e.g. "Two-Bedroom Veranda Cabin" or "40 ft Container Café". No place names, no "Firmcop". Keep the name in the facts if one is given.\n- category: exactly one name from facts.categories that fits best, or "" if none fits.\n- summary: one sentence under 160 characters. description: two or three short paragraphs separated by a blank line.' : '- title: under 60 characters, what it is and where if the notes say where. brief: one or two sentences on what was needed, only if the notes say; otherwise empty. description: two or three short paragraphs separated by a blank line on what was built and its main features.'}`,
      user: `Facts (JSON):\n${JSON.stringify(facts)}\n\nThe ${images.length} photos are attached in order, numbered 1 to ${images.length}.\n\nReply with one JSON object and nothing else: {"photos": [{"n": 1, "kind": "...", "view": "exterior|interior|plan|detail|other", "caption": "..."}], "cover": 1, "mix": "one short sentence: are these real photos, renders, or a mix", ${design ? '"name": "...", "category": "...", "summary": "...", ' : '"title": "...", "brief": "...", '}"description": "...", "features": ["..."]}`,
      max: 2500,
      finish: (o) => {
        const kept = urls.map((u, i) => i + 1).filter((n) => !skipped.includes(n)); // photo number the AI saw -> number in the list sent
        const photos = (Array.isArray(o.photos) ? o.photos : []).map((x: Record<string, unknown>) => { const k = Number(x.n); const i = kept[k - 1]; return i ? { i: i - 1, kind: String(x.kind || "").slice(0, 30), view: String(x.view || "").slice(0, 20), caption: String(x.caption || "").replace(/^(an? )?(image|photo|picture) of /i, "").slice(0, 160) } : null; }).filter(Boolean);
        const c = kept[Number(o.cover) - 1];
        return { photos, cover: c ? c - 1 : null, skipped: skipped.map((n) => n - 1), mix: String(o.mix || "").slice(0, 200),
          name: String(o.name || "").replace(/^firmcop\s+/i, "").slice(0, 80), category: catNames.has(String(o.category || "")) ? String(o.category) : "",
          title: String(o.title || "").replace(/\s*·?\s*concept\s*$/i, "").slice(0, 90), brief: String(o.brief || "").slice(0, 400), summary: String(o.summary || "").slice(0, 200),
          description: String(o.description || "").slice(0, 3000), features: (Array.isArray(o.features) ? o.features : []).map((f: unknown) => String(f).slice(0, 80)).slice(0, 8) };
      },
    };
  },
  job_posting: async (b) => {
    const facts = { title: String(b.title || "").slice(0, 120), department: String(b.department || "").slice(0, 80), type: String(b.employment_type || ""), location: String(b.location || "Utawala, Nairobi").slice(0, 120), notes: String(b.notes || "").slice(0, 3000) };
    if (facts.title.length < 2) throw new Error("Give the job title first");
    return {
      system: `You write job adverts for Firmcop, a modular building company with a fabrication yard in Utawala, Nairobi, Kenya (container homes and offices, A-frames, cabins, steel structures). Staff check every advert before it is published.
${VOICE}
- Use only the facts and notes given. Do not invent pay, benefits, certifications, years of experience or legal terms that are not in the notes; where one would normally be stated and is missing, leave it out.
- Plain, respectful language. Avoid anything that discriminates by age, gender, religion, tribe or disability.`,
      user: `Facts (JSON):\n${JSON.stringify(facts)}\n\nReply with one JSON object and nothing else:\n{"summary": "one or two sentences for the list of roles", "description": "two short paragraphs of plain text separated by a blank line: the role and the team", "responsibilities": ["4 to 8 items"], "requirements": ["3 to 8 items"], "benefits": ["only what the notes say, else an empty list"]}`,
      max: 1800,
      finish: (o) => ({ summary: String(o.summary || "").slice(0, 300), description: String(o.description || "").slice(0, 3000),
        responsibilities: (o.responsibilities || []).map((x: string) => String(x).slice(0, 200)).slice(0, 10), requirements: (o.requirements || []).map((x: string) => String(x).slice(0, 200)).slice(0, 10),
        benefits: (o.benefits || []).map((x: string) => String(x).slice(0, 200)).slice(0, 8) }),
    };
  },
  job_grade: async (b) => {
    const id = String(b.application_id || ""); if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Which application?");
    const a = (await rest(`job_applications?select=id,name,location,cover_note,links,cv_path,posting:job_postings(title,summary,description,responsibilities,requirements)&id=eq.${id}`))[0];
    if (!a) throw new Error("That application is gone");
    if (!(a.cover_note || "").trim() && !a.links) throw new Error("There is no written note to read; open the CV instead");
    return {
      system: `You help Firmcop staff with a first read of job applications. Staff make every decision; your note is only a starting point.
- Judge only against the role's stated requirements and responsibilities, using what the candidate wrote. Ignore name, age, gender, tribe, religion, marital status and anything else not about the work.
- You cannot see the CV file; say so if the written note is too short to judge.
- Be fair and specific. British English.`,
      user: `Role (JSON):\n${JSON.stringify(a.posting)}\n\nWhat the candidate wrote:\n${String(a.cover_note || "").slice(0, 5000)}\nLinks: ${a.links || "none"}\nLocation: ${a.location || "not given"}\n\nReply with one JSON object and nothing else:\n{"score": 0-100 for how well the written note matches the requirements, "summary": "3 to 5 short sentences: strengths, gaps, and what to ask at interview"}`,
      max: 900,
      finish: async (o) => {
        const score = Math.max(0, Math.min(100, Math.round(Number(o.score) || 0))), summary = String(o.summary || "").slice(0, 1500);
        await rest(`job_applications?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ai_score: score, ai_summary: summary, ai_at: new Date().toISOString() }) });
        return { score, summary };
      },
    };
  },
};


// ---------- photo-style images (Google Gemini image models) ----------
// Draws a realistic photo from a prompt, optionally following a reference picture (such as the product's 3D render),
// saves it to the media bucket and the image library, and can add it to a product's photos.
const IMAGE_MODELS = ["gemini-3.1-flash-image", "gemini-3-pro-image", "gemini-3.1-flash-image-preview", "gemini-3-pro-image-preview"];
const b64 = (buf: ArrayBuffer) => { const a = new Uint8Array(buf); let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
async function makeImage(body: Record<string, any>, uid: string) {
  if (!KEYS.gemini) throw new Error("Photo generation needs a Google Gemini key (Admin › AI helper).");
  const prompt = String(body.prompt || "").slice(0, 4000); if (prompt.length < 10) throw new Error("Describe the photo you want.");
  const parts: unknown[] = [{ text: prompt }];
  for (const u of (body.ref_urls || (body.ref_url ? [body.ref_url] : [])).slice(0, 3)) {
    const r = await fetch(String(u)); if (!r.ok) throw new Error("Could not read the reference picture (" + r.status + ")");
    parts.push({ inline_data: { mime_type: r.headers.get("content-type") || "image/jpeg", data: b64(await r.arrayBuffer()) } });
  }
  const models = body.model ? [String(body.model)] : IMAGE_MODELS; let last = "";
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": KEYS.gemini, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: String(body.aspect || "3:2") } } }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) { last = "model " + model + " not available"; continue; }
    if (!r.ok) throw new Error(friendly(r.status, (Array.isArray(j) ? j[0]?.error?.message : j.error?.message) || ""));
    const part = (j.candidates?.[0]?.content?.parts || []).find((x: any) => x.inlineData || x.inline_data);
    if (!part) { last = "no picture came back" + (j.candidates?.[0]?.finishReason ? " (" + j.candidates[0].finishReason + ")" : ""); continue; }
    const d = part.inlineData || part.inline_data, mime = d.mimeType || d.mime_type || "image/png", ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
    const bytes = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0));
    const slug = String(body.slug || "photo").toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 60);
    const path = `library/ai-photos/${slug}-${Date.now().toString(36)}.${ext}`;
    const up = await fetch(`${URL_}/storage/v1/object/media/${path}`, { method: "POST", headers: { ...svc, "content-type": mime, "x-upsert": "true", "cache-control": "public, max-age=31536000, immutable" }, body: bytes });
    if (!up.ok) throw new Error("Could not save the picture (" + up.status + ")");
    const url = `${URL_}/storage/v1/object/public/media/${path}`;
    const folder = (await rest(`media_folders?select=id&name=eq.${encodeURIComponent(String(body.folder || "AI photos"))}`).catch(() => []))[0]
      || (await rest("media_folders", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name: String(body.folder || "AI photos"), sort: 7 }) }))[0];
    await rest("media_library", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ folder_id: folder.id, path, url, name: String(body.name || slug).slice(0, 120), alt: String(body.alt || "").slice(0, 300) || null, kind: "photo", content_type: mime, bytes: bytes.length, created_by: /^[0-9a-f-]{36}$/.test(uid) ? uid : null }) }).catch(() => {});
    if (body.product_id) {
      const p = (await rest(`catalog_products?select=id,images,cover_url&id=eq.${encodeURIComponent(String(body.product_id))}`))[0];
      if (p) {
        const imgs = body.as_cover ? [url, ...(p.images || []).filter((x: string) => x !== url)] : [...(p.images || []), url];
        await rest(`catalog_products?id=eq.${p.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ images: imgs, cover_url: body.as_cover || !p.cover_url ? url : p.cover_url, updated_at: new Date().toISOString() }) });
        await rest("product_media", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ product_id: p.id, url, kind: "photo", caption: body.caption || null, sort: body.as_cover ? 0 : imgs.length }) }).catch(() => {});
      }
    }
    return { url, path, model, bytes: bytes.length };
  }
  throw new Error("No picture was made: " + last);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const uid = (await trusted(req.headers.get("x-media-secret"))) ? "system" : await staffUser(req.headers.get("authorization"));
  if (!uid) return json({ error: "Only Firmcop staff can use the AI helper" }, 403);
  let body: Record<string, any> = {}; try { body = await req.json(); } catch (_) { /* empty */ }
  const task = String(body.task || "status"), cfg = await config();
  if (task === "status") {
    const used = await usedThisMonth();
    return json({ provider: cfg.provider, model: cfg.model, wanted: cfg.wanted, cap: cfg.cap, used, keys: Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, !!v])), key_names: KEY_NAME, defaults: DEFAULT_MODEL, secret_names: SECRET_NAMES, secret_shapes: Object.fromEntries(SECRET_NAMES.map((n) => { const t = (Deno.env.get(n) || '').trim(); return [n, { length: t.length, google_format: /^AIza[\w-]{30,}$/.test(t), spaces: /\s/.test(t) }]; })) });
  }
  if (task === "models") { if (!cfg.provider) return json({ error: "No AI key" }, 503); try { const ids = await listModels(cfg.provider); return json({ provider: cfg.provider, models: ids, best: bestModel(cfg.provider, ids) }); } catch (e) { return json({ error: String((e as Error).message) }, 500); } }
  if (task === "image") {
    if ((await usedThisMonth()) >= cfg.cap) return json({ error: `This month's AI limit (${cfg.cap} requests) is used up.` }, 429);
    const t0 = Date.now();
    try { const out = await makeImage(body, uid); await rest("ai_usage", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: /^[0-9a-f-]{36}$/.test(uid) ? uid : null, task: "image", provider: "gemini", model: out.model, ok: true, ms: Date.now() - t0 }) }).catch(() => {}); return json(out); }
    catch (e) { const msg = String((e as Error).message || e); await rest("ai_usage", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ task: "image", provider: "gemini", ok: false, error: msg.slice(0, 300), ms: Date.now() - t0 }) }).catch(() => {}); return json({ error: msg }, 500); }
  }
  const make = TASKS[task]; if (!make) return json({ error: "Unknown task" }, 400);
  if (!cfg.provider) return json({ error: "The AI helper is not switched on yet. Add an AI key in Supabase (Edge Functions > Secrets): GEMINI_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY. See Admin › AI helper. You can still write it yourself." }, 503);
  if (task !== "test" && (await usedThisMonth()) >= cfg.cap) return json({ error: `This month's AI limit (${cfg.cap} requests) is used up. An admin can raise it in Admin › AI helper.` }, 429);
  const t0 = Date.now(); let log: Record<string, unknown> = { user_id: /^[0-9a-f-]{36}$/.test(uid) ? uid : null, task, provider: cfg.provider, model: cfg.model };
  try {
    const job = await make(body);
    const r = await ask(body.model && uid === "system" ? { ...cfg, model: String(body.model) } : cfg, job.system, job.user, job.max, job.images || []);
    log = { ...log, model: r.model || cfg.model, input_tokens: r.inT ?? null, output_tokens: r.outT ?? null, ms: Date.now() - t0, ok: true };
    const out = await job.finish(parseJSON(r.text));
    await rest("ai_usage", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(log) }).catch(() => {});
    return json({ ...(out as object), provider: cfg.provider, model: r.model || cfg.model });
  } catch (e) {
    const msg = String((e as Error).message || e);
    await rest("ai_usage", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...log, ok: false, error: msg.slice(0, 300), ms: Date.now() - t0 }) }).catch(() => {});
    return json({ error: msg }, 500);
  }
});
