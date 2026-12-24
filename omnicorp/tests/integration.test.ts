// Runs against a real Supabase stack (npm run db:start). Covers the workflow, permissions and company isolation.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { zipSync, strToU8 } from "fflate";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const anon = process.env.SUPABASE_ANON_KEY!, service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!anon || !service) throw new Error("Set SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY (npm run test:integration does it for you)");
const admin = createClient(url, service, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function user(name: string) {
  const email = `${name}-${run}@example.com`, c = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password: "password-123", email_confirm: true, user_metadata: { full_name: name } });
  assert.ifError(error);
  assert.ifError((await c.auth.signInWithPassword({ email, password: "password-123" })).error);
  return { c, email, id: data.user!.id };
}
async function call(c: SupabaseClient, fn: string, body: object) {
  const { data, error } = await c.functions.invoke(fn, { body });
  if (error) { const j = await (error as any).context?.json?.().catch(() => null); throw new Error(j?.error ?? error.message); }
  return data;
}
async function finished(c: SupabaseClient, id: string, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    const { data } = await c.from("commands").select("*").eq("id", id).single();
    if (["completed", "failed", "cancelled"].includes(data!.status)) return data!;
  }
  throw new Error("The command did not finish: " + JSON.stringify((await admin.from("tasks").select("number,department_id,status,error").eq("command_id", id)).data));
}
const until = async (f: () => Promise<boolean>, what: string) => { for (let i = 0; i < 120; i++, await sleep(250)) if (await f()) return; throw new Error(`Timed out: ${what}`); };
const rows = async (q: PromiseLike<{ data: any; error: any }>) => { const { data, error } = await q; assert.ifError(error); return data as any[]; };

let A: Awaited<ReturnType<typeof user>>, B: typeof A, V: typeof A, M: typeof A, demo: string, other: string, command: string;
// Stand-in for the AI services and the shop: supabase/functions/.env points AI_MOCK_URL and SHOPIFY_MOCK_URL here (see README).
const standIn = createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)).on("end", () => {
    const u = req.url!, h = req.headers, key = h["x-api-key"] ?? h["xi-api-key"] ?? h["x-goog-api-key"] ?? String(h.authorization ?? "").replace("Bearer ", ""), send = (j: unknown, s = 200) => { res.statusCode = s; res.end(JSON.stringify(j)); };
    if (u.startsWith("/products/")) { const pro = u.includes("pro.js"); return send({ title: pro ? "Pro" : "Starter", variants: [{ id: pro ? 72 : 71, price: pro ? 4990 : 1990 }], selling_plan_groups: [{ selling_plans: [{ id: 700, name: "Every year" }, { id: pro ? 702 : 701, name: "Deliver every month" }] }] }); }
    if (u === "/cart.js") return send({ currency: "EUR" });
    if (!String(key).startsWith("good-key")) return send({ error: { message: "invalid_api_key" } }, 401);
    if (u.startsWith("/v1/models")) return send({ data: [{ id: "gpt-stand-in", display_name: "Stand-in", created: 1 }, { id: "gpt-image", created: 2 }] });
    if (u.startsWith("/v1beta/models?")) return send({ models: [{ name: "models/gemini-stand-in", supportedGenerationMethods: ["generateContent"] }] });
    if (u.startsWith("/v2/voices")) return send({ voices: [{ voice_id: "voice-1", name: "Ada" }], has_more: false });
    if (u.startsWith("/v1/text-to-speech/voice-1")) return res.end("ID3-sound");
    if (u === "/v1/responses") return send({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: '```json\n{"findings":["Checks help."],"recommendations":["Check more."],"risks":[],"document":{"title":"Letter","text":"Dear team, this letter about quality comes from the stand-in."}}\n```' }] }], usage: { input_tokens: 5, output_tokens: 6 } });
    send({}, 404);
  });
});
before(async () => {
  await new Promise<void>((r) => standIn.listen(4910, "0.0.0.0", r)); [A, B, V, M] = await Promise.all(["owner", "stranger", "viewer", "limited"].map(user)); });

