import { createRequire } from "node:module";
const load = () => { try { return createRequire(import.meta.url)("playwright"); } catch { console.error("Install the browser driver first: npm i -D playwright && npx playwright install chromium"); process.exit(2); } };
export const URL_ = process.env.BASE_URL ?? "http://127.0.0.1:5173";

export async function suite(name, steps) {
  const browser = await load().chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: "en-US", acceptDownloads: true });
  const page = await context.newPage(), problems = [];
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(m.text().slice(0, 300)); });
  let failed = 0;
  const ok = (what, cond, detail = "") => { if (!cond) { failed++; console.log(`FAIL  ${name}: ${what} ${detail}`); } };
  const step = async (what, run) => {
    try { await run(); if (problems.length) ok(what, false, `browser errors: ${problems.splice(0).join(" | ")}`); }
    catch (e) { ok(what, false, e.message.split("\n").slice(0, 3).join(" ")); await page.screenshot({ path: `${process.env.SHOTS ?? "."}/fail-${name}-${failed}.png` }).catch(() => {}); }
  };
  await steps({ page, context, step, ok });
  await browser.close();
  console.log(`${name}: ${failed ? `${failed} failed` : "all steps passed"}`);
  process.exit(failed ? 1 : 0);
}
/** "$48,497" -> 48497 */
export const num = (s) => Number(s.replace(/[^\d.-]/g, ""));
