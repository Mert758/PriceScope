// The installed app itself, driven from outside. NEXO_APP=path starts a desktop build; without it a connected Android device is used.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const { _android, chromium } = createRequire(import.meta.url)("playwright"), desktop = process.env.NEXO_APP, problems = [];
let page, close, failed = 0;
if (desktop) {
  const port = 9333, args = [...(process.env.NEXO_ARGS?.split(" ") ?? []), `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "nexo-"))}`, "--lang=en-US"];
  const child = spawn(desktop, args, { stdio: process.env.DEBUG ? "inherit" : "ignore" });
  child.on("exit", (c) => { if (c) console.log("app ended with", c); });
  let b;
  for (let i = 0; i < 60 && !b; i++) { await new Promise((r) => setTimeout(r, 500)); b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null); }
  if (!b) throw new Error("the app did not start");
  for (let i = 0; i < 40 && !page; i++) { page = b.contexts()[0].pages().find((p) => p.url().startsWith("app://")); if (!page) await new Promise((r) => setTimeout(r, 250)); }
  close = async () => { child.kill(); };
} else {
  const [device] = await _android.devices();
  if (!device) throw new Error("no Android device is connected");
  device.setDefaultTimeout(60_000);
  await device.shell("am force-stop com.nexobusiness.app"); await device.shell("am start -n com.nexobusiness.app/.MainActivity");
  page = await (await device.webView({ pkg: "com.nexobusiness.app" })).page();
  page.device = device; close = () => device.close();
}
page.setDefaultTimeout(desktop ? 15_000 : 40_000);
page.on("pageerror", (e) => problems.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(m.text().slice(0, 300)); });
const ok = (what, cond, more = "") => { if (!cond) { failed++; console.log(`FAIL  ${what} ${more}`); } };
const step = async (what, run) => { try { await run(); if (problems.length) ok(what, false, problems.splice(0).join(" | ")); else console.log("ok    " + what); } catch (e) { ok(what, false, e.message.split("\n").slice(0, 3).join(" ")); await shot("fail"); } };
/** Small pictures go into the log, where they can be read without downloading anything. */
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  const { writeFileSync } = await import("node:fs"), b = page.device ? await page.device.screenshot() : await page.screenshot();
  writeFileSync(`${process.env.SHOTS}/${name}.png`, b);
};
const go = async (to) => { await page.evaluate((x) => { history.pushState({}, "", x); dispatchEvent(new PopStateEvent("popstate", { state: {} })); }, to); await page.waitForTimeout(700); };

await step("the app opens with its welcome screen", async () => {
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem("nexo.lang", "en"); localStorage.setItem("nexo.theme", "dark"); }); await page.evaluate(() => location.assign("/")); await page.waitForTimeout(1500);
  for (const n of ["Log in", "Create account", "Open the live demo"]) await page.getByRole("link", { name: n, exact: true }).waitFor();
  ok("no website around it", !(await page.getByRole("contentinfo").getByText("Google Play").count())); await shot("1-welcome");
});
await step("the demo calculates", async () => {
  await page.getByRole("link", { name: "Open the live demo" }).click(); await page.getByRole("img", { name: /AI core/ }).waitFor();
  const i = page.getByRole("textbox", { name: "Give a command or ask a question" }).last(); await i.fill("Which expenses increased?"); await i.press("Enter"); await page.getByText("Operating expenses are").first().waitFor(); await shot("2-answer");
});
await step("a page inside the app survives a restart of the page", async () => { await go("/demo/financials"); await page.evaluate(() => location.reload()); await page.waitForTimeout(1500); await page.getByRole("heading", { level: 1, name: "Financials" }).waitFor(); await shot("3-financials"); });
await step("a file can be imported", async () => {
  await go("/demo/import"); await page.locator("#file").setInputFiles({ name: "customers.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Email\nApp Test,app@example.com\n") });
  await page.getByRole("button", { name: /^Import 1 record/ }).click(); await page.getByText(/imported/).first().waitFor();
});
await step("plans", async () => {
  await go("/demo/settings/billing"); await page.getByText(desktop ? "$49" : "Plans cannot be changed in this app").first().waitFor();
  if (!desktop) ok("no prices and no way to a shop", !/\$\d|shopify/i.test(await page.locator("main").innerText())); await shot("4-plans");
});
await step("every page fits the window", async () => {
  for (const p of ["", "overview", "analyst", "recommendations", "products", "customers", "cashflow", "reports", "sales", "expenses", "projects", "departments", "departments/marketing", "settings/ai", "help"]) { await go(`/demo/${p}`); ok(`width of ${p}`, (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1); }
});
if (page.device) await step("the status bar matches the theme and covers nothing", async () => {
  // A newer WebView leaves the room in the page, an older one ends below the bar.
  const [top, height] = await page.evaluate(() => [document.querySelector("header.sticky").getBoundingClientRect().top, innerHeight * devicePixelRatio]), png = await page.device.screenshot();
  ok("room for the status bar", top > 10 || height < png.readUInt32BE(20) - 40, `${top} ${height} ${png.readUInt32BE(20)}`);
  const light = async (b) => page.evaluate(async (x) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${x}`)).blob()), c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d"); c.drawImage(i, -i.width / 2, -6); return c.getImageData(0, 0, 1, 1).data[1]; }, b.toString("base64"));
  ok("dark bar in the dark theme", (await light(png)) < 70, String(await light(png)));
  await page.getByRole("button", { name: "Light", exact: true }).click(); await page.waitForTimeout(1200); const day = await page.device.screenshot();
  ok("light bar in the light theme", (await light(day)) > 200, String(await light(day))); await shot("6-light"); await page.getByRole("button", { name: "Dark", exact: true }).click(); await page.waitForTimeout(600);
});
await step("the server answers inside the app", async () => {
  await go("/login"); await page.getByLabel("E-mail").fill("nobody@example.com"); await page.getByLabel("Password", { exact: true }).fill("not the password"); await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByText("E-mail or password is not correct").waitFor(); await shot("5-login");
});
if (page.device) await step("the back button goes back and never closes the app halfway", async () => { await go("/demo/sales"); await go("/demo/expenses"); await page.device.shell("input keyevent 4"); await page.waitForTimeout(1000); ok("one page back", page.url().endsWith("/demo/sales"), page.url()); });
if (desktop) await step("the page has no access to the computer", async () => { ok("no Node", await page.evaluate(() => typeof require === "undefined" && typeof process === "undefined")); ok("no foreign script", await page.evaluate(() => new Promise((r) => { const s = document.createElement("script"); s.src = "https://example.com/x.js"; s.onload = () => r(false); s.onerror = () => r(true); document.head.append(s); }))); problems.length = 0; });
console.log(failed ? `app: ${failed} failed` : "app: all steps passed");
await close?.(); process.exit(failed ? 1 : 0);