test("demo company: the whole workflow from command to report", async () => {
  demo = (await call(A.c, "orchestrator", { action: "demo" })).company_id;
  assert.equal((await call(A.c, "orchestrator", { action: "demo" })).company_id, demo, "a second call opens the same company");
  command = (await call(A.c, "orchestrator", { action: "demo_command", company_id: demo })).command_id;
  const done = await finished(A.c, command);
  assert.equal(done.status, "completed", done.error);
  const tasks = await rows(A.c.from("tasks").select("*").eq("command_id", command));
  assert.ok(tasks.length >= 13 && tasks.every((t) => t.status === "completed"), JSON.stringify(tasks.map((t) => [t.department_id, t.status, t.error])));
  // No department starts before the ones it depends on have finished.
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  for (const d of await rows(A.c.from("task_dependencies").select("*").in("task_id", tasks.map((t) => t.id))))
    assert.ok(byId[d.task_id].started_at >= byId[d.depends_on].completed_at, `T-${byId[d.task_id].number} started too early`);
  const [conflict] = await rows(A.c.from("conflicts").select("*").eq("command_id", command));
  assert.equal(conflict.figure, "marketing_budget"); assert.equal(conflict.status, "resolved");
  assert.equal(tasks.filter((t) => t.kind === "clarification").length, 1);
  const shared = await rows(A.c.from("shared_items").select("*").eq("command_id", command));
  assert.ok(shared.some((s) => s.kind === "request") && shared.some((s) => s.kind === "finding") && shared.some((s) => s.kind === "correction"));
  const [report] = await rows(A.c.from("company_reports").select("*").eq("command_id", command));
  assert.equal(report.engine, "rules"); assert.ok(report.content.is_demo && report.content.sections.length >= 12);
  assert.ok(report.content.sections.some((s: any) => s.findings.some((f: any) => f.basis === "document")), "documents are quoted");
  const steps = await rows(A.c.from("subtasks").select("*").in("task_id", tasks.map((t) => t.id)));
  assert.ok(steps.length === tasks.length * 6 && steps.every((s) => s.status !== "pending"));
});

test("other companies stay invisible and untouchable", async () => {
  other = (await B.c.rpc("create_company", { p_name: "Other" })).data;
  assert.ok(other);
  for (const t of ["companies", "company_members", "department_configs", "projects", "commands", "tasks", "subtasks", "task_dependencies", "department_reports", "shared_items", "conflicts", "company_reports", "approvals", "company_documents", "knowledge_chunks", "business_records", "ai_model_configs", "ai_calls", "activity_logs"]) {
    const { data, error } = await B.c.from(t).select("*").eq(t === "companies" ? "id" : t === "subtasks" ? "company_id" : "company_id", demo);
    assert.ifError(error); assert.equal(data!.length, 0, t);
  }
  for (const body of [{ action: "submit", company_id: demo, text: "Reduce expenses" }, { action: "run", command_id: command }, { action: "cancel_command", command_id: command }, { action: "report", company_id: demo, type: "full" }])
    await assert.rejects(call(B.c, "orchestrator", body), /not found/i);
  await assert.rejects(call(B.c, "ai", { action: "test", company_id: demo }), /not found/i);
  assert.ok((await B.c.from("business_records").insert({ company_id: demo, department_id: 2, data: {} })).error);
  assert.equal((await B.c.rpc("search_knowledge", { p_company: demo, p_query: "supplier" })).data.length, 0);
  const [doc] = await rows(A.c.from("company_documents").select("storage_path").eq("company_id", demo).limit(1));
  assert.ok((await B.c.storage.from("company-documents").download(doc.storage_path)).error, "a stranger cannot download");
  assert.ifError((await A.c.storage.from("company-documents").download(doc.storage_path)).error);
  // Without signing in nothing is readable.
  const nobody = createClient(url, anon, { auth: { persistSession: false } });
  assert.ok((await nobody.from("companies").select("*")).error);
});

test("nobody can forge workflow data from the browser", async () => {
  const [t] = await rows(A.c.from("tasks").select("id").eq("command_id", command).limit(1));
  for (const r of [
    A.c.from("tasks").update({ status: "completed" }).eq("id", t.id), A.c.from("approvals").insert({ company_id: demo, kind: "publish", title: "x", reason: "x", consequences: "x" }), A.c.from("commands").update({ status: "completed" }).eq("id", command),
    A.c.from("company_reports").insert({ company_id: demo, type: "full", title: "x", content: {}, engine: "rules" }), A.c.from("activity_logs").delete().eq("company_id", demo), A.c.from("companies").update({ is_demo: false }).eq("id", demo),
    A.c.from("ai_model_secrets").select("*"), A.c.from("ai_cache").select("*"), A.c.from("company_members").update({ role: "owner" }).eq("company_id", demo), A.c.from("ai_model_configs").update({ endpoint: "http://x" }).eq("company_id", demo),
  ]) assert.ok((await r).error);
  assert.ok((await A.c.rpc("claim_ready_tasks", { p_command: command, p_limit: 1 })).error);
});

