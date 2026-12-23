import { Languages, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, setLanguage, type Lang } from "@/i18n";
import { db, useSession } from "@/lib/session";
import { IconButton } from "./ui";

export function LanguageSelect() {
  const { t, i18n } = useTranslation(), { session } = useSession();
  return (
    <label className="inline-flex min-h-9 items-center gap-1.5 text-sm text-soft"><Languages size={17} aria-hidden /><span className="sr-only">{t("common.language")}</span>
      <select className="cursor-pointer rounded-md bg-transparent py-1 pe-1 hover:text-ink" value={i18n.language} onChange={(e) => {
        const lang = e.target.value as Lang;
        void setLanguage(lang);
        if (session) void db().from("users").update({ locale: lang }).eq("id", session.user.id);
      }}>{Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k} className="bg-surface text-ink">{v}</option>)}</select>
    </label>
  );
}
export function ThemeToggle() {
  const { t } = useTranslation(), [dark, set] = useState(document.documentElement.dataset.theme === "dark");
  return <IconButton label={t(dark ? "common.light" : "common.dark")} icon={dark ? Sun : Moon} onClick={() => {
    const next = dark ? "light" : "dark";
    if (dark) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = "dark";
    localStorage.setItem("revenueos.theme", next);
    set(!dark);
  }} />;
}
