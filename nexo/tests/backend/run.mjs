// Runs against the local Supabase stack (npm run db:start). Checks access rules, imports,
// calculations in the database, and the server functions. Anthropic and Stripe are replaced
// by small local stand-ins, so nothing here costs money or proves that a real key works.
import { createClient } from "@supabase/supabase-js";
import { execFileSync, spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const bin = (n) => `${root}node_modules/.bin/${n}`;
const status = JSON.parse(execFileSync(bin("supabase"), ["status", "-o", "json"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().replace(/^[^{]*/, ""));
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = status;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API_URL)) throw new Error("Refusing to run against anything but a local stack");

const noStore = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(API_URL, SERVICE_ROLE_KEY, noStore);
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { ok ? passed++ : failed++; if (!ok) console.log(`FAIL  ${name} ${typeof detail === "string" ? detail : JSON.stringify(detail)}`); };
const same = (name, a, b) => check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
const refused = (name, r, code = "") => check(name, !!r.error && (!code || r.error.message.includes(code)), r.error?.message ?? "was allowed");
const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

const run = Date.now();
async function person(tag) {
  const email = `${tag}-${run}@example.com`, password = "correct horse battery";
  must(await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: tag, locale: "tr" } }));
  const db = createClient(API_URL, ANON_KEY, noStore);
  const { user, session } = must(await db.auth.signInWithPassword({ email, password }));
  return { db, id: user.id, email, token: session.access_token };
}
const open = (p, name) => p.db.rpc("create_business", { p_name: name, p_industry: "retail", p_currency: "EUR", p_opening_balance: 1000, p_opening_date: "2026-01-01" }).then(must);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const ann = await person("ann"), bob = await person("bob"), eve = await person("eve");
const A = await open(ann, "Ann's shop"), B = await open(bob, "Bob's shop");

// Sign-up trigger, trial, one business per plan
const me = must(await ann.db.from("users").select("*").single());
same("profile is created with name and language", [me.full_name, me.locale, me.platform_role], ["ann", "tr", "user"]);
same("a new business is on trial", (({ plan_id, status }) => [plan_id, status])(must(await ann.db.from("subscriptions").select("plan_id, status").single())), ["professional", "trialing"]);
refused("a second business needs Enterprise", await ann.db.rpc("create_business", { p_name: "x", p_industry: "retail", p_currency: "EUR", p_opening_balance: 0, p_opening_date: "2026-01-01" }), "enterprise_required");

// Imports
const D = day(-10);
const sales = [
  { sold_on: D, reference: "R1", customer: "Cem", items: [{ product: "Tea", category: "Drinks", quantity: 3, unit_price: 2.5, unit_cost: 1, discount: 0.5 }, { product: "Cake", quantity: 1, unit_price: 6, unit_cost: 2.25 }] },
  { sold_on: D, reference: "R2", customer: "cem ", items: [{ product: "tea", quantity: 2, unit_price: 2.5, unit_cost: null }] },
];
const batch = must(await ann.db.rpc("import_records", { p_business: A, p_kind: "sales", p_source: "csv", p_file: "sales.csv", p_rows: sales }));
let ds = must(await ann.db.rpc("business_dataset", { p_business: A }));
same("import matches products and customers by name", [ds.products.length, ds.customers.length, ds.sales.length], [2, 1, 2]);
same("a missing cost falls back to the product's cost", ds.sales.find((s) => s.reference === "R2").items[0].unit_cost, 1);
const bad = await ann.db.rpc("import_records", { p_business: A, p_kind: "expenses", p_source: "csv", p_file: "e.csv", p_rows: [{ spent_on: D, amount: 5, category: "rent", paid_on: D }, { spent_on: D, amount: -5, category: "rent" }] });
refused("an import with one invalid row fails", bad);
same("and saves nothing at all", must(await ann.db.from("expenses").select("id")).length, 0);
must(await ann.db.rpc("import_records", { p_business: A, p_kind: "expenses", p_source: "csv", p_file: "e.csv", p_rows: [{ spent_on: D, amount: 4.2, category: "rent", vendor: "V", paid_on: D }, { spent_on: D, amount: 3, category: "inventory", paid_on: null, due_on: day(5) }] }));
must(await ann.db.rpc("import_records", { p_business: A, p_kind: "products", p_source: "excel", p_file: "p.xlsx", p_rows: [{ name: "Mug", price: 9, unit_cost: 4, supplier: "Pots Ltd" }] }));
must(await ann.db.rpc("import_records", { p_business: A, p_kind: "invoices", p_source: "pdf", p_file: "i.pdf", p_rows: [{ direction: "receivable", number: "9", party: "Zed", issued_on: D, due_on: day(20), amount: 100, direct_cost: 40 }] }));
refused("a product name cannot be imported twice", await ann.db.rpc("import_records", { p_business: A, p_kind: "products", p_source: "csv", p_file: "p.csv", p_rows: [{ name: "MUG", price: 1 }] }));

const manual = must(await ann.db.rpc("save_sale", { p_business: A, p_sale: { sold_on: day(-1), items: [{ product_id: null, description: "Gift card", quantity: 1, unit_price: 10 }] } }));
refused("a sale by hand cannot use another business", await bob.db.rpc("save_sale", { p_business: A, p_sale: { sold_on: D, items: [{ quantity: 1, unit_price: 10 }] } }));
must(await ann.db.from("sales").delete().eq("id", manual));

// The engine and plain SQL agree
const engine = await import(`${root}supabase/functions/_shared/engine/index.ts`);
ds = must(await ann.db.rpc("business_dataset", { p_business: A }));
let l = new engine.Ledger(ds), sum = l.summary({ from: D, to: D });
same("figures from stored records, checked by hand", [sum.revenue, sum.cogs, sum.expenses, sum.netProfit], [118, 47.25, 4.2, 66.55]);
same("cash from stored records, checked by hand", l.cashBalance(day(0)), 1013.8);

// Old records move into the opening balance
must(await service.from("businesses").update({ opening_date: "2010-01-01" }).eq("id", A));
must(await ann.db.from("cash_transactions").insert({ business_id: A, occurred_on: "2011-05-05", amount: 250, kind: "loan_received" }));
ds = must(await ann.db.rpc("business_dataset", { p_business: A }));
same("records beyond the history limit keep counting as cash", [ds.cash.length, new engine.Ledger(ds).cashBalance(day(0))], [0, 1263.8]);