test("roles: invitations, viewer and department limits", async () => {
  assert.ifError((await A.c.rpc("invite_member", { p_company: demo, p_email: V.email, p_role: "viewer" })).error);
  assert.ifError((await A.c.rpc("invite_member", { p_company: demo, p_email: M.email.toUpperCase(), p_role: "member", p_departments: [5, 6] })).error);
  assert.ok((await B.c.rpc("invite_member", { p_company: demo, p_email: B.email, p_role: "admin" })).error);
  for (const u of [V, M]) { const { data } = await u.c.rpc("my_invitations"); assert.equal(data[0].company_name, "NOVATECH"); assert.ifError((await u.c.rpc("accept_invitation", { p_id: data[0].id })).error); }
  assert.equal((await rows(V.c.from("tasks").select("id").eq("company_id", demo))).length > 10, true);
  await assert.rejects(call(V.c, "orchestrator", { action: "submit", company_id: demo, text: "Reduce expenses" }), /role/);
  assert.ok((await V.c.from("business_records").insert({ company_id: demo, department_id: 2, data: {} })).error);
  const seen = new Set((await rows(M.c.from("department_reports").select("department_id").eq("company_id", demo))).map((r) => r.department_id));
  assert.deepEqual([...seen].sort(), [5, 6]);
  assert.equal((await rows(M.c.from("company_reports").select("id").eq("company_id", demo))).length, 0);
  assert.equal((await rows(M.c.from("business_records").select("id").eq("company_id", demo).eq("department_id", 2))).length, 0);
  assert.ok((await M.c.from("business_records").insert({ company_id: demo, department_id: 2, data: {} })).error);
  assert.ifError((await M.c.from("business_records").insert({ company_id: demo, department_id: 5, data: { name: "x" } })).error);
  assert.ok((await M.c.rpc("update_member", { p_company: demo, p_user: M.id, p_role: "admin" })).error);
  assert.ok((await A.c.rpc("remove_member", { p_company: demo, p_user: A.id })).error, "the owner stays");
  const id = (await call(M.c, "orchestrator", { action: "submit", company_id: demo, text: "Reduce expenses" })).command_id;
  await finished(A.c, id);
  assert.deepEqual((await rows(A.c.from("tasks").select("department_id").eq("command_id", id))).map((t) => t.department_id), [5]);
});

test("answers change the result; an empty company gets questions, not invented figures", async () => {
  const id = (await call(B.c, "orchestrator", { action: "submit", company_id: other, text: "Launch a new product in Germany" })).command_id;
  await finished(B.c, id);
  const newest = async () => (await rows(B.c.from("company_reports").select("content").eq("command_id", id).order("created_at", { ascending: false })))[0].content;
  const first = await newest(), asked = first.unresolved.map((u: any) => u.param).filter(Boolean);
  for (const p of ["budget", "unit_price", "unit_cost", "monthly_units"]) assert.ok(asked.includes(p), `${p}: ${asked}`);
  await assert.rejects(call(B.c, "orchestrator", { action: "answer", command_id: id, params: { budget: -5 } }), /above 0/);
  await call(B.c, "orchestrator", { action: "answer", command_id: id, params: { budget: 100000, unit_price: 50, unit_cost: 20, monthly_units: 1000 } });
  await finished(B.c, id);
  const second = await newest();
  assert.ok(!second.unresolved.some((u: any) => u.param === "budget"));
  assert.match(JSON.stringify(second), /leaves \$30 after \$20/);
  await assert.rejects(call(B.c, "orchestrator", { action: "submit", company_id: other, text: "qwerty" }), /could not tell/);
});

