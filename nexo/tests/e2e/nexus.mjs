// Dark mode: the NEXUS command centre in the demo. Needs only the web app: npm run dev
import { URL_, num, suite } from "./lib.mjs";

await suite("nexus", async ({ page, step, ok }) => {
  const nav = async (name) => { await page.getByRole("complementary").first().getByRole("link", { name, exact: false }).first().click(); await page.waitForTimeout(300); await page.locator("h1").first().waitFor({ state: "attached" }); };
  const command = async (text) => { const i = page.getByRole("textbox", { name: "Give a command or ask a question" }).last(); await i.fill(text); await i.press("Enter"); };
  await page.addInitScript(() => { if (!localStorage.getItem("nexo.theme")) localStorage.setItem("nexo.theme", "dark"); });

  await step("dark mode opens the command centre, light mode the classic dashboard", async () => {
    await page.goto(`${URL_}/demo`);
    await page.getByRole("img", { name: /AI core\. Departments active: \d+, needing attention: \d+, on standby: 5/ }).waitFor();
    await page.getByPlaceholder(/What would you like me to do\?/).waitFor();
    await page.getByRole("button", { name: "Light", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Dashboard" }).waitFor();
    ok("no core in light mode", !(await page.getByRole("img", { name: /AI core/ }).count()));
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("img", { name: /AI core/ }).waitFor();
  });
  await step("every navigation item works", async () => {
    for (const [n, h] of [["Departments", "Departments"], ["Projects", "Projects"], ["Finance", "Financials"], ["Analytics", "Dashboard"], ["AI Assistant", "AI analyst"], ["Decision Center", "Decision Center"], ["Settings", "Settings"], ["Command Center", "Command Center"]]) { await nav(n); await page.getByRole("heading", { level: 1, name: h }).waitFor({ state: "attached" }); }
    await page.getByText("Records and details").click();
    for (const n of ["Products", "Customers", "Cash flow", "Reports", "Sales", "Expenses", "Import data"]) { await nav(n); await page.getByRole("heading", { level: 1, name: n }).waitFor(); }
    await page.getByRole("button", { name: "Collapse menu" }).click(); await page.getByRole("button", { name: "Expand menu" }).click();
  });
  await step("a question runs through all stages and ends in a report", async () => {
    await nav("Command Center");
    await command("Why did my profit change this month?");
    const run = page.getByRole("region", { name: "Execution" });
    await run.getByText("Effect on profit").waitFor();
    for (const s of ["Command received", "Request analyzed", "Departments activated", "Departments read their records", "Results collected", "Report presented"]) ok(s, /ms|s$/.test(await run.getByRole("listitem").filter({ hasText: s }).first().innerText()));
    await run.getByRole("button", { name: "Finance" }).click(); await run.getByRole("link", { name: "Open department" }).waitFor();
    await page.getByRole("complementary").last().getByText("Answered: “Why did my profit change this month?”").waitFor();
    await page.getByRole("link", { name: "Open the conversation" }).click(); await page.getByText("Effect on profit").first().waitFor();
  });
  await step("commands open departments and pages", async () => {
    await nav("Command Center"); await command("open procurement"); await page.getByRole("heading", { level: 1, name: "Procurement" }).waitFor();
    await command("show cash flow"); await page.getByRole("heading", { level: 1, name: "Cash flow" }).waitFor();
  });
  await step("the office floor lives, and a person leads to the department", async () => {
    await nav("Departments"); const floor = page.getByRole("img", { name: /Office floor/ }); await floor.waitFor();
    const look = () => floor.evaluate((c) => c.toDataURL().length + c.toDataURL().slice(-4000)), first = await look(); await page.waitForTimeout(1500); ok("people move", first !== (await look()));
    const b = await floor.boundingBox(); let hit = false;
    for (let y = 0.2; y < 0.9 && !hit; y += 0.03) for (let x = 0.1; x < 0.9 && !hit; x += 0.02) { await page.mouse.move(b.x + b.width * x, b.y + b.height * y); hit = await floor.evaluate((c) => c.style.cursor === "pointer"); if (hit) await page.mouse.click(b.x + b.width * x, b.y + b.height * y); }
    await page.waitForURL(/departments\/\w+/); await page.getByRole("heading", { name: "Overview" }).waitFor();
  });
  await step("all 21 departments open, search finds them", async () => {
    await nav("Departments");
    await page.getByRole("button", { name: "Map", exact: true }).click();
    const map = page.locator("ul a.nx-node"); await map.first().waitFor();
    ok("21 nodes", (await map.count()) === 21);
    const hrefs = await map.evaluateAll((a) => a.map((x) => x.href));
    await page.getByLabel("Search departments").fill("payroll");
    ok("search dims the others", (await page.locator("a.nx-node:not(.opacity-35)").count()) === 1);
    for (const h of hrefs) { await page.goto(h); await page.getByRole("heading", { name: "Overview" }).waitFor(); }
    await page.goto(`${URL_}/demo/departments/legal`); await page.getByText("holds no contracts").waitFor();
  });
  await step("a department answers and keeps tasks", async () => {
    await page.goto(`${URL_}/demo/departments/finance`);
    await page.getByRole("button", { name: "How much cash do I have?" }).click(); await page.getByText("in cash, according to your records").waitFor();
    await page.getByLabel("New task").fill("Call the bank"); await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByText("Call the bank").first().waitFor();
    await page.getByRole("button", { name: "Start" }).click(); await page.getByRole("button", { name: "Complete" }).click();
    await page.getByRole("heading", { name: "Completed tasks (1)" }).waitFor();
    await page.getByText("Completed: Call the bank").waitFor();
  });
  await step("decisions: approve creates a task, finishing it completes the decision, reject and restore", async () => {
    await nav("Decision Center");
    const waiting = async () => num((await page.getByRole("button", { name: /^Waiting \(/ }).innerText()).replace(/\D/g, "")), before = await waiting();
    for (const s of ["Situation", "Evidence", "Opportunity", "Risk", "Recommendation"]) await page.getByRole("heading", { name: s, exact: true }).waitFor();
    const title = await page.locator("article h2").innerText();
    await page.getByRole("button", { name: "Approve", exact: true }).click(); await page.getByRole("button", { name: "Approved (1)" }).waitFor();
    ok("one fewer waiting", (await waiting()) === before - 1);
    await page.getByRole("button", { name: "Reject", exact: true }).click(); await page.getByRole("button", { name: "Rejected (1)" }).click(); await page.getByRole("button", { name: "Restore" }).click(); await page.getByRole("button", { name: "Rejected (0)" }).waitFor();
    await nav("Projects");
    const row = page.getByRole("listitem").filter({ hasText: title });
    await row.getByRole("button", { name: "Start" }).click(); await row.getByRole("button", { name: "Complete" }).click(); await row.getByRole("button", { name: "Reopen" }).waitFor();
    await nav("Decision Center"); await page.getByRole("button", { name: "Completed (1)" }).waitFor();
    await page.reload(); await page.getByRole("button", { name: "Completed (1)" }).waitFor();
    await nav("Projects"); await page.getByRole("button", { name: `Delete: ${title}` }).click(); await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await nav("Decision Center"); ok("deleting the task reopens the decision", (await waiting()) === before);
  });
  await step("notifications and activity filter", async () => {
    await page.getByRole("button", { name: /^Notifications: \d/ }).click(); await page.keyboard.press("Escape");
    await nav("Command Center");
    await page.getByLabel("Filter by department").first().selectOption("legal"); await page.getByText("Nothing has happened here yet").first().waitFor();
  });
  await step("phone and tablet", async () => {
    for (const [w, h] of [[390, 844], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const p of ["", "/departments", "/departments/finance", "/recommendations", "/projects", "/analyst", "/overview"]) { await page.goto(`${URL_}/demo${p}`); await page.waitForTimeout(250); const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(`no sideways scroll at ${w}: ${p || "/"}`, o <= 0, String(o)); }
    }
  });
  await step("reduced motion keeps the core still", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" }); await page.setViewportSize({ width: 1360, height: 900 }); await page.goto(`${URL_}/demo`); await page.waitForTimeout(900);
    const shot = () => page.locator("canvas").first().evaluate((c) => c.toDataURL()), a = await shot(); await page.waitForTimeout(300); ok("still", a === (await shot()) && a.length > 5000);
  });
});