// Size: two years of a busy restaurant in one import, loaded at once. The hosted limit per call is 8 seconds.
const many = Array.from({ length: 16_000 }, (_, i) => ({ sold_on: day(-(i % 300)), reference: `L${i}`, customer: i % 2 ? `Guest ${i % 3000}` : null, items: Array.from({ length: 4 }, (_, k) => ({ product: `Dish ${(i + k * 7) % 400}`, quantity: 1, unit_price: 10, unit_cost: 4 })) }));
const timed = async (run) => { const t = performance.now(), r = await run(); return [must(r), performance.now() - t]; };
const [big, tImport] = await timed(() => ann.db.rpc("import_records", { p_business: A, p_kind: "sales", p_source: "csv", p_file: "big.csv", p_rows: many }));
const [all, tLoad] = await timed(() => ann.db.rpc("business_dataset", { p_business: A }));
console.log(`16,000 sales with 64,000 items: import ${Math.round(tImport)} ms, load ${Math.round(tLoad)} ms`);
check("a large import finishes well within the limit", tImport < 6000, `${tImport}`);
check("a large business loads well within the limit", tLoad < 4000, `${tLoad}`);
same("and is complete", new engine.Ledger(all).summary({ from: day(-400), to: day(0) }).orders, 16_002);
const [, tUndo] = await timed(() => ann.db.from("import_batches").delete().eq("id", big));
check("undoing it finishes well within the limit", tUndo < 6000, `${tUndo}`);
console.log(`undo ${Math.round(tUndo)} ms`);
must(await service.from("customers").delete().eq("business_id", A).like("name", "Guest %"));
must(await service.from("products").delete().eq("business_id", A).like("name", "Dish %"));

const task = must(await ann.db.from("tasks").insert({ business_id: A, title: "Call", department: "finance" }).select().single());
same("tasks start open", task.status, "open");
refused("no task in another business", await bob.db.from("tasks").insert({ business_id: A, title: "x", department: "finance" }));

// Isolation
for (const t of ["businesses", "products", "customers", "sales", "sale_items", "expenses", "invoices", "cash_transactions", "suppliers", "tasks", "import_batches", "subscriptions", "memberships"]) {
  const col = t === "businesses" ? "id" : "business_id";
  same(`${t}: other businesses are invisible`, must(await bob.db.from(t).select(col).eq(col, A)).length, 0);
}
refused("no dataset of another business", await bob.db.rpc("business_dataset", { p_business: A }), "not_found");
refused("no import into another business", await bob.db.rpc("import_records", { p_business: A, p_kind: "customers", p_source: "csv", p_file: "x", p_rows: [{ name: "x" }] }));
refused("no insert into another business", await bob.db.from("expenses").insert({ business_id: A, spent_on: D, amount: 1, category: "rent" }));
same("no update in another business", must(await bob.db.from("expenses").update({ amount: 1 }).eq("business_id", A).select()).length, 0);
same("no delete in another business", must(await bob.db.from("sales").delete().eq("business_id", A).select()).length, 0);
refused("no link to another business's customer", await bob.db.from("sales").insert({ business_id: B, sold_on: D, customer_id: ds.customers[0].id }));
refused("no deletion of another business", await bob.db.rpc("delete_business", { p_business: A, p_name: "Ann's shop" }), "not_allowed");
refused("no moving a record into another business", await ann.db.from("expenses").update({ business_id: B }).eq("business_id", A));
const anon = createClient(API_URL, ANON_KEY, noStore);
refused("visitors read no records", await anon.from("sales").select("id"));
refused("visitors call no dataset", await anon.rpc("business_dataset", { p_business: A }));
same("visitors read the price list", must(await anon.from("plans").select("id")).length, 4);

// Privileges
refused("nobody makes themselves administrator", await ann.db.from("users").update({ platform_role: "admin" }).eq("id", ann.id));
refused("nobody changes their own subscription", await ann.db.from("subscriptions").update({ status: "active" }).eq("business_id", A));
refused("nobody changes prices", await ann.db.from("plans").update({ price_cents: 1 }).eq("id", "growth"));
refused("nobody writes a language model answer", await ann.db.from("ai_messages").insert({ conversation_id: randomUUID(), role: "assistant", engine: "llm", content: {} }));
refused("internal functions are closed", await ann.db.rpc("ai_begin", { p_business: A, p_user: ann.id }));
for (const [f, a] of [["admin_overview", {}], ["admin_accounts", {}], ["admin_inbox", {}], ["admin_save_plan", { p_id: "growth", p_price_cents: 1, p_features: {}, p_active: true }], ["admin_set_subscription", { p_business: A, p_plan: "enterprise", p_status: "active", p_until: null }]])
  refused(`customers cannot call ${f}`, await ann.db.rpc(f, a), "not_allowed");

// Receipts
const file = `${A}/${randomUUID()}.pdf`, pdf = new Blob(["%PDF-1.4"], { type: "application/pdf" });
check("own receipt can be stored", !(await ann.db.storage.from("receipts").upload(file, pdf)).error);
refused("receipt of another business cannot be read", await bob.db.storage.from("receipts").download(file));
refused("receipt cannot be stored for another business", await bob.db.storage.from("receipts").upload(`${A}/x.pdf`, pdf));
refused("other file types are refused", await ann.db.storage.from("receipts").upload(`${A}/x.html`, new Blob(["<b>"], { type: "text/html" })));

