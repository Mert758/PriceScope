// Runs against a real Supabase stack (npm run db:start). Covers the workflow, permissions and company isolation.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
before(async () => { [A, B, V, M] = await Promise.all(["owner", "stranger", "viewer", "limited"].map(user)); });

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
  for (const id of [demo, other].filter(Boolean)) await admin.from("companies").delete().eq("id", id);
  for (const u of [A, B, V, M]) await admin.auth.admin.deleteUser(u.id);
});
