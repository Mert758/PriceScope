import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router";
import { Ledger, localToday } from "@engine";
import { LanguageSelect, ThemeToggle } from "@/components/controls";
import { ButtonLink, Loading, Logo } from "@/components/ui";
import { buildDemo } from "@/data/demo";
import { useSession } from "@/lib/session";
import LandingCore from "@/nexus/landing-core";

/** First screen of the installed app. Whoever is logged in goes straight to work. */
export default function Welcome() {
  const { t } = useTranslation(), { ready, session } = useSession(), today = localToday(), ledger = useMemo(() => new Ledger(buildDemo(today)), [today]);
  if (!ready) return <Loading full />;
  if (session) return <Navigate to="/app" replace />;
  return (
    <div className="flex min-h-dvh flex-col bg-bg px-6 py-5"><title>NEXO</title>
      <header className="flex items-center justify-between"><Logo /><span className="flex items-center gap-1"><LanguageSelect /><ThemeToggle /></span></header>
      <main className="mx-auto my-auto grid w-full max-w-5xl items-center gap-x-14 gap-y-6 py-6 md:grid-cols-2">
        <div className="mx-auto w-full max-w-[270px] md:max-w-md" aria-hidden><LandingCore ledger={ledger} today={today} /></div>
        <div className="max-md:text-center"><h1 className="text-3xl tracking-tight md:text-4xl">{t("land.headline")}</h1><p className="mt-3 text-lg text-soft">{t("land.closing")}</p>
          <div className="mt-7 flex flex-col gap-3"><ButtonLink size="lg" to="/login">{t("auth.login")}</ButtonLink><ButtonLink size="lg" kind="secondary" to="/signup">{t("auth.create")}</ButtonLink><ButtonLink size="lg" kind="ghost" to="/demo">{t("land.demo")}</ButtonLink></div></div>
      </main>
      <footer className="flex justify-center gap-6 text-sm text-muted"><Link className="hover:text-ink" to="/privacy">{t("foot.privacy")}</Link><Link className="hover:text-ink" to="/terms">{t("foot.terms")}</Link><Link className="hover:text-ink" to="/contact">{t("foot.contact")}</Link></footer>
    </div>
  );
}
