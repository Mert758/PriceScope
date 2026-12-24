import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor, SystemBars, SystemBarsStyle, registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

/*
 * NEXO runs as an installed app on iOS, Android, Windows and macOS, and in the browser. Everything that differs is here.
 * iOS and Android use Capacitor, the desktop uses Electron, which serves the same files from app://nexo.
 */
const native = Capacitor.getPlatform();
export const PLATFORM: "ios" | "android" | "desktop" | "web" = native === "ios" || native === "android" ? native : globalThis.location?.protocol === "app:" ? "desktop" : "web";
export const IS_APP = PLATFORM !== "web";
/** Apple and Google do not allow digital plans to be sold past their own payment, nor links to such an offer. These apps show the plan only. */
export const IS_MOBILE_APP = PLATFORM === "ios" || PLATFORM === "android";

/** An address other people or an e-mail can open. An app has none of its own, so it is the one of the website. */
export const web = (path: string) => IS_APP ? new URL(path, import.meta.env.VITE_SITE_URL).href : new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href;
export async function openUrl(url: string) { if (IS_MOBILE_APP) await Browser.open({ url }); else window.open(url, "_blank", "noopener"); }

const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });
/** A phone has no download folder to speak of: the file goes to its share sheet, from there to Files, Drive or an e-mail. */
export async function saveFile(name: string, blob: Blob) {
  if (IS_MOBILE_APP) {
    const { uri } = await Filesystem.writeFile({ path: name, data: await base64(blob), directory: Directory.Cache });
    try { await Share.share({ title: name, files: [uri] }); } catch (e) { if (!/cancel/i.test(String(e))) throw e; }
    return;
  }
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** Shows a stored receipt. The address is fetched first, so the browser gets its tab before that and does not block it. */
export async function openFile(find: () => Promise<string | undefined>) {
  if (IS_MOBILE_APP) {
    const url = await find();
    if (url?.startsWith("blob:")) { const b = await (await fetch(url)).blob(); await saveFile(`receipt.${b.type.split("/")[1] || "pdf"}`, b); } else if (url) await openUrl(url);
    return;
  }
  if (IS_APP) { const url = await find(); if (url) window.open(url, "_blank"); return; }
  const tab = window.open("", "_blank"), url = await find();
  if (url && tab) { tab.opener = null; tab.location.href = url; } else tab?.close();
}
export const FAILED = "nexo:failed";

const Bars = registerPlugin<{ color(o: { color: string }): Promise<void> }>("NexoBars");
export function matchSystemBars(dark: boolean) {
  if (!IS_MOBILE_APP) return;
  void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
  if (PLATFORM === "android") void Bars.color({ color: dark ? "#05080d" : "#f7f8fa" }).catch(() => undefined);
}

export function startApp() {
  if (!IS_APP) return;
  document.documentElement.classList.add("app", `app-${PLATFORM}`);
  matchSystemBars(document.documentElement.dataset.theme === "dark");
  // Links that would leave the app: files are saved, everything else opens in the browser.
  document.addEventListener("click", (e) => {
    const a = (e.target as Element).closest?.("a");
    if (!a || !a.href) return;
    if (a.hasAttribute("download")) {
      if (!IS_MOBILE_APP) return;
      e.preventDefault();
      void fetch(a.href).then((r) => r.blob()).then((b) => saveFile(a.download || a.pathname.split("/").pop()!, b)).catch(() => dispatchEvent(new Event(FAILED)));
    } else if (a.target === "_blank") {
      e.preventDefault();
      void openUrl(a.origin === window.location.origin ? web(a.pathname.slice(1)) : a.href);
    }
  }, true);
  if (PLATFORM === "android") void App.addListener("backButton", ({ canGoBack }) => {
    const open = [...document.querySelectorAll("dialog[open]")].pop();
    if (open) open.dispatchEvent(new Event("cancel", { cancelable: true })); else if (canGoBack) window.history.back(); else void App.exitApp();
  });
}
