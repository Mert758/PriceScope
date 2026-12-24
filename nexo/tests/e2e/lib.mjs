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

/** Runs server functions in Deno next to the test and sends the browser's calls there. `list`: name -> extra settings. */
export async function serveFunctions(page, root, stack, list) {
  const { spawn } = await import("node:child_process");
  let port = 9120 + (process.pid % 300) * 10;
  await Promise.all(Object.entries(list).map(async ([fn, extra]) => {
    const p = ++port, child = spawn(`${root}node_modules/.bin/deno`, ["run", "-A", "--quiet", "--config", "supabase/functions/deno.json", `supabase/functions/${fn}/index.ts`], { cwd: root, stdio: "ignore", env: { ...process.env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${p}`, SUPABASE_URL: stack.API_URL, SUPABASE_ANON_KEY: stack.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: stack.SERVICE_ROLE_KEY, NO_PROXY: "127.0.0.1,localhost", ...extra } });
    process.on("exit", () => child.kill());
    for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${p}`, { method: "OPTIONS" }); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    await page.route(`**/functions/v1/${fn}`, async (route) => {
      const q = route.request();
      if (q.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
      const h = await q.allHeaders(), a = await fetch(`http://127.0.0.1:${p}`, { method: "POST", body: q.postData(), headers: { authorization: h.authorization ?? "", "x-forwarded-for": `t${process.pid}` } });
      return route.fulfill({ status: a.status, body: await a.text(), headers: { "content-type": "application/json", ...cors } });
    });
  }));
}
