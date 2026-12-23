import { Menu, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet } from "react-router";
import { COMPANY } from "@/lib/config";
import { useSession } from "@/lib/session";
import { LanguageSelect, ThemeToggle } from "./controls";
import { ButtonLink, IconButton, Logo, cx } from "./ui";

export function SiteLayout() {
  const { t } = useTranslation(), { session } = useSession(), [open, setOpen] = useState(false);
  const links = (["features", "preview", "pricing", "faq"] as const).map((k) => <a key={k} href={`${import.meta.env.BASE_URL}#${k}`} onClick={() => setOpen(false)} className="py-2 text-soft hover:text-ink">{t(`land.nav.${k}`)}</a>);
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-onbrand focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t("common.skip")}</a>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5">
          <Link to="/" aria-label="RevenueOS"><Logo /></Link><nav className="ms-4 hidden gap-6 lg:flex">{links}</nav>
          <div className="ms-auto flex items-center gap-1 sm:gap-2"><LanguageSelect /><ThemeToggle /><span className="hidden items-center gap-2 lg:flex">{session ? <ButtonLink to="/app">{t("nav.dashboard")}</ButtonLink> : <><ButtonLink kind="ghost" to="/login">{t("land.nav.login")}</ButtonLink><ButtonLink to="/signup">{t("land.trial")}</ButtonLink></>}</span><IconButton className="lg:hidden" label={t("common.menu")} aria-expanded={open} icon={open ? X : Menu} onClick={() => setOpen(!open)} /></div>
        </div>
        {open && <nav className="flex flex-col border-t border-line px-5 py-3 lg:hidden">{links}<div className="mt-2 flex gap-2">{session ? <ButtonLink to="/app">{t("nav.dashboard")}</ButtonLink> : <><ButtonLink kind="secondary" to="/login">{t("land.nav.login")}</ButtonLink><ButtonLink to="/signup">{t("land.trial")}</ButtonLink></>}</div></nav>}
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <footer className="border-t border-line bg-bg">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-5 py-12 sm:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div><Logo /><p className="mt-3 max-w-xs text-[15px] text-soft">{t("land.closing")}</p>{COMPANY.name && <address className="mt-4 text-sm text-muted not-italic">{COMPANY.name}{COMPANY.address && <><br />{COMPANY.address}</>}{COMPANY.register && <><br />{COMPANY.register}</>}{COMPANY.email && <><br /><a className="link" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></>}</address>}</div>
          <FooterCol title={t("land.product")}><a href={`${import.meta.env.BASE_URL}#features`}>{t("land.nav.features")}</a><a href={`${import.meta.env.BASE_URL}#pricing`}>{t("land.nav.pricing")}</a><Link to="/demo">{t("land.nav.preview")}</Link></FooterCol>
          <FooterCol title={t("land.company")}><Link to="/contact">{t("land.contact")}</Link><a href={`${import.meta.env.BASE_URL}#faq`}>{t("land.nav.faq")}</a></FooterCol>
          <FooterCol title={t("land.legal")}><Link to="/terms">{t("land.terms")}</Link><Link to="/privacy">{t("land.privacy")}</Link></FooterCol>
        </div>
        <p className="mx-auto max-w-[1200px] border-t border-line px-5 py-5 text-sm text-muted">© {new Date().getFullYear()} {COMPANY.name || "RevenueOS"}. {t("land.rights")}</p>
      </footer>
    </div>
  );
}
const FooterCol = ({ title, children }: { title: string; children: ReactNode }) => <nav aria-label={title} className="flex flex-col items-start gap-2 text-[15px] [&_a]:text-soft [&_a:hover]:text-ink"><h2 className="text-[15px]">{title}</h2>{children}</nav>;

/** A quiet, centred page for one form. */
export function FormPage({ title, sub, children, wide }: { title: string; sub?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg px-5 py-5"><title>{`${title} | RevenueOS`}</title>
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between"><Link to="/" aria-label="RevenueOS"><Logo /></Link><span className="flex items-center gap-1"><LanguageSelect /><ThemeToggle /></span></header>
      <main className={cx("mx-auto my-auto w-full py-10", wide ? "max-w-2xl" : "max-w-md")}><h1 className="text-2xl">{title}</h1>{sub && <p className="mt-1 text-soft">{sub}</p>}<div className="mt-6">{children}</div></main>
    </div>
  );
}