test("review mode waits for a person; plan mode does not start", async () => {
  const id = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Hire a new support agent", mode: "review" })).command_id;
  const waiting = () => rows(A.c.from("tasks").select("*").eq("command_id", id).eq("status", "needs_approval"));
  await until(async () => (await waiting()).length > 0, "first approval");
  await sleep(1500);
  const all = await rows(A.c.from("tasks").select("*").eq("command_id", id));
  assert.ok(all.some((t) => t.status === "waiting"), "dependent tasks wait");
  for (let i = 0; i < 40; i++) {
    const open = await rows(A.c.from("approvals").select("*").eq("command_id", id).eq("status", "pending"));
    for (const a of open) { await call(A.c, "orchestrator", { action: "decide_approval", approval_id: a.id, approve: true }); await assert.rejects(call(A.c, "orchestrator", { action: "decide_approval", approval_id: a.id, approve: true }), /already/); }
    const { data } = await A.c.from("commands").select("status").eq("id", id).single();
    if (data!.status === "completed") break;
    await sleep(300);
  }
  assert.equal((await finished(A.c, id)).status, "completed");

  const p = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Reduce expenses", mode: "plan_only", deadline: "2027-06-30" })).command_id;
  await sleep(1000);
  let tasks = await rows(A.c.from("tasks").select("*").eq("command_id", p));
  assert.ok(tasks.every((t) => ["pending", "waiting"].includes(t.status) && t.deadline));
  await call(A.c, "orchestrator", { action: "task_update", task_id: tasks[0].id, title: "New title", priority: "urgent" });
  const mk = tasks.find((t) => t.department_id === 5);
  await call(A.c, "orchestrator", { action: "task_reassign", task_id: mk.id, department_id: 18 });
  await assert.rejects(call(A.c, "orchestrator", { action: "task_reassign", task_id: mk.id, department_id: 2 }), /already has/);
  await call(A.c, "orchestrator", { action: "task_cancel", task_id: tasks.find((t) => t.department_id === 12).id });
  await call(A.c, "orchestrator", { action: "start", command_id: p });
  assert.equal((await finished(A.c, p)).status, "completed");
  tasks = await rows(A.c.from("tasks").select("*").eq("command_id", p));
  assert.equal(tasks.find((t) => t.department_id === 12).status, "cancelled");
  await call(A.c, "orchestrator", { action: "task_retry", task_id: tasks.find((t) => t.department_id === 12).id, note: "Look at the CRM seats" });
  await finished(A.c, p);
  assert.ok((await rows(A.c.from("tasks").select("status").eq("command_id", p))).every((t) => t.status === "completed"));
});

test("external actions end in an approval and are never executed", async () => {
  const id = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Prepare a marketing campaign and send the newsletter to all customers" })).command_id;
  await finished(A.c, id);
  const [a] = await rows(A.c.from("approvals").select("*").eq("command_id", id));
  assert.equal(a.kind, "send_email");
  await assert.rejects(call(M.c, "orchestrator", { action: "decide_approval", approval_id: a.id, approve: true }), /role/);
  assert.match((await call(A.c, "orchestrator", { action: "decide_approval", approval_id: a.id, approve: true })).outcome, /Nothing was executed/);
});

