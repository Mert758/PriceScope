import { BrowserWindow, Menu, app, net, protocol, screen, session, shell } from "electron";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/*
 * NEXO for Windows and macOS. The window shows the bundled web files from app://nexo and nothing else: no remote page,
 * no Node access in the page, links open in the person's browser.
 */
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "web"), HOME = "app://nexo/", INDEX = path.join(WEB, "index.html");
const outside = (url) => { if (/^(https:|mailto:|tel:)/.test(url)) void shell.openExternal(url); };

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
const memory = () => path.join(app.getPath("userData"), "window.json");
function bounds() {
  const fallback = { width: 1360, height: 880 };
  try {
    const b = JSON.parse(readFileSync(memory(), "utf8")), a = screen.getDisplayMatching(b).workArea;
    // A window that was on a screen which is gone would be invisible.
    return b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80 ? b : fallback;
  } catch { return fallback; }
}
function open() {
  win = new BrowserWindow({ ...bounds(), minWidth: 380, minHeight: 560, title: "NEXO", backgroundColor: "#05080d", autoHideMenuBar: true, show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  win.once("ready-to-show", () => win.show());
  win.on("close", () => { try { writeFileSync(memory(), JSON.stringify(win.getNormalBounds())); } catch { /* only comfort */ } });
  win.on("closed", () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`blob:${HOME.slice(0, -1)}`)) return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } } };
    outside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(HOME)) { e.preventDefault(); outside(url); } });
  void win.loadURL(HOME);
}

app.whenReady().then(() => {
  // The page is hashed the way the browser reads it: with plain line ends, also when the files were built on Windows.
  const html = readFileSync(INDEX, "utf8").replace(/\r\n?/g, "\n"), hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`).join(" ");
  const db = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(readFileSync(path.join(WEB, "server.txt"), "utf8"))?.[0] ?? "";
  const csp = `default-src 'none'; script-src 'self' ${hashes} 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: ${db}; media-src blob: https:; connect-src 'self' blob: ${db} ${db.replace("https", "wss")}; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'`;
  protocol.handle("app", async (req) => {
    const { host, pathname } = new URL(req.url);
    if (host !== "nexo") return new Response("", { status: 404 });
    let file = path.normalize(path.join(WEB, decodeURIComponent(pathname)));
    if (!file.startsWith(WEB + path.sep) || !existsSync(file) || statSync(file).isDirectory()) file = path.extname(pathname) ? "" : INDEX;
    if (!file) return new Response("", { status: 404 });
    const r = await net.fetch(pathToFileURL(file).href), headers = new Headers(r.headers);
    if (file === INDEX) { headers.set("content-type", "text/html; charset=utf-8"); headers.set("content-security-policy", csp); }
    headers.set("x-content-type-options", "nosniff");
    return new Response(r.body, { status: r.status, headers });
  });
  const allowed = new Set(["clipboard-sanitized-write", "fullscreen"]);
  session.defaultSession.setPermissionRequestHandler((_, name, done) => done(allowed.has(name)));
  session.defaultSession.setPermissionCheckHandler((_, name) => allowed.has(name));
  if (process.platform === "darwin") Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { label: "View", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] }, { role: "windowMenu" }]));
  else Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "NEXO", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }, { type: "separator" }, { role: "quit" }] }, { role: "editMenu" }]));
  open();
  app.on("activate", () => { if (!win) open(); });
});
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
