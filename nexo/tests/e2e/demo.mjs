// The demo from a visitor's point of view. Needs only the web app: npm run dev
import { fileURLToPath } from "node:url";
import { URL_, num, suite } from "./lib.mjs";
const fixture = (n) => fileURLToPath(new URL(`../${n}`, import.meta.url));

await suite("demo", async ({ page, step, ok }) => {
  const kpi = (label) => page.locator("dl.panel > div", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd").first().innerText();
  const nav = async (name) => { await page.getByRole("complementary").getByRole("link", { name, exact: false }).first().click(); await page.locator("h1").waitFor(); };
  const toast = (t) => page.getByRole("status").filter({ hasText: t }).first().waitFor();

  await step("landing page: every link leads somewhere", async () => {
    await page.goto(URL_);
    await page.getByRole("heading", { level: 1, name: "Understand Your Business. Increase Your Profit." }).waitFor();
    const hrefs = [...new Set(await page.locator("a[href]").evaluateAll((a) => a.map((x) => x.href)))];
    for (const h of hrefs) {
      await page.goto(h);
      await page.waitForLoadState("networkidle");
      ok(`link ${h}`, !(await page.getByText("Page not found").count()));
      const id = new URL(h).hash.slice(1);
      if (id) ok(`anchor ${h}`, await page.locator(`#${id}`).count());
    }
    await page.goto(URL_);
    await page.getByRole("button", { name: "Which expenses increased?" }).click();
    await page.getByText("Operating expenses are").waitFor();
  });

  await step("every page opens, with content", async () => {
    await page.goto(`${URL_}/demo`);
    for (const n of ["AI analyst", "Recommendations", "Financials", "Products", "Customers", "Cash flow", "Reports", "Sales", "Expenses", "Import data", "Settings", "Help", "Dashboard"]) { await nav(n); ok(n, (await page.locator("main").innerText()).length > 150); }
  });

  let revenue;
  await step("time filters change the figures", async () => {
    const seen = [];
    for (const n of ["Today", "7 days", "30 days", "6 months", "1 year"]) { await page.getByRole("button", { name: n, exact: true }).click(); seen.push(num(await kpi("Revenue"))); }
    ok("longer periods hold more revenue", seen.every((v, i) => i === 0 || v > seen[i - 1]), seen.join());
    await page.getByRole("button", { name: "Custom" }).click();
    await page.getByLabel("From").last().fill("2020-01-01"); await page.getByLabel("To").last().fill("2020-02-01");
    await page.getByText("No records in this period").waitFor();
    await page.getByLabel("To").last().fill("2019-02-01");
    await page.getByRole("alert").filter({ hasText: "before the end date" }).waitFor();
    await page.getByRole("button", { name: "30 days", exact: true }).click();
    revenue = num(await kpi("Revenue"));
    await page.getByRole("button", { name: "Show as table" }).first().click();
    await page.getByRole("button", { name: "Show as chart" }).click();
  });

  await step("an expense: suggestion, validation, dashboard, edit, delete, reload", async () => {
    const before = num(await kpi("Operating expenses"));
    await nav("Expenses");
    await page.getByRole("button", { name: "Add expense" }).click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Save" }).click();
    await d.getByText("Please fill in this field").waitFor();
    await d.getByLabel("Amount").fill("1000");
    await d.getByLabel("Vendor").fill("Google Ads");
    ok("category is suggested", (await d.getByLabel("Category").inputValue()) === "marketing");
    await d.getByLabel(/Receipt/).setInputFiles(fixture("fixtures/scan.pdf"));
    await d.getByRole("button", { name: "Save" }).click();
    await toast("Saved");
    await nav("Dashboard");
    ok("the dashboard includes it", num(await kpi("Operating expenses")) === before + 1000);
    await page.reload();
    ok("it survives a reload", num(await kpi("Operating expenses")) === before + 1000);
    await nav("Expenses");
    await page.getByLabel("Search vendor or description").fill("google");
    await page.getByRole("button", { name: "Edit: Google Ads" }).click();
    await d.getByLabel("Amount").fill("500");
    await d.getByRole("button", { name: "Save" }).click();
    await page.getByRole("cell", { name: "$500.00" }).waitFor();
    await page.getByRole("button", { name: "Delete: Google Ads" }).click();
    await d.getByRole("button", { name: "Delete" }).click();
    await page.getByText("No expense matches").waitFor();
    await nav("Dashboard");
    ok("and is gone again", num(await kpi("Operating expenses")) === before);
  });

  const upload = async (file) => { await nav("Import data"); await page.locator("#file").setInputFiles(file); };
  const file = (name, text) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  const today = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  await step("a CSV import: review, broken rows, duplicates, undo", async () => {
    const csv = file("mine.csv", `Order number,Date,Customer,Product,Quantity,Unit price\nZ1,${today},New Person,Espresso,10,4\nZ1,${today},New Person,Magic cake,1,60\nZ2,not a date,,Espresso,1,4\n`);
    await upload(csv);
    await page.getByText("Ready to import: 1").waitFor();
    await page.getByText("Row 4: Date missing or not readable").waitFor();
    await page.getByRole("button", { name: "Import 1 records" }).click();
    await page.getByText("1 records imported").waitFor();
    await nav("Dashboard");
    ok("revenue grew by the imported sale", num(await kpi("Revenue")) === revenue + 100, await kpi("Revenue"));
    await upload(csv);
    await page.getByText("Already recorded: 1").waitFor();
    ok("a duplicate is not imported by default", await page.getByRole("button", { name: "Import 0 records" }).isDisabled());
    await page.getByRole("button", { name: "Cancel" }).last().click();
    await page.getByRole("button", { name: "Undo import: mine.csv" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Undo import" }).click();
    await toast("Import removed");
    await nav("Dashboard");
    ok("undo restores the figure", num(await kpi("Revenue")) === revenue);
  });
  await step("an Excel file in Turkish", async () => {
    await upload(fixture("fixtures/giderler.xlsx"));
    await page.getByText("Ready to import: 2").waitFor();
    await page.getByText("Cannot be imported: 1").waitFor();
    await page.getByRole("cell", { name: "Utilities" }).waitFor();
    await page.getByRole("button", { name: "Import 2 records" }).click();
    await page.getByText("2 records imported").waitFor();
  });
  await step("PDF invoices: with text, and scanned", async () => {
    await upload(fixture("../public/samples/sample-invoice.pdf"));
    ok("number", (await page.getByLabel("Invoice number").inputValue()) === "BA-20931");
    ok("company", (await page.getByLabel("Company").inputValue()) === "Blue Anchor Seafood");
    ok("amount", (await page.getByLabel("Amount").inputValue()) === "1685.93");
    ok("due date", (await page.getByLabel("Due", { exact: true }).inputValue()) === "2026-12-26");
    await page.getByRole("button", { name: "Import 1 records" }).click();
    await page.getByText("1 records imported").waitFor();
    await upload(fixture("fixtures/scan.pdf"));
    await page.getByText("holds only a picture").waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
  });
  await step("unusable files get a clear message", async () => {
    for (const [f, m] of [[file("old.xls", "x"), "old Excel file"], [file("a.docx", "x"), "not supported"], [file("fake.xlsx", "not a zip"), "could not be read"], [file("empty.csv", "Date,Amount\n"), "no rows"]]) { await upload(f); await page.getByRole("alert").filter({ hasText: m }).waitFor(); }
  });

  await step("sales by hand, refund, delete", async () => {
    await nav("Dashboard");
    const before = num(await kpi("Revenue"));
    await nav("Sales");
    await page.getByRole("button", { name: "Add sale" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Product").selectOption({ label: "Lobster roll" });
    await d.getByLabel("Quantity").fill("2");
    await d.getByLabel(/Reference/).fill("HAND-1");
    await d.getByText("$64.00").waitFor();
    await d.getByRole("button", { name: "Save" }).click();
    await toast("Saved");
    await page.getByLabel("Search reference").fill("HAND-1");
    await page.getByRole("button", { name: "Mark as refunded" }).click();
    await page.getByText("Refunded").waitFor();
    await page.getByRole("button", { name: "Undo refund" }).click();
    await nav("Dashboard");
    ok("revenue includes the sale", num(await kpi("Revenue")) === before + 64);
  });
  await step("products, customers, invoices and cash movements", async () => {
    const d = page.getByRole("dialog"), save = async () => { await d.getByRole("button", { name: "Save" }).click(); await d.waitFor({ state: "hidden" }); };
    await nav("Products");
    await page.getByRole("button", { name: "Add product" }).click();
    await d.getByLabel("Product", { exact: true }).fill("Espresso"); await d.getByLabel("Price").fill("3");
    await d.getByRole("button", { name: "Save" }).click();
    await page.getByRole("alert").filter({ hasText: "already exists" }).waitFor();
    await d.getByLabel("Product", { exact: true }).fill("Test dish"); await save();
    await page.getByLabel("Search products").fill("test dish");
    await page.getByRole("button", { name: "Delete: Test dish" }).click(); await d.getByRole("button", { name: "Delete" }).click();
    await page.getByText("No product matches").waitFor();
    await nav("Customers");
    await page.getByRole("button", { name: "Add customer" }).click();
    await d.getByLabel("Customer").fill("Zed Tester"); await d.getByLabel("E-mail").fill("nope"); await d.getByRole("button", { name: "Save" }).click(); await d.getByText("valid e-mail").waitFor();
    await d.getByLabel("E-mail").fill("zed@example.com"); await save();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download list" }).first().click()]);
    ok("the list downloads", dl.suggestedFilename().endsWith(".csv"));
    await nav("Cash flow");
    for (const n of ["60 days", "90 days", "30 days"]) { await page.getByRole("button", { name: n }).click(); await page.getByText(`Expected in ${n}`).first().waitFor(); }
    const cash = num(await kpi("Cash today"));
    await page.getByRole("button", { name: "Add movement" }).click();
    await d.getByLabel("Type").selectOption("owner_contribution"); await d.getByLabel("Amount").fill("250"); await save();
    ok("a contribution raises cash", num(await kpi("Cash today")) === cash + 250);
    await page.getByRole("row", { name: /Lakeside Weddings.*Overdue/ }).getByRole("button", { name: "Mark as paid" }).click(); await toast("Saved");
    await page.waitForTimeout(500);
    ok("a paid customer invoice raises cash", num(await kpi("Cash today")) === cash + 250 + 3650);
  });

  await step("the analyst: answers, follow-up, limits, history", async () => {
    await nav("AI analyst");
    await page.getByText("No language model is connected").waitFor();
    await page.getByText("AI-generated insights may contain errors. Always verify important financial decisions.").waitFor();
    const ask = async (q) => { await page.getByLabel("Ask about your business").fill(q); await page.locator("form button[type=submit]:enabled").waitFor(); await page.keyboard.press("Enter"); };
    await ask("Why did my profit decrease this month?"); await page.getByText("Effect on profit").waitFor();
    await ask("and last month?"); await page.getByText("Effect on profit").nth(1).waitFor();
    await ask("What is my expected cash flow next month?"); await page.getByText("Estimate", { exact: true }).first().waitFor();
    await ask("Who won the world cup?"); await page.getByText("I cannot answer that with the built-in analysis").waitFor();
    await page.reload();
    await page.getByRole("button", { name: "Why did my profit decrease this month?" }).first().click();
    await page.getByText("Effect on profit").first().waitFor();
  });
  await step("a recommendation can be dismissed and restored", async () => {
    await nav("Recommendations");
    await page.getByRole("button", { name: "Dismiss", exact: true }).first().click();
    await page.getByRole("button", { name: "Dismissed (1)" }).click();
    await page.getByRole("button", { name: "Restore" }).click();
    await page.getByRole("button", { name: "Dismissed (0)" }).waitFor();
  });
  await step("reports and exports download", async () => {
    await nav("Reports");
    let [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as CSV" }).click()]);
    ok("report", dl.suggestedFilename().startsWith("harbor-table"));
    await page.goto(`${URL_}/demo/settings/data`);
    for (const b of ["Everything as JSON", "Sales as CSV", "Invoices as CSV"]) { [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: b }).click()]); ok(b, !!dl.suggestedFilename()); }
  });
  await step("five languages, right-to-left for Arabic, dark mode", async () => {
    await page.goto(`${URL_}/demo`);
    for (const [v, h] of [["tr", "Genel bakış"], ["de", "Übersicht"], ["es", "Panel"], ["ar", "لوحة المعلومات"]]) { await page.getByRole("combobox").first().selectOption(v); await page.getByRole("heading", { level: 1, name: h }).waitFor(); }
    ok("Arabic is right-to-left", (await page.locator("html").getAttribute("dir")) === "rtl");
    await page.getByRole("combobox").first().selectOption("en");
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    ok("dark", (await page.locator("html").getAttribute("data-theme")) === "dark");
    await page.reload();
    ok("stays dark", (await page.locator("html").getAttribute("data-theme")) === "dark");
    await page.getByRole("button", { name: "Light", exact: true }).click();
  });
  await step("reset brings back the original", async () => {
    await page.getByRole("button", { name: "Reset" }).click();
    await toast("Demo data restored");
    await nav("Dashboard");
    ok("revenue as at the start", num(await kpi("Revenue")) === revenue);
  });
});
