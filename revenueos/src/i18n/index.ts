import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import en, { type Locale } from "./en";

export const LANGUAGES = { en: "English", tr: "Türkçe", de: "Deutsch", es: "Español", ar: "العربية" } as const;
export type Lang = keyof typeof LANGUAGES;
export const isLang = (x: unknown): x is Lang => typeof x === "string" && x in LANGUAGES;

const loaders: Record<Exclude<Lang, "en">, () => Promise<{ default: Locale }>> = {
  tr: () => import("./tr"), de: () => import("./de"), es: () => import("./es"), ar: () => import("./ar"),
};
const KEY = "revenueos.lang";

export async function setLanguage(lang: Lang) {
  if (lang !== "en" && !i18next.hasResourceBundle(lang, "translation")) i18next.addResourceBundle(lang, "translation", (await loaders[lang]()).default);
  await i18next.changeLanguage(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  localStorage.setItem(KEY, lang);
}

export async function startI18n() {
  await i18next.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
  const saved = localStorage.getItem(KEY), guess = navigator.languages.map((l) => l.slice(0, 2)).find(isLang);
  const lang = isLang(saved) ? saved : guess ?? "en";
  try { await setLanguage(lang); } catch { await setLanguage("en"); }
}
