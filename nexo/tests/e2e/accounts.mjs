// Own AI accounts, payment through Shopify, administration and footer, against the local Supabase stack.
// The AI services and the store are small stand-ins; no real key is needed or tested.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { URL_, serveFunctions, suite } from "./lib.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const s = JSON.parse(execFileSync(`${root}node_modules/.bin/supabase`, ["status", "-o", "json"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().replace(/^[^{]*/, ""));
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(s.API_URL)) throw new Error("Refusing to run against anything but a local stack");
const service = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } }), run = Date.now(), password = "a long enough one";
const person = async (tag) => { const email = `${tag}-${run}@example.com`, { data } = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: tag, locale: "en" } }); await service.from("users").update({ tutorial_done_at: new Date().toISOString() }).eq("id", data.user.id); return { email, id: data.user.id }; };

// A short silent MP3 frame is enough for the player.
const SOUND = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
const fake = http.createServer(async (q, a) => {
  let b = ""; for await (const c of q) b += c;
  const u = q.url.split("?")[0], send = (o, c = 200) => { a.writeHead(c, { "content-type": "application/json" }); a.end(JSON.stringify(o)); };
  if (/wrong/.test(q.headers.authorization ?? "") || /wrong/.test(q.headers["xi-api-key"] ?? "")) return send({}, 401);
  if (u === "/v1/models") return send({ data: [{ id: "gpt-test", created: 1 }] });
  if (u === "/v2/voices") return send({ voices: [{ voice_id: "v1", name: "Aylin" }, { voice_id: "v2", name: "Deniz" }], has_more: false });
  if (u.startsWith("/v1/text-to-speech/")) { a.writeHead(200, { "content-type": "audio/mpeg" }); return a.end(SOUND); }
  if (u === "/v1/responses") return send({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Fresh coffee, every morning." }] }] });
  if (u === "/graphql") { const v = JSON.parse(b); return send({ data: v.query.includes("organizations") ? { account: { organizations: [{ id: "o", name: "Bean" }] } } : v.query.includes("GetChannels") ? { channels: [["i", "instagram"], ["x", "twitter"]].map(([id, service]) => ({ id, name: `bean-${service}`, service, type: "business", isLocked: false, isDisconnected: false })) } : { createPost: { post: { id: "1", status: "sending" } } } }); }
  if (u === "/cart.js") return send({ currency: "USD" });
  const g = { starter: [1, 1900], growth: [2, 5900], professional: [3, 9900] }[/^\/products\/(\w+)\.js$/.exec(u)?.[1]];
  g ? send({ title: "NEXO plan", variants: [{ id: g[0], price: g[1] }], selling_plan_groups: [{ selling_plans: [{ id: g[0] * 10, name: "Monthly" }] }] }) : send({}, 404);
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const mock = `http://127.0.0.1:${fake.address().port}`, owner = await person("shopowner"), boss = await person("operator");
await service.from("users").update({ platform_role: "admin" }).eq("id", boss.id);
await service.from("site_settings").delete().neq("key", "");

await suite("accounts", async ({ page, step, ok }) => {
  await serveFunctions(page, root, s, { connections: { AI_MOCK_URL: mock }, "ai-analyst": { ANTHROPIC_API_KEY: "", AI_MOCK_URL: mock }, admin: { SHOPIFY_MOCK_URL: mock }, social: { SOCIAL_MOCK_URL: mock }, billing: { STRIPE_SECRET_KEY: "" }, "shopify-webhook": {} });
  await page.route("https://shop.example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<h1>Shop</h1>" }));
  const d = page.getByRole("dialog"), login = async (p, path) => { await page.goto(`${URL_}/${path}`); await page.getByLabel("E-mail").fill(p.email); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Log in", exact: true }).click(); };
  const shot = async (n) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }); };
  const tab = (n) => page.getByRole("navigation", { name: "Administration" }).getByRole("button", { name: n }).click();

  await step("the administrator connects the Shopify store", async () => {
    await login(boss, "admin"); await page.getByRole("heading", { name: "Overview" }).waitFor();
    await page.getByText("Customers cannot pay yet").waitFor();
    await tab("Payment method");
    await page.getByRole("button", { name: "Check and save" }).click(); await page.getByText("Enter a monthly product link for every plan").waitFor();
    for (const [n, p] of [["Starter", "starter"], ["Growth", "growth"], ["Professional", "nothing"]]) await page.getByLabel(n, { exact: true }).fill(`https://shop.example.com/products/${p}`);
    await page.getByRole("button", { name: "Check and save" }).click(); await page.getByText("Enter the signing secret from Shopify").waitFor();
    await page.getByLabel("Signing secret").fill("a-signing-secret-from-shopify"); await page.getByRole("button", { name: "Check and save" }).click();
    await page.getByText("A product page could not be read").nth(1).waitFor();
    ok("the wrong link is marked", (await page.getByText("A product page could not be read").count()) === 2);
    await page.getByLabel("Professional", { exact: true }).fill("https://shop.example.com/products/professional"); await page.getByRole("button", { name: "Check and save" }).click();
    await page.getByText("Customers pay with Shopify", { exact: true }).waitFor(); await page.getByText("Differs from the price on your site").waitFor(); await shot("admin-payment");
  });
  await step("contact details appear in the footer", async () => {
    await tab("Contact info"); await page.getByLabel("Email").fill("hello@example.com"); await page.getByLabel("Phone").fill("+90 212 555 00 00"); await page.getByLabel("Instagram").fill("http://insta"); await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Social links must start with https://").waitFor();
    await page.getByLabel("Instagram").fill("https://www.instagram.com/example"); await page.getByLabel("Hours").fill("Mon to Fri 9 to 18"); await page.getByRole("button", { name: "Save" }).click(); await page.getByText("Saved", { exact: true }).waitFor();
    await page.goto(URL_); const f = page.getByRole("contentinfo");
    for (const x of ["hello@example.com", "+90 212 555 00 00", "Mon to Fri 9 to 18", "instagram.com/example", "Google Play", "App Store", "Windows", "Mac"]) await f.getByText(x, { exact: true }).waitFor();
    ok("e-mail link", (await f.getByRole("link", { name: "hello@example.com" }).getAttribute("href")) === "mailto:hello@example.com");
    await page.getByText("$59").first().waitFor();
  });
  await step("every administration page opens", async () => {
    await page.goto(`${URL_}/admin`); await page.getByRole("heading", { name: "Overview" }).waitFor();
    for (const n of ["Requests", "Customers", "Payments", "Payment method", "Pricing", "Announcement", "System health", "Contact info", "Settings"]) { await tab(n); await page.getByRole("heading", { level: 1, name: n, exact: true }).waitFor(); }
    await page.getByLabel("Maximum customers").fill("500"); await page.getByRole("button", { name: "Save" }).first().click(); await page.getByText("Saved", { exact: true }).waitFor();
    await tab("Overview"); await page.getByText("/ 500").waitFor(); await shot("admin-overview");
    await page.getByRole("button", { name: "Log out" }).click(); await page.getByRole("heading", { name: "Admin login" }).waitFor();
  });

  await step("a customer connects a voice and a language model to Marketing", async () => {
    await login(owner, "login"); await page.getByLabel("Business name").fill("Bean Shop"); await page.getByRole("button", { name: "Create business" }).click(); await page.getByText("Add your first records").waitFor();
    await page.getByRole("button", { name: "Dark", exact: true }).click(); await page.goto(`${URL_}/app/departments/marketing`);
    await page.getByRole("button", { name: "Connect an account" }).last().click();
    await d.getByLabel("API key").fill("wrong-key-123"); await d.getByRole("button", { name: "Check the key" }).click(); await d.getByText("The provider does not accept this key").waitFor();
    await d.getByLabel("API key").fill("eleven-key-4321"); await d.getByRole("button", { name: "Check the key" }).click(); await d.getByLabel("Voice").selectOption("v2"); await shot("connect"); await d.getByRole("button", { name: "Connect", exact: true }).click(); await d.waitFor({ state: "detached" });
    await page.getByText("ElevenLabs, Deniz").waitFor();
    await page.getByRole("button", { name: "Connect an account" }).click(); await d.getByLabel("Provider").selectOption("openai"); await d.getByLabel("API key").fill("openai-key-1234"); await d.getByRole("button", { name: "Check the key" }).click(); await d.getByLabel("Language model").waitFor(); await d.getByRole("button", { name: "Connect", exact: true }).click(); await d.waitFor({ state: "detached" });
  });
  await step("the department writes with the own model and speaks with the own voice", async () => {
    const i = page.getByRole("textbox", { name: "Give a command or ask a question" }).last(); await i.fill("Write a short advertising line"); await i.press("Enter");
    await page.getByText("Fresh coffee, every morning.").waitFor();
    await page.getByRole("button", { name: "Use the last answer" }).click(); ok("the answer is taken over", (await page.getByLabel("Text to speak").inputValue()) === "Fresh coffee, every morning.");
    await page.getByRole("button", { name: "Create speech" }).click(); const file = page.getByRole("link", { name: "Download MP3" }); await file.waitFor();
    ok("the file is the provider's sound", (await file.evaluate((a) => fetch(a.href).then((r) => r.blob()).then((b) => b.size))) === SOUND.length); await shot("department");
  });
  await step("accounts are listed in the settings and can be disconnected", async () => {
    await page.goto(`${URL_}/app/settings/ai`); await page.getByText("OpenAI (GPT), gpt-test").waitFor(); ok("no key in the page", !(await page.content()).includes("openai-key"));
    await page.getByRole("button", { name: "Disconnect" }).last().click(); await d.getByRole("button", { name: "Disconnect" }).click(); await page.getByText("OpenAI (GPT), gpt-test").or(page.getByText("ElevenLabs, Deniz")).first().waitFor(); await page.waitForTimeout(500);
    ok("one is left", (await page.getByRole("button", { name: "Disconnect" }).count()) === 1);
  });
  await step("social media is connected and a post goes out after a confirmation", async () => {
    await page.goto(`${URL_}/app/departments/social`); await page.getByRole("button", { name: "Connect social media" }).click();
    await d.getByLabel("API key").fill("buffer-key-12345"); await d.getByRole("button", { name: "Connect", exact: true }).click(); await d.waitFor({ state: "detached" });
    await page.getByText("bean-instagram").first().waitFor(); await page.getByLabel("Text", { exact: true }).fill("Fresh coffee today");
    const send = page.getByRole("button", { name: "Publish", exact: true });
    await page.getByRole("checkbox", { name: /Instagram/ }).check(); await page.getByText("This network needs a picture").waitFor(); ok("blocked without a picture", await send.isDisabled());
    await page.locator('input[type="file"]').setInputFiles({ name: "cup.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    await page.getByRole("checkbox", { name: /^X / }).check(); await send.click(); await d.getByText("Instagram (bean-instagram), X (bean-twitter)").waitFor();
    await d.getByRole("button", { name: "Cancel" }).click(); ok("nothing leaves without a yes", !(await service.from("social_posts").select("id")).data.length);
    await send.click(); await d.getByRole("button", { name: "Publish" }).click(); await page.getByText("Handed to Buffer").nth(3).waitFor(); await shot("social");
    ok("the composer is empty again", (await page.getByLabel("Text", { exact: true }).inputValue()) === "");
    await page.goto(`${URL_}/app/settings/social`); await page.getByText("Published posts").waitFor(); await page.goto(`${URL_}/demo/departments/social`); await page.getByText("Accounts can be connected once you have your own NEXO account").last().waitFor();
  });
  await step("the plan is bought in the store and opens with the payment", async () => {
    await page.getByRole("button", { name: "Light", exact: true }).click(); await page.goto(`${URL_}/app/settings/billing`);
    await page.getByRole("button", { name: "Choose Growth" }).click(); await d.getByText(owner.email).waitFor(); await d.getByRole("button", { name: "Continue to Shopify" }).click();
    await page.waitForURL("https://shop.example.com/**"); ok("product with subscription", page.url() === "https://shop.example.com/products/growth?variant=2&selling_plan=20", page.url());
    await page.goto(`${URL_}/app/settings/billing`); await page.getByRole("button", { name: "I paid, check now" }).click(); await page.getByText("No payment has arrived yet").waitFor();
    const body = JSON.stringify({ id: run % 1e9, name: "#1001", email: owner.email, currency: "USD", customer: { id: run }, line_items: [{ variant_id: 2, price: "59.00" }], processed_at: new Date().toISOString() });
    // Sent from the page, so that it takes the same way to the function; the signature travels in the test's own request below.
    const port = await new Promise((r) => { const x = http.createServer().listen(0, "127.0.0.1", () => { const p = x.address().port; x.close(() => r(p)); }); });
    const { spawn } = await import("node:child_process"), hook = spawn(`${root}node_modules/.bin/deno`, ["run", "-A", "--quiet", "--config", "supabase/functions/deno.json", "supabase/functions/shopify-webhook/index.ts"], { cwd: root, stdio: "ignore", env: { ...process.env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: s.API_URL, SUPABASE_ANON_KEY: s.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY, NO_PROXY: "127.0.0.1" } });
    process.on("exit", () => hook.kill());
    let r; for (let i = 0; i < 80 && !r; i++) { r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", body, headers: { "x-shopify-topic": "orders/paid", "x-shopify-hmac-sha256": createHmac("sha256", "a-signing-secret-from-shopify").update(body).digest("base64") } }).catch(() => null); if (!r) await new Promise((z) => setTimeout(z, 150)); }
    ok("the notification is accepted", (await r.json()).result === "applied");
    await page.getByRole("button", { name: "I paid, check now" }).click(); await page.getByText("Your subscription runs in our Shopify store. Paid until").waitFor(); ok("plan", await page.getByRole("button", { name: "Your plan" }).isDisabled()); await shot("billing");
    await page.getByRole("button", { name: "Manage or cancel subscription" }).click(); ok("leads to the store account", (await d.getByRole("link", { name: "Open my Shopify account" }).getAttribute("href")) === "https://shop.example.com/account"); await d.getByRole("button", { name: "Close" }).click();
  });
  await step("the administrator sees the payment, suspends and deletes the customer", async () => {
    await page.goto(`${URL_}/app`); await page.getByRole("button", { name: "Log out" }).click(); await page.waitForURL("**/login"); await login(boss, "login"); await page.waitForURL("**/app"); await page.goto(`${URL_}/admin`);
    await tab("Payments"); await page.getByRole("cell", { name: "$59.00" }).first().waitFor();
    await tab("Customers"); await page.getByLabel("Search e-mail").fill(owner.email); await page.waitForTimeout(700); await page.getByRole("button", { name: "Suspend" }).click(); await d.getByRole("button", { name: "Suspend" }).click(); await page.getByText("Suspended").waitFor(); await shot("admin-customers");
    await page.getByRole("button", { name: "Activate" }).click(); await d.getByRole("button", { name: "Activate" }).click(); await page.getByText("Suspended").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Delete" }).click(); await d.getByRole("button", { name: "Delete account" }).click(); await page.getByText("Nothing here").waitFor();
    ok("the account is gone", !(await service.from("users").select("id").eq("id", owner.id)).data.length);
  });
  await service.from("shopify_orders").delete().neq("id", ""); await service.from("site_settings").delete().neq("key", ""); await service.auth.admin.deleteUser(boss.id);
  execFileSync("docker", ["exec", "supabase_db_nexo", "psql", "-U", "postgres", "-qc", "delete from private.settings"]);
});
