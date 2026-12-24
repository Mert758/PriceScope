import { SpeechRecognition as Native } from "@capacitor-community/speech-recognition";
import { IS_MOBILE_APP, PLATFORM } from "./app";

interface Recognition { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const w = globalThis as unknown as Record<string, (new () => Recognition) | undefined>;
// Electron carries the browser's interface, but not the service behind it.
const Speech = PLATFORM === "desktop" ? undefined : w.SpeechRecognition ?? w.webkitSpeechRecognition;
const LANG: Record<string, string> = { en: "en-US", tr: "tr-TR", de: "de-DE", es: "es-ES", ar: "ar-SA" };
export const canListen = IS_MOBILE_APP || !!Speech;

interface Handlers { text: (t: string) => void; end: () => void; fail: () => void }
/** Speech to text: the phone's own recognition in the apps, the browser's elsewhere. Returns a function that stops it. */
export function listen(lang: string, on: Handlers): () => void {
  const language = LANG[lang] ?? "en-US";
  if (!IS_MOBILE_APP) {
    const r = new Speech!();
    r.lang = language; r.interimResults = true;
    r.onresult = (e) => on.text(Array.from(e.results).map((x) => x[0].transcript).join(""));
    r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") on.fail(); };
    r.onend = on.end;
    try { r.start(); } catch { on.fail(); on.end(); }
    return () => r.stop();
  }
  let over = false;
  const finish = () => { if (over) return; over = true; void Native.removeAllListeners(); on.end(); };
  void (async () => {
    try {
      if (!(await Native.available()).available || (await Native.requestPermissions()).speechRecognition !== "granted") throw new Error("unavailable");
      if (over) return;
      await Native.addListener("partialResults", ({ matches }) => { if (matches?.[0]) on.text(matches[0]); });
      await Native.addListener("listeningState", ({ status }) => { if (status === "stopped") finish(); });
      await Native.start({ language, partialResults: true, popup: false, maxResults: 1 });
    } catch { if (!over) on.fail(); finish(); }
  })();
  return () => { void Native.stop().catch(() => undefined); finish(); };
}