// Administrator, Enterprise, team
must(await service.from("users").update({ platform_role: "admin" }).eq("id", eve.id));
check("administrator sees the overview", must(await eve.db.rpc("admin_overview")).users >= 3);
same("administrator does not see business records", must(await eve.db.from("sales").select("id")).length, 0);
must(await eve.db.rpc("admin_set_subscription", { p_business: A, p_plan: "enterprise", p_status: "active", p_until: null }));
refused("inviting needs Enterprise", await bob.db.rpc("invite_member", { p_business: B, p_email: "x@example.com", p_role: "viewer" }), "enterprise_required");
must(await service.auth.admin.updateUserById(bob.id, { app_metadata: { address_unchecked: "true" } }));
const link = must(await ann.db.rpc("invite_member", { p_business: A, p_email: bob.email.toUpperCase(), p_role: "viewer" }));
same("an unchecked address sees no invitation by itself", must(await bob.db.rpc("my_invitations")).length, 0);
same("but does with the link", must(await bob.db.rpc("my_invitations", { p_id: link })).length, 1);
refused("the link is useless for another address", await eve.db.rpc("answer_invitation", { p_id: link, p_accept: true }), "not_found");
must(await service.auth.admin.updateUserById(bob.id, { app_metadata: { address_unchecked: null } }));
same("an invitation shows only to its address", [must(await bob.db.rpc("my_invitations")).length, must(await eve.db.rpc("my_invitations")).length], [1, 0]);
must(await bob.db.rpc("answer_invitation", { p_id: must(await bob.db.rpc("my_invitations"))[0].id, p_accept: true }));
check("a viewer reads", must(await bob.db.from("sales").select("id").eq("business_id", A)).length === 2);
refused("a viewer does not write", await bob.db.from("expenses").insert({ business_id: A, spent_on: D, amount: 1, category: "rent" }));
same("a viewer cannot promote themselves", must(await bob.db.from("memberships").update({ role: "admin" }).eq("business_id", A).select()).length, 0);
const A2 = await open(ann, "Second shop");
must(await ann.db.from("cash_transactions").insert({ business_id: A2, occurred_on: D, amount: 1, kind: "adjustment" }));

same("a further business follows the first one's plan", must(await ann.db.rpc("my_workspaces")).map((w) => [w.plan_id, w.active]), [["enterprise", true], ["enterprise", true]]);

// Undoing an import removes its sales and nothing else
must(await ann.db.from("import_batches").delete().eq("id", batch));
same("undo removes exactly the imported sales", [must(await ann.db.from("sales").select("id").eq("business_id", A)).length, must(await ann.db.from("expenses").select("id").eq("business_id", A)).length], [0, 2]);

// Expired trial: read yes, write no
must(await service.from("subscriptions").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("business_id", B));
check("an expired trial still reads", !(await bob.db.rpc("business_dataset", { p_business: B })).error);
refused("an expired trial does not write", await bob.db.from("expenses").insert({ business_id: B, spent_on: D, amount: 1, category: "rent" }));
must(await service.from("subscriptions").update({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() }).eq("business_id", B));

// Rate limit
let limited = null;
for (let i = 0; i < 11 && !limited; i++) limited = (await ann.db.rpc("report_issue", { p_business: A, p_subject: "Test subject", p_body: "Something does not work" })).error;
check("messages are rate limited", limited?.message.includes("rate_limited"), limited?.message);