test("documents: upload, read, search, restrict, delete", async () => {
  const add = async (c: SupabaseClient, name: string, bytes: Uint8Array, extra = {}) => {
    const u = await call(c, "knowledge", { action: "create", company_id: demo, name, size: bytes.length, category: "supplier", ...extra });
    assert.ifError((await c.storage.from("company-documents").uploadToSignedUrl(u.path, u.token, new Blob([bytes as any]))).error);
    await call(c, "knowledge", { action: "ingest", document_id: u.document_id });
    return u.document_id as string;
  };
  const docx = zipSync({ "word/document.xml": strToU8("<w:document><w:body><w:p><w:r><w:t>Zanzibar agreement &amp; terms</w:t></w:r></w:p></w:body></w:document>") });
  const xlsx = zipSync({ "xl/sharedStrings.xml": strToU8("<sst><si><t>Quokka</t></si></sst>"), "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row></sheetData></worksheet>') });
  const pdf = strToU8(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 47>>stream\nBT /F1 18 Tf 20 50 Td (Platypus invoice) Tj ET \nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
  const search = async (c: SupabaseClient, q: string) => (await rows(c.rpc("search_knowledge", { p_company: demo, p_query: q }))).map((r) => r.content).join();
  const d1 = await add(A.c, "terms.docx", docx); await add(A.c, "stock.xlsx", xlsx); await add(A.c, "invoice.pdf", pdf);
  await add(A.c, "secret.txt", strToU8("Wombat salaries"), { allowed_departments: [4] });
  assert.match(await search(A.c, "zanzibar"), /Zanzibar agreement & terms/); assert.match(await search(A.c, "quokka"), /Quokka \| 42/); assert.match(await search(A.c, "platypus"), /Platypus invoice/);
  assert.match(await search(A.c, "wombat"), /Wombat/); assert.equal(await search(M.c, "wombat"), "", "hidden from other departments");
  assert.equal(await search(A.c, "' | ) !! :*"), "");
  await assert.rejects(add(A.c, "virus.exe", strToU8("x")), /Only PDF/);
  await assert.rejects(add(A.c, "broken.docx", strToU8("not a zip")), /could not be read/);
  assert.equal((await call(M.c, "knowledge", { action: "remove", document_id: d1 })).deleted, false, "members ask for approval");
  const [a] = await rows(A.c.from("approvals").select("*").eq("company_id", demo).eq("kind", "delete_data"));
  await call(A.c, "orchestrator", { action: "decide_approval", approval_id: a.id, approve: true });
  assert.equal(await search(A.c, "zanzibar"), "");
});

test("AI: connection, use, cache, flagged numbers and fallback (stand-in model server)", async () => {
  let calls = 0, mode: "good" | "bad" | "slow" = "good", auth = "";
  const srv = createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d)).on("end", () => {
      auth = req.headers.authorization ?? "";
      if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "stand-in:1b", size: 1e9 }] }));
      calls++;
      if (mode === "bad") return res.end(JSON.stringify({ message: { content: "sorry, no JSON" } }));
      const j = JSON.parse(b), props = Object.keys(j.format.properties);
      const content = props.includes("summary") ? { summary: ["Decide soon.", "Costs can fall."] } : props.includes("departments") ? { intent: "general", departments: [{ slug: "it", objective: "Check it" }] } : { ...(props.includes("document") ? { document: { title: "Letter", text: "Dear customer, this letter was written by the stand-in model for the test." } } : {}), findings: ["Growth of 777777 is certain."], recommendations: ["Talk to the owner."], risks: [] };
      res.end(JSON.stringify({ message: { content: JSON.stringify(content) }, prompt_eval_count: 100, eval_count: 20 }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "0.0.0.0", r));
  try {
    const gateway = process.env.HOST_FROM_CONTAINER ?? execFileSync("docker", ["network", "inspect", "supabase_network_omnicorp", "-f", "{{(index .IPAM.Config 0).Gateway}}"]).toString().trim();
    const endpoint = `http://${gateway}:${(srv.address() as any).port}`, id = { company_id: demo };
    await assert.rejects(call(A.c, "ai", { action: "save", ...id, provider: "ollama", endpoint: "http://169.254.169.254/", model: "x" }), /not allowed/);
    await assert.rejects(call(M.c, "ai", { action: "save", ...id, provider: "ollama", endpoint, model: "x" }), /role/);
    await call(A.c, "ai", { action: "save", ...id, provider: "ollama", endpoint, model: "stand-in:1b", api_key: "secret-key" });
    const t = await call(A.c, "ai", { action: "test", ...id });
    assert.equal(t.status, "online", t.message); assert.equal(t.models.length, 1); assert.equal(auth, "Bearer secret-key");
    const cfg = (await rows(A.c.from("ai_model_configs").select("*").eq("company_id", demo)))[0];
    assert.ok(cfg.has_key && !JSON.stringify(cfg).includes("secret-key"));
    assert.ifError((await A.c.from("ai_model_configs").update({ enabled: true }).eq("company_id", demo)).error);
    const go = async (text: string) => { const x = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text })).command_id; return finished(A.c, x); };
    const one = await go("Improve quality control"); assert.equal(one.engine, "rules+ai");
    const tasks = await rows(A.c.from("tasks").select("*").eq("command_id", one.id));
    assert.ok(tasks.every((x) => x.review_status === "flagged"), "invented number is flagged");
    const n = calls; await go("Improve quality control"); assert.equal(calls, n, "the second run comes from the cache");
    const vague = await go("Something is odd with the printers"); assert.equal(vague.engine, "rules+ai");
    const solo = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Write a friendly birthday letter", departments: ["support"] })).command_id; await finished(A.c, solo);
    const [w] = await rows(A.c.from("department_reports").select("output").eq("command_id", solo)); assert.equal(w.output.document.by, "ai"); assert.match(w.output.document.lines[0].p, /stand-in model/);
    mode = "bad"; await call(A.c, "ai", { action: "clear_cache", ...id });
    const two = await go("Improve quality control"); assert.equal(two.status, "completed"); assert.equal(two.engine, "rules");
    const [r] = await rows(A.c.from("company_reports").select("engine, content").eq("command_id", two.id));
    assert.equal(r.engine, "rules"); assert.match(JSON.stringify(r.content), /AI model was not available/);
    assert.equal((await call(A.c, "ai", { action: "save", ...id, provider: "ollama", endpoint: endpoint + "/other", model: "m" })).key_removed, true);
  } finally { srv.close(); }
});

