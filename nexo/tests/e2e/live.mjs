// A real account against the local Supabase stack, from sign-up to deletion.
// Needs: npm run db:start, and npm run dev with .env.development.local pointing at the local stack.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { URL_, num, serveFunctions, suite } from "./lib.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const s = JSON.parse(execFileSync(`${root}node_modules/.bin/supabase`, ["status", "-o", "json"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().replace(/^[^{]*/, ""));
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(s.API_URL)) throw new Error("Refusing to run against anything but a local stack");
const service = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const email = `owner-${Date.now()}@example.com`, password = "a long enough one", next = "another long one!";

/** The newest link in the local mailbox for this address. */
async function mailLink(n) {
  for (let i = 0; i < 40; i++) {
    const { messages } = await (await fetch(`${s.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length >= n) {
      const { HTML } = await (await fetch(`${s.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
      return /href="([^"]+)"/.exec(HTML)[1].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no e-mail arrived");
}

await suite("live", async ({ page, step, ok }) => {
  await serveFunctions(page, root, s, { signup: {}, "ai-analyst": { ANTHROPIC_API_KEY: "" }, billing: { STRIPE_SECRET_KEY: "" } });
  const d = page.getByRole("dialog");
  const kpi = async (label) => num(await page.locator("dl.panel > div", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd").first().innerText());
  const nav = async (name) => { await page.getByRole("complementary").getByRole("link", { name }).first().click(); };

  await step("closed without a login", async () => {
    for (const p of ["app", "app/financials"]) { await page.goto(`${URL_}/${p}`); await page.waitForURL("**/login"); }
    await page.goto(`${URL_}/admin`); await page.getByRole("heading", { name: "Admin login" }).waitFor();
  });
  await step("sign-up validates its fields", async () => {
    await page.goto(`${URL_}/signup`);
    await page.getByRole("button", { name: "Create account" }).click();
    ok("three field errors", (await page.getByText("Please fill in this field").count()) === 3);
    await page.getByLabel("Your name").fill("Olive Owner"); await page.getByLabel("E-mail").fill(email); await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("Use at least 10 characters").waitFor();
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("Please accept the terms").waitFor();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
  });
  await step("the account opens at once, a business is created", async () => {
    await page.getByRole("heading", { name: "Set up your business" }).waitFor();
    await page.getByLabel("Business name").fill("Olive's Bistro"); await page.getByLabel("Industry").selectOption("restaurant"); await page.getByLabel("Currency").selectOption("EUR"); await page.getByLabel("Opening cash balance").fill("5000");
    await page.getByRole("button", { name: "Create business" }).click();
    await page.getByText("Add your first records").waitFor();
  });
  await step("the tour opens on the first login, can be skipped, and never comes back by itself", async () => {
    const tour = page.getByRole("dialog", { name: "Welcome to NEXO" });
    await tour.waitFor(); await tour.getByRole("button", { name: "Skip" }).click(); await tour.waitFor({ state: "detached" });
    await page.waitForLoadState("networkidle"); await page.reload(); await page.getByText("Add your first records").waitFor(); await page.waitForTimeout(500);
    ok("no tour after a reload", !(await page.getByRole("dialog").count()));
    await page.getByRole("button", { name: "Show the tour" }).click();
    for (const h of ["Welcome to NEXO", "Bring in your figures", "See where you stand", "Ask questions", "Decide", "Connect your own AI accounts"]) { await page.getByRole("dialog", { name: h }).waitFor(); await page.getByRole("dialog").getByRole("button", { name: /Next|Finish/ }).click(); }
    ok("the tour ends", !(await page.getByRole("dialog").count()));
  });
  const upload = async (kind) => {
    await nav("Import data");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${kind} (CSV)` }).click()]);
    await page.locator("#file").setInputFiles(await file.path().then((path) => import("node:fs").then((fs) => ({ name: `${kind}.csv`, mimeType: "text/csv", buffer: fs.readFileSync(path) }))));
    await page.getByRole("button", { name: /^Import \d+ records$/ }).click();
    await page.getByText(/records imported/).waitFor();
  };
  await step("sample files import into the database and fill every page", async () => {
    for (const k of ["Products", "Sales", "Expenses", "Invoices"]) await upload(k);
    await nav("Dashboard");
    ok("revenue", (await kpi("Revenue")) > 20_000);
    ok("customers", (await kpi("Active customers")) > 20);
    for (const n of ["Products", "Customers", "Cash flow", "Reports", "Recommendations", "Financials"]) { await nav(n); await page.waitForLoadState("networkidle"); ok(n, (await page.locator("main").innerText()).length > 300); }
    await upload("Customers");
    const { data: u } = await service.from("users").select("id").eq("email", email).single(), { data: m } = await service.from("memberships").select("business_id").eq("user_id", u.id).single();
    const { data: people } = await service.from("customers").select("name").eq("business_id", m.business_id);
    ok("customers known from sales are not added twice", people.length > 100 && people.length <= 140, String(people.length));
  });
  await step("an expense with a receipt", async () => {
    await nav("Expenses");
    await page.getByRole("button", { name: "Add expense" }).click();
    await d.getByLabel("Amount").fill("12.5"); await d.getByLabel("Vendor").fill("Copy shop");
    await d.getByLabel(/Receipt/).setInputFiles(`${root}tests/fixtures/scan.pdf`);
    await d.getByRole("button", { name: "Save" }).click(); await d.waitFor({ state: "hidden" });
    await page.reload();
    await page.getByLabel("Search vendor or description").fill("copy");
    await page.getByRole("cell", { name: "€12.50" }).waitFor();
    const { data: row } = await service.from("expenses").select("receipt_path").eq("vendor", "Copy shop").order("created_at", { ascending: false }).limit(1).single();
    ok("the file is stored", !(await service.storage.from("receipts").download(row.receipt_path)).error);
    const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "View receipt" }).click()]);
    await tab.close();
  });
  await step("without keys, AI and payments say what is missing", async () => {
    await nav("AI analyst");
    await page.getByRole("button", { name: "Which expenses increased?" }).click();
    await page.getByText("Operating expenses are").waitFor();
    await page.getByText("No language model is connected").waitFor();
    await page.goto(`${URL_}/app/settings/billing`);
    await page.getByText("Trial until").waitFor();
    await page.getByText("Online payment is not set up").waitFor();
    ok("no plan can be bought", await page.getByRole("button", { name: "Choose Growth" }).isDisabled());
  });
  await step("settings and problem report", async () => {
    await page.goto(`${URL_}/app/settings/business`);
    await page.getByLabel("Business name").fill("Olive's Bar"); await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("complementary").getByText("Olive's Bar").waitFor();
    await page.goto(`${URL_}/app/help`);
    await page.getByLabel("Subject").fill("Printer"); await page.getByLabel("What happened?").fill("The report does not print."); await page.getByRole("button", { name: "Send report" }).click();
    await page.getByText("Your report has been sent").waitFor();
  });
  await step("dark mode keeps tasks and decisions in the database", async () => {
    await page.goto(`${URL_}/app/recommendations`); await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("button", { name: "Approve", exact: true }).click(); await page.getByRole("button", { name: "Approved (1)" }).waitFor();
    await page.goto(`${URL_}/app/projects`); await page.getByRole("heading", { name: "To do (1)" }).waitFor();
    await page.getByRole("button", { name: "Light", exact: true }).click(); await page.getByRole("complementary").getByRole("link", { name: "Dashboard" }).waitFor();
  });
  await step("password reset", async () => {
    await page.goto(`${URL_}/app`); await page.getByRole("button", { name: "Log out" }).click(); await page.waitForURL("**/login");
    await page.getByLabel("E-mail").fill(email); await page.getByLabel("Password", { exact: true }).fill("wrong password"); await page.getByRole("button", { name: "Log in" }).click();
    await page.getByText("E-mail or password is not correct").waitFor();
    await page.getByRole("link", { name: "Forgot password?" }).click(); await page.getByRole("heading", { name: "Reset your password" }).waitFor();
    await page.getByLabel("E-mail").fill(email); await page.getByRole("button", { name: "Send link" }).click(); await page.getByText("a link is on its way").waitFor();
    await page.goto(await mailLink(1));
    await page.getByLabel("New password", { exact: true }).fill(next); await page.getByRole("button", { name: "Save password" }).click();
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  });
  await step("administration is closed, then opens for an administrator", async () => {
    await page.goto(`${URL_}/admin`); await page.getByText("for administrators only").waitFor();
    await service.from("users").update({ platform_role: "admin" }).eq("email", email);
    await page.reload();
    await page.getByRole("heading", { name: "Overview" }).waitFor();
    const tab = (n) => page.getByRole("navigation", { name: "Administration" }).getByRole("button", { name: n }).click();
    await tab("Customers"); await page.getByText(email).waitFor();
    await page.getByLabel("Search e-mail").fill(email); await page.waitForTimeout(700); await page.getByRole("button", { name: "Set plan" }).first().click();
    await d.getByLabel("Plan").selectOption("starter"); await d.getByLabel("Status").selectOption("active"); await d.getByRole("button", { name: "Save" }).click(); await d.waitFor({ state: "hidden" });
    await tab("Pricing"); await page.getByText("A new price applies").waitFor();
    await tab("Requests"); await page.getByText("The report does not print.").first().waitFor();
    await tab("Announcement"); await page.getByRole("button", { name: "New announcement" }).click();
    await d.getByLabel("Title").fill(`Maintenance ${email}`); await d.getByRole("button", { name: "Save" }).click(); await page.getByText(`Maintenance ${email}`).waitFor();
  });
  await step("a login without remember me ends with the tab", async () => {
    await page.goto(`${URL_}/app`); await page.getByRole("button", { name: "Log out" }).click(); await page.waitForURL("**/login");
    await page.getByLabel("E-mail").fill(email); await page.getByLabel("Password", { exact: true }).fill(next); await page.getByRole("button", { name: "Show password" }).click();
    ok("the password can be shown", (await page.getByLabel("Password", { exact: true }).getAttribute("type")) === "text");
    await page.getByRole("checkbox", { name: "Remember me" }).uncheck(); await page.getByRole("button", { name: "Log in", exact: true }).click(); await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    ok("nothing stays on the computer", await page.evaluate(() => !localStorage.getItem("nexo.auth") && !!sessionStorage.getItem("nexo.auth")));
  });
  await step("the Starter plan locks what it does not include", async () => {
    await page.goto(`${URL_}/app`);
    await page.getByText(`Maintenance ${email}`).waitFor();
    for (const n of ["Products", "Customers", "Cash flow", "Reports"]) { await nav(n); await page.getByText("Not part of your plan").waitFor(); }
    await service.from("announcements").delete().eq("title", `Maintenance ${email}`);
  });
  await step("an ended plan reads but does not write", async () => {
    await service.from("subscriptions").update({ status: "canceled" }).eq("plan_id", "starter").neq("status", "canceled");
    await page.goto(`${URL_}/app/expenses`);
    await page.getByText("The subscription has ended").waitFor();
    ok("no add button", !(await page.getByRole("button", { name: "Add expense" }).count()));
    await page.getByRole("row").nth(6).waitFor();
    ok("records are visible", (await page.getByRole("row").count()) > 5);
  });
  await step("deleting the account removes everything", async () => {
    const { data: u } = await service.from("users").select("id").eq("email", email).single(), { data: m } = await service.from("memberships").select("business_id").eq("user_id", u.id).single();
    await page.goto(`${URL_}/app/settings/data`);
    await page.getByPlaceholder("DELETE").fill("DELETE"); await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("heading", { level: 1, name: "Understand Your Business. Increase Your Profit." }).waitFor();
    ok("no business", !(await service.from("businesses").select("id").eq("id", m.business_id)).data.length);
    ok("no files", !(await service.storage.from("receipts").list(m.business_id)).data.length);
    ok("no login", !!(await createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } }).auth.signInWithPassword({ email, password: next })).error);
  });
});