// Server functions ------------------------------------------------------------------------------
const listen = (h) => new Promise((r) => { const s = http.createServer(async (q, a) => { let b = ""; for await (const c of q) b += c; h(q, a, b); }).listen(0, "127.0.0.1", () => r(s)); });
const send = (a, o, c = 200) => { a.writeHead(c, { "content-type": "application/json" }); a.end(JSON.stringify(o)); };
const llm = [];
let mode = "ok";
const anthropic = await listen((q, a, b) => {
  const body = JSON.parse(b); llm.push(body);
  if (mode === "down") return send(a, { type: "error", error: { type: "invalid_request_error", message: "bad" } }, 400);
  const last = body.messages.at(-1), tool = Array.isArray(last.content) && last.content.find((c) => c.type === "tool_result");
  const msg = (content, stop_reason) => send(a, { id: `msg_${llm.length}`, type: "message", role: "assistant", model: body.model, content, stop_reason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } });
  if (tool) return msg([{ type: "text", text: "Your revenue is in the tool result." }], "end_turn");
  msg([{ type: "tool_use", id: "tu_1", name: "get_financial_summary", input: { from: D, to: D } }], "tool_use");
});
let sub = null;
const calls = [];
const stripe = await listen((q, a, b) => {
  const form = new URLSearchParams(b); calls.push([q.method, q.url.split("?")[0], form]);
  const u = q.url;
  if (u.startsWith("/v1/prices") && q.method === "GET") return send(a, { object: "list", data: [], has_more: false });
  if (u.startsWith("/v1/prices")) return send(a, { id: "price_1", object: "price" });
  if (u.startsWith("/v1/products/")) return send(a, { error: { type: "invalid_request_error", code: "resource_missing", message: "none" } }, 404);
  if (u.startsWith("/v1/products")) return send(a, { id: form.get("id"), object: "product" });
  if (u.startsWith("/v1/customers")) return send(a, { id: `cus_${run}`, object: "customer" });
  if (u.startsWith("/v1/checkout")) return send(a, { id: "cs_1", object: "checkout.session", url: "https://checkout.stripe.com/test" });
  if (u.startsWith("/v1/subscriptions/")) return send(a, sub);
  send(a, { error: { message: u } }, 404);
});
// One stand-in for the four AI services a business can connect, and one for a Shopify store.
const KEYS = { "x-api-key": "anthropic", authorization: "openai", "x-goog-api-key": "google", "xi-api-key": "elevenlabs" }, aiCalls = [];
const ai = await listen((q, a, b) => {
  const u = q.url.split("?")[0], [h, who] = Object.entries(KEYS).find(([k]) => q.headers[k]) ?? [], key = String(q.headers[h]).replace("Bearer ", ""), body = b ? JSON.parse(b) : null;
  aiCalls.push({ who, key, u, body });
  if (key.startsWith("bad-key")) return send(a, { error: { message: "invalid" } }, 401);
  if (key.startsWith("no-credit") && body) return send(a, { error: { message: "You exceeded your current quota, check your billing" } }, 429);
  if (u === "/v1/models") return send(a, who === "openai" ? { data: [{ id: "gpt-old", created: 1 }, { id: "gpt-new", created: 9 }, { id: "gpt-image-1", created: 5 }, { id: "whisper-1", created: 4 }] } : { data: [{ id: "claude-x", display_name: "Claude X" }] });
  if (u === "/v1beta/models") return send(a, { models: [{ name: "models/gemini-x", displayName: "Gemini X", supportedGenerationMethods: ["generateContent"] }, { name: "models/embedding-1", supportedGenerationMethods: ["embedContent"] }] });
  if (u === "/v2/voices") return send(a, { voices: [{ voice_id: "v1", name: "Aylin", labels: { gender: "female" }, preview_url: "https://example.com/a.mp3" }], has_more: false });
  if (u.startsWith("/v1/text-to-speech/")) { a.writeHead(200, { "content-type": "audio/mpeg" }); return a.end(Buffer.from("ID3-sound")); }
  const input = { from: D, to: D }, name = "get_financial_summary", said = JSON.stringify(body).includes("cost_of_goods_sold");
  if (u === "/v1/messages") return send(a, { id: "m", type: "message", role: "assistant", model: "claude-x", content: said ? [{ type: "text", text: "own anthropic" }] : [{ type: "tool_use", id: "t", name, input }], stop_reason: said ? "end_turn" : "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
  if (u === "/v1/responses") return send(a, { status: "completed", output: said ? [{ type: "message", content: [{ type: "output_text", text: "own openai" }] }] : [{ type: "reasoning", id: "r", encrypted_content: "zzz" }, { type: "function_call", call_id: "c", name, arguments: JSON.stringify(input) }], usage: { input_tokens: 1, output_tokens: 1 } });
  if (u.endsWith(":generateContent")) return send(a, { candidates: [{ finishReason: "STOP", content: { role: "model", parts: said ? [{ text: "own google" }] : [{ functionCall: { name, args: input }, thoughtSignature: "sig" }] } }] });
  send(a, { error: { message: u } }, 404);
});
const goods = { growth: [11, 4900, true], starter: [12, 1900, true], professional: [13, 9900, false] };
const store = await listen((q, a) => {
  if (q.url === "/cart.js") return send(a, { currency: "EUR" });
  const g = goods[/^\/products\/(\w+)\.js$/.exec(q.url)?.[1]];
  g ? send(a, { title: `Plan ${g[0]}`, variants: [{ id: g[0], price: g[1] }], selling_plan_groups: g[2] ? [{ selling_plans: [{ id: g[0] * 10, name: "Monthly" }] }] : [] }) : send(a, {}, 404);
});
const socialCalls = [];
const social = await listen((q, a, b) => {
  const body = b ? JSON.parse(b) : {}; socialCalls.push({ u: q.url, auth: q.headers.authorization, body });
  if (q.url === "/graphql") {
    if (q.headers.authorization !== "Bearer buffer-key-12345") return send(a, { errors: [{ message: "Unauthorized", extensions: { code: "UNAUTHORIZED" } }] });
    if (body.query.includes("organizations")) return send(a, { data: { account: { organizations: [{ id: "o1", name: "Cafe" }] } } });
    if (body.query.includes("GetChannels")) return send(a, { data: { channels: [["c1", "instagram", "business"], ["c2", "twitter", "profile"], ["c3", "youtube", "channel"], ["c4", "facebook", "group"]].map(([id, service, type]) => ({ id, name: `cafe-${service}`, service, type, isLocked: false, isDisconnected: false })) } });
    if (body.variables.input.text.includes("forbidden")) return send(a, { data: { createPost: { message: "Duplicate post" } } });
    return send(a, { data: { createPost: { post: { id: "p1", status: "sending", externalLink: null } } } });
  }
  const [, token, method] = /^\/bot([^/]+)\/(\w+)$/.exec(q.url) ?? [], ok = (result) => send(a, { ok: true, result });
  if (!token?.startsWith("12345:")) return send(a, { ok: false, description: "Unauthorized" }, 401);
  if (method === "getMe") return ok({ id: 9 });
  if (method === "getChat") return body.chat_id === "@cafe_news" ? ok({ id: -1001, title: "Cafe news", username: "cafe_news", type: "channel" }) : send(a, { ok: false, description: "Bad Request: chat not found" }, 400);
  if (method === "getChatMember") return ok({ status: "administrator", can_post_messages: true });
  ok({ message_id: 77 });
});
const local = (s) => `http://127.0.0.1:${s.address().port}`;
const SECRET = "whsec_test", procs = [];
const serve = (fn, port, extra = {}) => new Promise((ok, no) => {
  const p = spawn(bin("deno"), ["run", "-A", "--quiet", "--config", "supabase/functions/deno.json", `supabase/functions/${fn}/index.ts`], {
    cwd: root, env: { ...process.env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: API_URL, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY, NO_PROXY: "127.0.0.1,localhost", ...extra },
    stdio: ["ignore", "ignore", process.env.DEBUG ? "inherit" : "ignore"],
  });
  procs.push(p);
  const until = Date.now() + 30_000;
  const poll = () => fetch(`http://127.0.0.1:${port}`, { method: "OPTIONS" }).then(ok, () => (Date.now() > until ? no(new Error(`${fn} did not start`)) : setTimeout(poll, 200)));
  poll();
});
const call = async (port, token, body) => { const r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
const stripeEnv = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_MOCK_PORT: String(stripe.address().port), SITE_URL: "https://app.example.com" };
try {
  await Promise.all([
    serve("ai-analyst", 9101, { ANTHROPIC_API_KEY: "" }), serve("ai-analyst", 9102, { ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: `http://127.0.0.1:${anthropic.address().port}` }),
    serve("billing", 9103, { STRIPE_SECRET_KEY: "" }), serve("billing", 9104, stripeEnv), serve("stripe-webhook", 9105, stripeEnv), serve("signup", 9106), serve("signup", 9107, { EMAIL_CONFIRMATION: "on" }),
    serve("connections", 9108, { AI_MOCK_URL: local(ai) }), serve("ai-analyst", 9109, { ANTHROPIC_API_KEY: "", AI_MOCK_URL: local(ai) }), serve("admin", 9110, { SHOPIFY_MOCK_URL: local(store) }), serve("shopify-webhook", 9111), serve("social", 9113, { SOCIAL_MOCK_URL: local(social) }), serve("billing", 9112, { STRIPE_SECRET_KEY: "", SITE_URL: "https://app.example.com" }),
  ]);
  const join = async (port, b, ip) => { const r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(b) }); return [r.status, await r.json()]; };
  const fresh = { email: `new-${run}@example.com`, password: "a decent password", name: "New", locale: "de" }, ip = `t-${run}`;
  same("sign-up refuses weak passwords", await join(9106, { ...fresh, password: "short" }, ip), [400, { error: "weak" }]);
  same("sign-up creates an account", await join(9106, fresh, ip), [200, { created: true }]);
  same("once per address", await join(9106, fresh, ip), [409, { error: "exists" }]);
  const { data: made } = await createClient(API_URL, ANON_KEY, noStore).auth.signInWithPassword(fresh);
  same("it is marked as unchecked", made.user?.app_metadata.address_unchecked, "true");
  for (let i = 0; i < 3; i++) await join(9106, fresh, ip);
  same("and is limited per address", (await join(9106, fresh, ip))[0], 429);
  same("with e-mail set up it hands over to the normal way", await join(9107, fresh, ip), [200, { confirm: true }]);
  if (made.user) await service.auth.admin.deleteUser(made.user.id);
  const ask = { business_id: A, question: "How was my revenue?", today: day(0), locale: "tr" };
  same("functions refuse visitors", (await call(9102, ANON_KEY, ask))[0], 401);
  same("without a key the analyst says so", await call(9101, ann.token, ask), [503, { error: "ai_not_configured" }]);
  same("without a key billing says so", await call(9103, ann.token, { action: "checkout", business_id: A, plan: "growth" }), [503, { error: "billing_not_configured" }]);
  same("no analysis of another business", (await call(9102, eve.token, ask))[0], 404);
  const [code, first] = await call(9102, ann.token, ask);
  same("an answer arrives with its data", [code, first.content?.text, first.content?.tools?.[0]?.result?.period?.revenue], [200, "Your revenue is in the tool result.", 100]);
  check("the tool result reached the model", JSON.stringify(llm[1].messages).includes("cost_of_goods_sold"));
  check("the model writes in the person's language", JSON.stringify(llm[0].system).includes("Turkish"));
  const [, second] = await call(9102, ann.token, { ...ask, question: "And why?", conversation_id: first.conversation_id });
  check("a follow-up carries the conversation", second.conversation_id === first.conversation_id && llm[2].messages.length === 3, llm[2]?.messages?.length);
  same("the conversation is stored in order", must(await ann.db.from("ai_messages").select("role").eq("conversation_id", first.conversation_id).order("created_at")).map((m) => m.role), ["user", "assistant", "user", "assistant"]);
  same("conversations are private, also inside a team", must(await bob.db.from("ai_messages").select("id").eq("conversation_id", first.conversation_id)).length, 0);
  same("no continuing somebody else's conversation", (await call(9102, bob.token, { ...ask, conversation_id: first.conversation_id }))[0], 404);
  mode = "down";
  same("a model failure is reported", await call(9102, ann.token, ask), [503, { error: "ai_unavailable" }]);
  same("and does not use up the allowance", must(await ann.db.rpc("ai_quota", { p_business: A })).used, 2);
  mode = "ok";
  must(await service.from("usage_events").insert(Array.from({ length: 600 }, () => ({ business_id: B, user_id: bob.id, kind: "ai_question" }))));
  same("the monthly allowance is enforced", await call(9102, bob.token, { ...ask, business_id: B }), [429, { error: "ai_quota_reached" }]);

  same("only the owner pays", await call(9104, bob.token, { action: "checkout", business_id: A, plan: "growth" }), [403, { error: "owner_only" }]);
  same("Enterprise has no checkout", await call(9104, bob.token, { action: "checkout", business_id: B, plan: "enterprise" }), [400, { error: "unknown_plan" }]);
  same("checkout opens at Stripe", await call(9104, bob.token, { action: "checkout", business_id: B, plan: "growth" }), [200, { url: "https://checkout.stripe.com/test" }]);
  same("at the listed price", calls.find(([m, u]) => m === "POST" && u === "/v1/prices")[2].get("unit_amount"), "4900");
  same("opening checkout grants nothing", must(await bob.db.from("subscriptions").select("status").eq("business_id", B).single()).status, "trialing");
  const event = async (id, type, secret = SECRET) => {
    const payload = JSON.stringify({ id, object: "event", type, data: { object: { id: sub.id, object: "subscription" } } }), t = Math.floor(Date.now() / 1000);
    return (await fetch("http://127.0.0.1:9105", { method: "POST", body: payload, headers: { "stripe-signature": `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}` } })).status;
  };
  sub = { id: `sub_${run}`, object: "subscription", status: "active", customer: `cus_${run}`, metadata: { business_id: B }, cancel_at_period_end: false, cancel_at: null, items: { object: "list", data: [{ id: "si_1", current_period_end: Math.floor(Date.now() / 1000) + 2_592_000, price: { product: "nexo_growth" } }] } };
  same("a forged event is refused", await event("evt_0", "customer.subscription.created", "wrong"), 400);
  same("a signed event is accepted", await event(`evt_1_${run}`, "customer.subscription.created"), 200);
  const paid = must(await bob.db.from("subscriptions").select("plan_id, status, source").eq("business_id", B).single());
  same("and activates the plan", [paid.plan_id, paid.status, paid.source], ["growth", "active", "stripe"]);
  refused("Growth does not include PDF import", await bob.db.rpc("import_records", { p_business: B, p_kind: "invoices", p_source: "pdf", p_file: "i.pdf", p_rows: [{ direction: "payable", number: "1", party: "Z", issued_on: D, due_on: D, amount: 1 }] }));
  refused("a paid business cannot be deleted before cancelling", await bob.db.rpc("delete_business", { p_business: B, p_name: "Bob's shop" }), "cancel_subscription_first");
  sub = { ...sub, status: "canceled" };
  same("a cancellation is accepted", await event(`evt_2_${run}`, "customer.subscription.deleted"), 200);
  refused("and ends write access", await bob.db.from("expenses").insert({ business_id: B, spent_on: D, amount: 1, category: "rent" }));

  // Own AI accounts per department
  const link = (o) => call(9108, ann.token, { action: "connect", business_id: A, department: "marketing", ...o });
  same("a wrong key is refused by the service", await link({ provider: "openai", key: "bad-key-123456", model: "gpt-new" }), [422, { error: "own_key" }]);
  same("a checked key lists its text models, newest first", await call(9108, ann.token, { action: "check", business_id: A, department: "marketing", provider: "openai", key: "good-openai-1234" }), [200, { options: [{ id: "gpt-new", name: "gpt-new" }, { id: "gpt-old", name: "gpt-old" }] }]);
  same("a model the key does not have is refused", await link({ provider: "openai", key: "good-openai-1234", model: "gpt-image-1" }), [422, { error: "own_model" }]);
  same("viewers and strangers cannot connect", [(await call(9108, eve.token, { action: "connect", business_id: A, department: "marketing", provider: "openai", key: "good-openai-1234", model: "gpt-new" }))[0], (await call(9108, ANON_KEY, { action: "check" }))[0]], [403, 401]);
  same("without an own account the department has no model here", (await call(9109, ann.token, { ...ask, department: "marketing" }))[1], { error: "ai_not_configured" });
  for (const [provider, model] of [["anthropic", "claude-x"], ["openai", "gpt-new"], ["google", "gemini-x"]]) {
    same(`${provider} connects`, await link({ provider, key: `good-${provider}-1234`, model }), [200, { saved: true }]);
    const [c, r] = await call(9109, ann.token, { ...ask, department: "marketing" });
    same(`${provider} answers with the business's own key and figures`, [c, r.content?.text, r.content?.tools?.[0]?.result?.period?.revenue, aiCalls.at(-1).key], [200, `own ${provider}`, 100, `good-${provider}-1234`]);
  }
  check("the department's role is in the instructions", JSON.stringify(aiCalls.at(-1).body).includes("marketing department"));
  same("reasoning goes back to OpenAI, nothing is stored there", [aiCalls.filter((x) => x.u === "/v1/responses").at(-1).body.input.some((i) => i.type === "reasoning"), aiCalls.find((x) => x.u === "/v1/responses").body.store], [true, false]);
  same("own accounts do not use up the monthly questions", must(await ann.db.rpc("ai_quota", { p_business: A })).used, 2);
  same("another department keeps its own way", (await call(9109, ann.token, { ...ask, department: "finance" }))[1], { error: "ai_not_configured" });
  same("one account can serve all departments", await link({ department: "all", provider: "google", key: "good-google-all1", model: "gemini-x" }), [200, { saved: true }]);
  same("then finance answers too", [(await call(9109, ann.token, { ...ask, department: "finance" }))[1].content?.text, aiCalls.at(-1).key], ["own google", "good-google-all1"]);
  same("an empty account is explained", [await link({ provider: "openai", key: "no-credit-12345", model: "gpt-new" }), await call(9109, ann.token, { ...ask, department: "marketing" })], [[200, { saved: true }], [422, { error: "own_quota" }]]);
  same("a voice connects", await link({ provider: "elevenlabs", key: "good-eleven-9876", model: "v1" }), [200, { saved: true }]);
  const [vc, sound] = await call(9108, ann.token, { action: "speak", business_id: A, department: "marketing", text: "Merhaba" });
  same("and speaks", [vc, Buffer.from(sound.audio ?? "", "base64").toString(), aiCalls.at(-1).key], [200, "ID3-sound", "good-eleven-9876"]);
  same("the voice can change without entering the key again", await link({ provider: "elevenlabs", model: "v1" }), [200, { saved: true }]);
  same("a department without a voice says so", await call(9108, ann.token, { action: "speak", business_id: A, department: "hr", text: "x" }), [409, { error: "not_connected" }]);
  const rows = must(await ann.db.from("ai_connections").select("id, department, provider, hint").order("department"));
  same("the team sees which accounts are connected", rows.map((r) => [r.department, r.provider, r.hint]).sort(), [["all", "google", "all1"], ["marketing", "elevenlabs", "9876"], ["marketing", "openai", "2345"]]);
  refused("never where the key is", await ann.db.from("ai_connections").select("secret_id"));
  refused("nor through the server's own function", await ann.db.rpc("connection_use", { p_user: ann.id, p_business: A, p_department: "marketing", p_kind: "text" }));
  refused("nor the Shopify secret", await ann.db.rpc("shopify_config"));
  same("other businesses see nothing", must(await eve.db.from("ai_connections").select("id")).length, 0);
  refused("others cannot remove an account", await eve.db.rpc("connection_remove", { p_id: rows[0].id }), "not_allowed");
  const vault = () => Number(execFileSync("docker", ["exec", "supabase_db_nexo", "psql", "-U", "postgres", "-Atc", "select count(*) from vault.secrets"]).toString());
  const before = vault();
  must(await ann.db.rpc("connection_remove", { p_id: rows[0].id }));
  same("removing an account removes its key", vault(), before - 1);

  // Social media
  const soc = (p, o) => call(9113, p.token, { business_id: A, ...o }), bot = `12345:${"x".repeat(30)}`;
  same("a wrong Buffer key is refused", await soc(ann, { action: "connect", provider: "buffer", key: "buffer-key-wrong" }), [422, { error: "social_key" }]);
  same("strangers cannot connect networks", (await soc(eve, { action: "connect", provider: "buffer", key: "buffer-key-12345" }))[0], 403);
  same("Buffer brings all its accounts", await soc(ann, { action: "connect", provider: "buffer", key: "buffer-key-12345" }), [200, { channels: 4 }]);
  same("a token that is no token never becomes part of an address", await soc(ann, { action: "connect", provider: "telegram", key: "12345:../../getUpdates?x=1", channel: "@cafe_news" }), [422, { error: "social_key" }]);
  same("an unknown Telegram channel is named", await soc(ann, { action: "connect", provider: "telegram", key: bot, channel: "@nobody_here" }), [422, { error: "social_channel" }]);
  same("a Telegram channel connects, also by its link", await soc(ann, { action: "connect", provider: "telegram", key: bot, channel: "https://t.me/cafe_news" }), [200, { channels: 1 }]);
  const nets = must(await ann.db.from("social_connections").select("id, provider, channels").order("provider")), [bf, tg] = nets;
  same("video networks are shown, but not offered", bf.channels.map((c) => [c.network, c.ready]), [["instagram", true], ["twitter", true], ["youtube", false], ["facebook", true]]);
  refused("nobody reads where the key is", await ann.db.from("social_connections").select("secret_id"));
  same("other businesses see no networks", must(await eve.db.from("social_connections").select("id")).length, 0);
  const shout = (channel, o = {}) => soc(ann, { action: "publish", text: "Fresh bread today", targets: [{ connection: bf.id, channel }], ...o });
  const [pc, pr] = await soc(ann, { action: "publish", text: "Fresh bread today", targets: [{ connection: bf.id, channel: "c1" }, { connection: bf.id, channel: "c2" }, { connection: tg.id, channel: "-1001" }] });
  same("each network reports for itself", [pc, pr.results.map((r) => [r.network, r.status])], [200, [["instagram", "failed"], ["twitter", "accepted"], ["telegram", "sent"]]]);
  same("Instagram asks for a picture before anything is sent", pr.results[0].error, "social_image");
  same("Telegram gives the address of the post", pr.results[2].link, "https://t.me/cafe_news/77");
  const picture = `${A}/bread.png`; must(await ann.db.storage.from("social").upload(picture, new Blob([new Uint8Array(20)], { type: "image/png" })));
  same("with a picture Instagram accepts", (await shout("c1", { image: picture }))[1].results[0].status, "accepted");
  const sentTo = socialCalls.filter((c) => c.body.variables?.input?.channelId === "c1").at(-1).body.variables.input;
  same("Buffer gets a link that expires and Instagram's settings", [/token=/.test(sentTo.assets[0].image.url), sentTo.mode, sentTo.schedulingType, sentTo.metadata.instagram.type], [true, "shareNow", "automatic", "post"]);
  same("a scheduled post carries its time", (await shout("c2", { due_at: new Date(Date.now() + 864e5).toISOString() }))[1].results[0].status, "scheduled");
  same("the past is refused", await shout("c2", { due_at: "2020-01-01T10:00:00Z" }), [422, { error: "social_when" }]);
  same("Facebook groups are left to a reminder", [(await shout("c4"))[1].results[0].status, socialCalls.at(-1).body.variables.input.schedulingType], ["accepted", "notification"]);
  same("the network's own reason is passed on", (await shout("c2", { text: "forbidden words" }))[1].results[0].error, "social_refused: Duplicate post");
  same("no pictures of another business", (await shout("c2", { image: `${B}/x.png` }))[0], 400);
  same("no publishing for another business", (await soc(eve, { action: "publish", text: "x", targets: [{ connection: bf.id, channel: "c2" }] }))[0], 403);
  same("the history keeps every attempt", must(await ann.db.from("social_posts").select("status")).length, 7);
  refused("the history cannot be written from the browser", await ann.db.from("social_posts").insert({ business_id: A, network: "x", channel: "x", body: "x", status: "sent" }));
  const beforeSocial = vault(); must(await ann.db.rpc("social_remove", { p_id: tg.id })); same("disconnecting deletes the key", vault(), beforeSocial - 1);
  must(await ann.db.storage.from("social").remove([picture]));

  // Shopify, set up by the administrator
  const boss = await person("boss"), shopLinks = Object.fromEntries(Object.keys(goods).map((k) => [k, `https://shop.example.com/products/${k}`])), hookKey = "shopify-signing-secret";
  same("only administrators set up payment", await call(9110, boss.token, { action: "shopify_save", products: shopLinks, secret: hookKey }), [403, { error: "not_allowed" }]);
  must(await service.from("users").update({ platform_role: "admin" }).eq("id", boss.id).select());
  same("without a store there is no payment", (await call(9112, bob.token, { action: "status" }))[1], { configured: false, method: null });
  same("a wrong product link is named", await call(9110, boss.token, { action: "shopify_save", products: { ...shopLinks, growth: "https://shop.example.com/products/nothing" }, secret: hookKey }), [200, { failed: ["growth"] }]);
  same("addresses inside a network are not read", (await call(9110, boss.token, { action: "shopify_save", products: { ...shopLinks, growth: "https://127.0.0.1/products/growth" }, secret: hookKey }))[1], { failed: ["growth"] });
  same("the signing secret is required", (await call(9110, boss.token, { action: "shopify_save", products: shopLinks }))[1], { error: "shopify_secret" });
  same("the store is connected", await call(9110, boss.token, { action: "shopify_save", products: shopLinks, secret: hookKey }), [200, { saved: true }]);
  const shown = must(await createClient(API_URL, ANON_KEY, noStore).from("site_settings").select("value").eq("key", "payment").single()).value;
  same("visitors see the store's price", [shown.shopify.products.growth.price, shown.shopify.products.growth.currency, JSON.stringify(shown).includes(hookKey)], [49, "EUR", false]);
  same("a plan without a subscription is recognisable", [!!shown.shopify.products.growth.plan, !!shown.shopify.products.professional.plan], [true, false]);
  same("choosing a plan leads to the subscription product", await call(9112, bob.token, { action: "checkout", business_id: B, plan: "growth" }), [200, { url: "https://shop.example.com/products/growth?variant=11&selling_plan=110" }]);
  const hook = async (topic, o, key = hookKey) => { const b = JSON.stringify(o), r = await fetch("http://127.0.0.1:9111", { method: "POST", body: b, headers: { "x-shopify-topic": topic, "x-shopify-hmac-sha256": createHmac("sha256", key).update(b).digest("base64") } }); return [r.status, await r.json()]; };
  const order = (id, o = {}) => ({ id, name: `#${id}`, email: bob.email.toUpperCase(), currency: "EUR", customer: { id: `c${run}` }, processed_at: new Date(Date.now() + id).toISOString(), line_items: [{ variant_id: 11, price: "49.00" }], ...o });
  const state = async () => must(await bob.db.rpc("my_workspaces")).find((w) => w.id === B), inDays = (d) => Math.round((Date.parse(d) - Date.now()) / 864e5), id = run % 1e9;
  same("a forged payment is refused", (await hook("orders/paid", order(id), "wrong"))[0], 401);
  same("a test order opens nothing", await hook("orders/paid", order(id, { test: true })), [200, { ignored: "test order" }]);
  same("other orders of the shop are ignored", await hook("orders/paid", order(id, { line_items: [{ variant_id: 99, price: "5" }] })), [200, { ignored: "no plan in this order" }]);
  same("a paid order opens the account", [await hook("orders/paid", order(id)), ((w) => [w.plan_id, w.status, w.source, w.active])(await state())], [[200, { received: true, result: "applied" }], ["growth", "active", "shopify", true]]);
  const first1 = inDays((await state()).current_period_end);
  check("for one month", first1 >= 28 && first1 <= 31, first1);
  same("a repeated notification changes nothing", [await hook("orders/paid", order(id)), inDays((await state()).current_period_end)], [[200, { received: true, result: "known" }], first1]);
  await hook("orders/paid", order(id + 1, { email: "changed@example.com" }));
  check("the next payment adds a month, known by the customer", inDays((await state()).current_period_end) >= first1 + 28, inDays((await state()).current_period_end));
  must(await service.from("subscriptions").update({ current_period_end: new Date(Date.now() - 2 * 864e5).toISOString() }).eq("business_id", B).select());
  same("two days late is still open", (await state()).active, true);
  must(await service.from("subscriptions").update({ current_period_end: new Date(Date.now() - 4 * 864e5).toISOString() }).eq("business_id", B).select());
  same("four days late is closed", (await state()).active, false);
  same("an unknown address is kept for later", (await hook("orders/paid", order(id + 2, { email: "other@example.com", customer: null })))[1].result, "unmatched");
  refused("a payment needs the right number", await bob.db.rpc("shopify_claim", { p_business: B, p_email: "other@example.com", p_number: "1" }), "claim_none");
  refused("others cannot connect it to this business", await eve.db.rpc("shopify_claim", { p_business: B, p_email: "other@example.com", p_number: String(id + 2) }), "not_allowed");
  must(await bob.db.rpc("shopify_claim", { p_business: B, p_email: "Other@example.com", p_number: String(id + 2) }));
  same("number and address connect it", (await state()).active, true);
  refused("only once", await bob.db.rpc("shopify_claim", { p_business: B, p_email: "other@example.com", p_number: String(id + 2) }), "claim_none");
  await hook("refunds/create", { order_id: id + 2, transactions: [{ kind: "refund", status: "success", amount: "10.00" }] });
  same("a part refund keeps access", (await state()).active, true);
  await hook("refunds/create", { order_id: id + 2, transactions: [{ kind: "refund", status: "success", amount: "39.00" }] });
  same("a full refund ends it", (await state()).active, false);

  // Administration
  const board = must(await boss.db.rpc("admin_dashboard"));
  same("the administrator sees revenue after refunds", board.revenue.reduce((n, r) => n + Number(r.amount), 0), 98);
  same("and that Shopify has reported", !!board.shopify.last_hook, true);
  same("payments are listed", must(await boss.db.rpc("admin_payments")).length, 3);
  for (const [f, a] of [["admin_dashboard"], ["admin_payments"], ["admin_accounts"], ["admin_save_contact", { p: {} }], ["admin_save_limit", { p_max: 1 }], ["admin_suspend", { p_business: B, p_on: true }]]) refused(`customers cannot call ${f}`, await bob.db.rpc(f, a), "not_allowed");
  must(await boss.db.rpc("admin_save_contact", { p: { email: "info@example.com", phone: "+90 1", evil: "x" } }));
  same("contact details are public, unknown fields are dropped", ((v) => [v.email, v.phone, "evil" in v])(must(await createClient(API_URL, ANON_KEY, noStore).from("site_settings").select("value").eq("key", "contact").single()).value), ["info@example.com", "+90 1", false]);
  refused("links must be https", await boss.db.rpc("admin_save_contact", { p: { x: "javascript:alert(1)" } }), "bad_link");
  refused("nobody writes settings directly", await boss.db.from("site_settings").update({ value: {} }).eq("key", "contact").select().then((r) => (r.error || !r.data.length ? { error: { message: "refused" } } : r)));
  must(await boss.db.rpc("admin_suspend", { p_business: A, p_on: true }));
  refused("a suspended business cannot change records", await ann.db.from("expenses").insert({ business_id: A, spent_on: D, amount: 1, category: "rent" }));
  check("but can read them", must(await ann.db.from("expenses").select("id")).length > 0);
  same("and its AI account rests", (await call(9109, ann.token, { ...ask, department: "marketing" }))[1], { error: "subscription_required" });
  must(await boss.db.rpc("admin_suspend", { p_business: A, p_on: false }));
  must(await boss.db.rpc("admin_save_limit", { p_max: 1 }));
  const late = await person("late");
  refused("a full house takes no new customers", await late.db.rpc("create_business", { p_name: "x", p_industry: "retail", p_currency: "EUR", p_opening_balance: 0, p_opening_date: "2026-01-01" }), "capacity_full");
  must(await boss.db.rpc("admin_save_limit", { p_max: 0 }));
  const L = await open(late, "Late shop");
  must(await late.db.from("users").update({ tutorial_done_at: new Date().toISOString() }).eq("id", late.id).select());
  same("customers cannot delete each other", (await call(9110, bob.token, { action: "delete_user", user_id: late.id, email: late.email }))[0], 403);
  same("deleting needs the matching address", (await call(9110, boss.token, { action: "delete_user", user_id: late.id, email: "x" }))[0], 404);
  same("an administrator cannot be deleted", (await call(9110, boss.token, { action: "delete_user", user_id: boss.id, email: boss.email }))[0], 403);
  must(await late.db.storage.from("receipts").upload(`${L}/a.pdf`, new Blob(["%PDF-1.4"], { type: "application/pdf" })));
  same("the administrator deletes a customer", await call(9110, boss.token, { action: "delete_user", user_id: late.id, email: late.email }), [200, { deleted: true }]);
  same("with business and files", [must(await service.from("businesses").select("id").eq("id", L)).length, must(await service.storage.from("receipts").list(L)).length], [0, 0]);
  must(await service.from("shopify_orders").delete().gte("created_at", "2000-01-01").select()); must(await service.from("site_settings").delete().in("key", ["contact", "payment"]).select());
  await service.auth.admin.deleteUser(boss.id); await service.from("contact_requests").delete().eq("name", "Shopify");
  execFileSync("docker", ["exec", "supabase_db_nexo", "psql", "-U", "postgres", "-qc", "delete from private.settings"]);
} finally { procs.forEach((p) => p.kill()); for (const x of [anthropic, stripe, ai, store, social]) x.close(); }

// Leaving
refused("deleting needs the exact name", await ann.db.rpc("delete_business", { p_business: A2, p_name: "second shop" }), "name_mismatch");
must(await ann.db.rpc("delete_business", { p_business: A2, p_name: "Second shop" }));
must(await ann.db.storage.from("receipts").remove([file]));
must(await ann.db.rpc("delete_account"));
same("deleting an account removes its business and records", [must(await service.from("businesses").select("id").eq("id", A)).length, must(await service.from("expenses").select("id").eq("business_id", A)).length, must(await service.from("users").select("id").eq("id", ann.id)).length], [0, 0, 0]);
for (const p of [bob, eve]) await service.auth.admin.deleteUser(p.id);
await service.from("businesses").delete().eq("id", B);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