test("a job for one department delivers a finished document", async () => {
  const send = (job: object, c = A.c) => call(c, "orchestrator", { action: "submit", company_id: demo, job });
  const id = (await send({ id: "sales.quote", lang: "tr", inputs: { customer: "Ada", item: "Lamba", qty: "10", price: "100", vat: "20", evil: "x" } })).command_id;
  assert.equal((await finished(A.c, id)).status, "completed");
  const r = await rows(A.c.from("department_reports").select("department_id, output").eq("command_id", id));
  assert.equal((await rows(A.c.from("tasks").select("title").eq("command_id", id)))[0].title, "Fiyat teklifi hazırla");
  assert.equal(r.length, 1); assert.equal(r[0].department_id, 6); assert.match(JSON.stringify(r[0].output.document), /Toplam: €1\.200/); assert.ok(!JSON.stringify(r).includes("evil"));
  const [rep] = await rows(A.c.from("company_reports").select("content").eq("command_id", id)); assert.equal(rep.content.documents.length, 1);
  await assert.rejects(send({ id: "sales.quote", inputs: { customer: "Ada" } }), /required/); await assert.rejects(send({ id: "nope" }), /Unknown job/);
  await assert.rejects(send({ id: "finance.cash", inputs: {} }, M.c), /No department|access/i);
});

