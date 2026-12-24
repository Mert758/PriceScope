import { ArrowLeft, Laptop, Menu, Smartphone, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useNavigate } from "react-router";
import { IS_APP } from "@/lib/app";
import { useSession } from "@/lib/session";
import { useSite } from "@/lib/site";
import { LanguageSelect, ThemeToggle } from "./controls";
import { ButtonLink, IconButton, Logo, cx } from "./ui";

export function SiteLayout() {
  const { t } = useTranslation(), { session } = useSession(), nav = useNavigate(), [open, setOpen] = useState(false);
  const links = (["features", "preview", "pricing", "faq"] as const).map((k) => <a key={k} href={`${import.meta.env.BASE_URL}#${k}`} onClick={() => setOpen(false)} className="py-2 text-soft hover:text-ink">{t(`land.nav.${k}`)}</a>);
  // Inside the app these pages are only read in between: a way back instead of the website around them.
  if (IS_APP) return <div className="min-h-dvh bg-surface"><header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-3"><IconButton label={t("common.back")} icon={ArrowLeft} className="rtl:-scale-x-100" onClick={() => (window.history.length > 1 ? nav(-1) : nav("/"))} /><Logo /></header><main id="main"><Outlet /></main></div>;
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-onbrand focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t("common.skip")}</a>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5">
          <Link to="/" aria-label="NEXO"><Logo /></Link><nav className="ms-4 hidden gap-6 lg:flex">{links}</nav>
          <div className="ms-auto flex items-center gap-1 sm:gap-2"><LanguageSelect /><ThemeToggle /><span className="hidden items-center gap-2 lg:flex">{session ? <ButtonLink to="/app">{t("nav.dashboard")}</ButtonLink> : <><ButtonLink kind="ghost" to="/login">{t("land.nav.login")}</ButtonLink><ButtonLink to="/signup">{t("land.trial")}</ButtonLink></>}</span><IconButton className="lg:hidden" label={t("common.menu")} aria-expanded={open} icon={open ? X : Menu} onClick={() => setOpen(!open)} /></div>
        </div>
        {open && <nav className="flex flex-col border-t border-line px-5 py-3 lg:hidden">{links}<div className="mt-2 flex gap-2">{session ? <ButtonLink to="/app">{t("nav.dashboard")}</ButtonLink> : <><ButtonLink kind="secondary" to="/login">{t("land.nav.login")}</ButtonLink><ButtonLink to="/signup">{t("land.trial")}</ButtonLink></>}</div></nav>}
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer />
    </div>
  );
}

const Play = () => <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d="M6 4.5v15L18.5 12z" /></svg>;
const Win = () => <svg viewBox="0 0 24 24" className="size-7" fill="currentColor" aria-hidden><path d="M3 5.4 10.6 4.3v7.2H3zM11.6 4.2 21 2.8v8.7h-9.4zM3 12.5h7.6v7.2L3 18.6zM11.6 12.5H21v8.7l-9.4-1.4z" /></svg>;
function Footer() {
  const { t } = useTranslation(), { contact: c } = useSite(), { session } = useSession(), home = import.meta.env.BASE_URL, digits = (s: string) => s.replace(/[^+\d]/g, "");
  const out = (href: string, text: string) => <a href={href} dir="ltr" className="break-words underline underline-offset-3 hover:text-link" {...(href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{text}</a>;
  const rows = ([[t("foot.email"), c.email && out(`mailto:${c.email}`, c.email)], [t("foot.phone"), c.phone && out(`tel:${digits(c.phone)}`, c.phone)], ["WhatsApp", c.whatsapp && out(`https://wa.me/${digits(c.whatsapp).replace("+", "")}`, c.whatsapp)], [t("foot.address"), c.address], [t("foot.hours"), c.hours], ...(["instagram", "linkedin", "x"] as const).map((k): [string, ReactNode] => [{ instagram: "Instagram", linkedin: "LinkedIn", x: "X" }[k], c[k] && out(c[k], c[k].replace(/^https:\/\/(www\.)?/, ""))])] as [string, ReactNode][]).filter(([, v]) => v);
  const link = "w-fit underline underline-offset-3 hover:text-link";
  return (
    <footer className="border-t border-line bg-bg">
      <div className="mx-auto grid max-w-[1200px] gap-x-14 gap-y-11 px-5 py-14 md:grid-cols-2 lg:grid-cols-[1.35fr_0.75fr_1.2fr]">
        <section><Logo /><p className="mt-3 max-w-xs text-[15px] text-soft">{t("land.closing")}</p>
          <h2 className="mt-9 text-base">{t("foot.contact")}</h2>
          {rows.length > 0 && <dl className="mt-3 grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)] gap-x-6 gap-y-3">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0">{v}</dd></div>)}</dl>}
          <p className="mt-3"><Link to="/contact" className={link}>{t("contact.title")}</Link></p></section>
        <nav aria-label="NEXO" className="flex flex-col gap-5"><a className={link} href={`${home}#pricing`}>{t("land.nav.pricing")}</a><Link className={link} to="/demo">{t("land.nav.preview")}</Link><a className={link} href={`${home}#faq`}>{t("land.nav.faq")}</a><Link className={link} to={session ? "/app" : "/login"}>{t(session ? "nav.dashboard" : "land.nav.login")}</Link><Link className={link} to="/privacy">{t("foot.privacy")}</Link><Link className={link} to="/terms">{t("foot.terms")}</Link></nav>
        <section className="md:max-lg:col-span-2"><h2 className="text-base">{t("foot.apps")}</h2>
          <ul className="mt-3 flex flex-wrap gap-3">{([["Google Play", <Play key="i" />], ["App Store", <Smartphone key="i" size={28} strokeWidth={1.8} aria-hidden />], ["Windows", <Win key="i" />], ["Mac", <Laptop key="i" size={28} strokeWidth={1.8} aria-hidden />]] as [string, ReactNode][]).map(([name, icon]) => <li key={name} className="flex items-center gap-3 rounded-xl border border-[#4a4f57] bg-black px-4 py-2.5 text-white">{icon}<span className="leading-tight"><span className="block text-[13px] text-[#c9ced6]">{t("foot.soon")}</span><span className="block text-lg font-semibold tracking-tight" dir="ltr">{name}</span></span></li>)}</ul></section>
      </div>
      <p className="mx-auto max-w-[1200px] px-5 pb-10 text-sm text-muted">© {new Date().getFullYear()} {c.company || "NEXO"}{c.register && `, ${c.register}`}</p>
    </footer>
  );
}

/** A quiet, centred page for one form. */
export function FormPage({ title, sub, children, wide, card }: { title: string; sub?: ReactNode; children: ReactNode; wide?: boolean; /** Heading and form together in one card. */ card?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg px-5 py-5"><title>{`${title} | NEXO`}</title>
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between"><Link to="/" aria-label="NEXO"><Logo /></Link><span className="flex items-center gap-1"><LanguageSelect /><ThemeToggle /></span></header>
      <main className={cx("mx-auto my-auto w-full py-10", wide ? "max-w-2xl" : "max-w-md")}><div className={card ? "panel p-6 sm:p-8" : undefined}><h1 className={card ? "text-3xl tracking-tight" : "text-2xl"}>{title}</h1>{sub && <p className={card ? "mt-2 text-lg text-soft" : "mt-1 text-soft"}>{sub}</p>}<div className="mt-6">{children}</div></div></main>
    </div>
  );
}
