// Checks the live installation: a throwaway account is created, used and deleted through the real site.
import { URL_, num, suite } from "./lib.mjs";
const email = `smoke-${Date.now()}@example.com`, password = `live-check-${Math.random().toString(36).slice(2)}`;

await suite("smoke", async ({ page, step, ok }) => {
  page.setDefaultTimeout(30_000);
  const nav = async (name) => { await page.getByRole("complementary").first().getByRole("link", { name }).first().click(); await page.waitForTimeout(400); };
  let account = false;
  await step("sign-up through the server function", async () => {
    await page.goto(`${URL_}/signup`);
    await page.getByLabel("Your name").fill("Smoke Test"); await page.getByLabel("E-mail").fill(email); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("heading", { name: "Set up your business" }).waitFor();
    account = true;
  });
  await step("business, import and figures", async () => {
    await page.getByLabel("Business name").fill("Smoke Test Bistro"); await page.getByRole("button", { name: "Create business" }).click();
    await page.getByText("Add your first records").waitFor();
    await page.getByRole("dialog", { name: "Welcome to NEXO" }).getByRole("button", { name: "Skip" }).click();
    for (const kind of ["Products", "Sales", "Expenses", "Invoices"]) {
      await nav("Import data");
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: `${kind} (CSV)` }).click()]);
      await page.locator("#file").setInputFiles(await file.path().then(async (p) => ({ name: `${kind}.csv`, mimeType: "text/csv", buffer: (await import("node:fs")).readFileSync(p) })));
      await page.getByRole("button", { name: /^Import \d+ records$/ }).click(); await page.getByText(/records imported/).waitFor();
    }
    await nav("Dashboard");
    ok("revenue", num(await page.locator("dl.panel dd").first().innerText()) > 20_000);
  });
  await step("command centre, decision and task", async () => {
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.getByRole("img", { name: /AI core/ }).waitFor();
    await page.getByRole("textbox", { name: "Give a command or ask a question" }).fill("Which expenses increased?"); await page.keyboard.press("Enter");
    await page.getByText("Operating expenses are").first().waitFor();
    await nav("Decision Center"); await page.getByRole("button", { name: "Approve", exact: true }).click(); await page.getByRole("button", { name: "Approved (1)" }).waitFor();
    await page.getByRole("button", { name: "Light", exact: true }).click();
  });
  await step("functions without keys answer honestly", async () => {
    await page.goto(`${URL_}/app/settings/billing`); await page.getByText("Online payment is not set up").waitFor();
    await page.goto(`${URL_}/app/analyst`); await page.getByText("No language model is connected").waitFor();
  });
  if (account) await step("the account and its data are deleted", async () => {
    await page.goto(`${URL_}/app/settings/data`);
    await page.getByPlaceholder("DELETE").fill("DELETE"); await page.getByRole("button", { name: "Delete my account" }).click();
    await page.getByRole("heading", { level: 1, name: "Understand Your Business. Increase Your Profit." }).waitFor();
    await page.goto(`${URL_}/login`); await page.getByLabel("E-mail").fill(email); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Log in" }).click();
    await page.getByText("E-mail or password is not correct").waitFor();
  });
});