test("subscription: trial end, reading only, Shopify payment, refund, claim", async () => {
  const P = await user("payer"), Q = await user("other-payer"), secret = "shpss_test_secret";
  const company = (await P.c.rpc("create_company", { p_name: "Paying" })).data as string; assert.ok(company);
  assert.ok((await A.c.rpc("admin_dashboard")).error, "nobody but the administrator"); await assert.rejects(call(A.c, "platform", { action: "shop", products: {} }), /administrator/);
  await admin.from("platform_admins").insert({ user_id: A.id }); const save = (o: object) => call(A.c, "platform", { action: "shop", products: { starter: "https://shop.example.com/products/starter", pro: "https://shop.example.com/products/pro" }, secret, ...o });
  await assert.rejects(save({ products: { starter: "http://10.0.0.1/products/x" } }), /not a link/); await assert.rejects(save({ products: { starter: "https://shop.example.com/products/starter", pro: "https://shop.example.com/products/starter" } }), /its own product/);
  const saved = await save({}); assert.equal(saved.products.pro.price, 49.9); assert.equal(saved.products.pro.plan, "702");
  const info = (await createClient(url, anon).rpc("site_info")).data; assert.ok(info.selling && info.plans.find((p: any) => p.id === "pro").shop.price === 49.9 && !JSON.stringify(info).includes("secret") && !JSON.stringify(info).includes("variant"));
  await admin.from("subscriptions").update({ paid_until: new Date(Date.now() - 1000).toISOString() }).eq("user_id", P.id);
  assert.equal((await P.c.rpc("company_access", { p_company: company })).data, false); assert.equal((await rows(P.c.from("companies").select("id").eq("id", company))).length, 1, "reading stays possible");
  assert.ok((await P.c.from("business_records").insert({ company_id: company, department_id: 2, data: {} })).error); await assert.rejects(call(P.c, "orchestrator", { action: "submit", company_id: company, text: "Reduce expenses" }), /Access has ended/); assert.ok((await P.c.rpc("create_company", { p_name: "x" })).error);
  assert.match((await call(P.c, "platform", { action: "buy", plan: "pro" })).url, /shop\.example\.com\/products\/pro\?variant=72&selling_plan=702/); await assert.rejects(call(P.c, "platform", { action: "buy", plan: "business" }), /cannot be bought/);
  const hook = async (topic: string, body: object, key = secret) => { const raw = JSON.stringify(body), r = await fetch(`${url}/functions/v1/shopify-webhook`, { method: "POST", headers: { "x-shopify-topic": topic, "x-shopify-hmac-sha256": createHmac("sha256", key).update(raw).digest("base64") }, body: raw }); return { s: r.status, b: await r.json() }; };
  const order = (id: number, email: string, variant = 72, extra = {}) => ({ id, name: `#${id}`, email, currency: "EUR", customer: { id: id * 10 }, line_items: [{ variant_id: variant, price: "49.90" }], ...extra }), n = Date.now() % 1e9;
  assert.equal((await hook("orders/paid", order(n, P.email), "wrong")).s, 401); assert.deepEqual((await hook("orders/paid", order(n, P.email, 999))).b, { ignored: "no plan in this order" }); assert.ok((await hook("orders/paid", order(n, P.email, 72, { test: true }))).b.ignored);
  assert.equal((await hook("orders/paid", order(n, P.email.toUpperCase()))).b.result, "applied"); assert.equal((await hook("orders/paid", order(n, P.email))).b.result, "known", "a repeated message counts once");
  let mine = (await P.c.rpc("my_account")).data; assert.ok(mine.open && mine.status === "active" && mine.plan === "pro"); const until = Date.parse(mine.paid_until); assert.ok(until > Date.now() + 27 * 864e5 && until < Date.now() + 32 * 864e5);
  await hook("orders/paid", { ...order(n + 1, "changed@example.com"), customer: { id: n * 10 } }); mine = (await P.c.rpc("my_account")).data; assert.ok(Date.parse(mine.paid_until) > until + 27 * 864e5, "the renewal adds a month, found by the shop's customer");
  await hook("refunds/create", { order_id: n + 1, transactions: [{ kind: "refund", status: "success", amount: "10.00" }] }); assert.ok((await P.c.rpc("my_account")).data.open, "a small refund changes nothing");
  await hook("refunds/create", { order_id: n + 1, transactions: [{ kind: "refund", status: "success", amount: "39.90" }] }); assert.equal((await P.c.rpc("my_account")).data.open, false);
  assert.equal((await hook("orders/paid", order(n + 2, "elsewhere@example.com", 71))).b.result, "unmatched"); assert.equal((await Q.c.rpc("shopify_claim", { p_email: "elsewhere@example.com", p_number: "#1" })).data, false); assert.equal((await Q.c.rpc("shopify_claim", { p_email: "Elsewhere@example.com", p_number: String(n + 2) })).data, true);
  assert.equal((await Q.c.rpc("my_account")).data.plan, "starter"); assert.equal((await P.c.rpc("shopify_claim", { p_email: "elsewhere@example.com", p_number: String(n + 2) })).data, false, "one payment, one account");
  for (let i = 0; i < 9; i++) await Q.c.rpc("shopify_claim", { p_email: "x@example.com", p_number: String(i) }); assert.ok((await Q.c.rpc("shopify_claim", { p_email: "x@example.com", p_number: "99" })).error, "guessing is limited");
  await Q.c.rpc("create_company", { p_name: "One" }); assert.match((await Q.c.rpc("create_company", { p_name: "Two" })).error!.message, /plan includes 1/);
  const d = (await A.c.rpc("admin_dashboard")).data; assert.ok(d.accounts >= 4 && d.revenue.length && !JSON.stringify(d).includes("secret_id") && !JSON.stringify(d).includes(secret));
  assert.ifError((await A.c.rpc("admin_set_account", { p_user: P.id, p_plan: "business", p_until: null, p_open_end: true, p_suspended: false })).error); mine = (await P.c.rpc("my_account")).data; assert.ok(mine.open && mine.plan === "business" && mine.source === "manual");
  assert.ifError((await A.c.rpc("admin_set_account", { p_user: P.id, p_plan: "business", p_until: null, p_open_end: true, p_suspended: true })).error); assert.equal((await P.c.rpc("my_account")).data.open, false);
  assert.ok((await P.c.rpc("admin_set_account", { p_user: P.id, p_plan: "business", p_until: null, p_open_end: true, p_suspended: false })).error); assert.ok((await P.c.from("subscriptions").select("*")).error); assert.ok((await P.c.from("site_settings").select("*")).error); assert.ok((await P.c.from("platform_admins").insert({ user_id: P.id })).error);
  assert.ifError((await A.c.rpc("admin_save_contact", { p: { email: "hello@example.com", phone: "+49 1", evil: "x" } })).error); assert.deepEqual((await P.c.rpc("site_info")).data.contact, { email: "hello@example.com", phone: "+49 1" });
  assert.ifError((await createClient(url, anon).rpc("send_contact", { p_name: "V", p_email: "v@example.com", p_message: "Hi" })).error); assert.ok((await A.c.rpc("admin_requests")).data.some((r: any) => r.message === "Hi"));
  await call(A.c, "platform", { action: "shop", off: true }); await admin.from("site_settings").update({ value: {} }).eq("key", "contact"); await admin.from("contact_requests").delete().gt("id", 0); await admin.from("shopify_orders").delete().neq("id", ""); await admin.from("platform_admins").delete().eq("user_id", A.id); await admin.from("companies").delete().eq("created_by", Q.id); await admin.from("companies").delete().eq("id", company); for (const u of [P, Q]) await admin.auth.admin.deleteUser(u.id);
});

test("own AI accounts per department", async () => {
  const conn = (o: object, c = A.c) => call(c, "connections", { company_id: demo, ...o });
  await assert.rejects(conn({ action: "check", provider: "anthropic", key: "wrong-key-000" }), /does not accept/); await assert.rejects(conn({ action: "check", provider: "anthropic", key: "good-key-1234" }, M.c), /role/); await assert.rejects(conn({ action: "check", provider: "anthropic", key: "good-key-1234" }, B.c), /not found/i);
  for (const provider of ["anthropic", "openai", "google"]) assert.ok((await conn({ action: "check", provider, key: "good-key-1234" })).options.length, provider);
  await assert.rejects(conn({ action: "connect", department_id: 17, provider: "openai", model: "gpt-9", key: "" }), /Paste the key/); await conn({ action: "connect", department_id: 17, provider: "openai", model: "gpt-stand-in", key: "good-key-1234" }); await conn({ action: "connect", department_id: 5, provider: "elevenlabs", model: "voice-1", key: "good-key-9999" });
  const list = await rows(A.c.from("ai_connections").select("id, department_id, provider, hint")); assert.deepEqual(list.map((c) => [c.department_id, c.hint]).sort(), [[17, "1234"], [5, "9999"]].sort()); assert.ok((await A.c.from("ai_connections").select("secret_id")).error, "no way to the key"); assert.equal((await rows(B.c.from("ai_connections").select("id"))).length, 0);
  const id = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Write a letter about quality", departments: ["quality"] })).command_id; await finished(A.c, id);
  const [r] = await rows(A.c.from("department_reports").select("output, engine").eq("command_id", id)); assert.equal(r.engine, "rules+ai"); assert.equal(r.output.document.by, "ai"); assert.ok(r.output.findings.some((f: any) => f.source === "gpt-stand-in"));
  const other = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Look at the stock", departments: ["logistics"] })).command_id; assert.equal((await finished(A.c, other)).engine, "rules", "other departments do not use this account");
  assert.equal(Buffer.from((await conn({ action: "speak", department_id: 5, text: "Hello" })).audio, "base64").toString(), "ID3-sound"); await assert.rejects(conn({ action: "speak", department_id: 6, text: "Hello" }), /No voice/); await assert.rejects(conn({ action: "speak", department_id: 5, text: "x".repeat(2501) }), /2,500/);
  const before = (await admin.rpc("connection_use", { p_company: demo, p_department: 17, p_kind: "text" })).data; assert.equal(before[0].secret, "good-key-1234"); assert.ifError((await A.c.from("ai_connections").delete().eq("company_id", demo)).error); assert.equal((await rows(A.c.from("ai_connections").select("id"))).length, 0);
});

test("cancelling stops a command", async () => {
  const id = (await call(A.c, "orchestrator", { action: "submit", company_id: demo, text: "Analyze my company", mode: "plan_only" })).command_id;
  await call(A.c, "orchestrator", { action: "cancel_command", command_id: id });
  assert.ok((await rows(A.c.from("tasks").select("status").eq("command_id", id))).every((t) => t.status === "cancelled"));
  await assert.rejects(call(A.c, "orchestrator", { action: "start", command_id: id }), /already/);
});

test("company-wide report", async () => {
  for (const type of ["full", "financial"]) {
    const { report_id } = await call(A.c, "orchestrator", { action: "report", company_id: demo, type });
    const [r] = await rows(A.c.from("company_reports").select("*").eq("id", report_id));
    assert.ok(r.content.sections.length >= 2);
  }
});
after(async () => {
  standIn.close();
  for (const id of [demo, other].filter(Boolean)) await admin.from("companies").delete().eq("id", id);
  for (const u of [A, B, V, M]) await admin.auth.admin.deleteUser(u.id);
});
