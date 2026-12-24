import { Compass } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { db, useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { Button, IconButton, cx } from "./ui";

/** Page of each step, and what is outlined there (when it is visible on this screen). */
const STEPS: [string, string | null][] = [["", null], ["import", "main .border-dashed"], ["", "main .nx-readout, main dl.panel, main .panel"], ["analyst", "main textarea, main .nx-command"], ["recommendations", "main .panel"], ["settings/ai", "main .panel"]];
const Ctx = createContext<() => void>(() => {});
export const useTour = () => useContext(Ctx);
export const TourButton = () => { const { t } = useTranslation(); return <IconButton label={t("tour.again")} icon={Compass} onClick={useTour()} />; };

/** Opens by itself after the very first login of an account, never again after that. */
export function TourProvider({ children }: { children: ReactNode }) {
  const { profile, refreshProfile } = useSession(), { store, base } = useWorkspace(), nav = useNavigate(), first = store.mode === "live" && !!profile && !profile.tutorial_done_at;
  const [step, setStep] = useState<number | null>(null), offered = useRef(false);
  useEffect(() => { if (first && !offered.current) { offered.current = true; setStep(0); } }, [first]);
  const end = useCallback(async () => {
    setStep(null); nav(base);
    if (first && profile) { await db().from("users").update({ tutorial_done_at: new Date().toISOString() }).eq("id", profile.id); await refreshProfile(); }
  }, [first, profile, refreshProfile, nav, base]);
  return <Ctx.Provider value={useCallback(() => setStep(0), [])}>{children}{step !== null && <Card step={step} go={setStep} end={() => void end()} />}</Ctx.Provider>;
}

function Card({ step, go, end }: { step: number; go: (n: number) => void; end: () => void }) {
  const { t } = useTranslation(), { base } = useWorkspace(), nav = useNavigate(), { pathname } = useLocation(), [to, target] = STEPS[step], next = useRef<HTMLButtonElement>(null), last = step === STEPS.length - 1, page = `${base}${to && `/${to}`}`;
  // Only a step change moves the page. Whoever clicks elsewhere meanwhile is not pulled back.
  const move = useRef(nav);
  move.current = nav;
  useEffect(() => { move.current(page); next.current?.focus({ preventScroll: true }); }, [page, step]);
  useEffect(() => {
    if (!target || pathname.replace(/\/$/, "") !== page) return;
    let el: Element | undefined, tries = 0;
    // The page may still be loading its part of the app.
    const look = setInterval(() => {
      el = [...document.querySelectorAll(target)].find((x) => x.getClientRects().length && getComputedStyle(x).visibility !== "hidden");
      if (el) { el.classList.add("tour-on"); el.scrollIntoView({ block: "nearest" }); }
      if (el || ++tries > 20) clearInterval(look);
    }, 150);
    return () => { clearInterval(look); el?.classList.remove("tour-on"); };
  }, [target, page, pathname]);
  return (
    <section role="dialog" aria-labelledby="tour-title" onKeyDown={(e) => { if (e.key === "Escape") end(); }} className="no-print fixed inset-x-4 bottom-4 z-50 rounded-xl border-2 border-accent bg-surface p-5 shadow-2xl sm:inset-x-auto sm:end-6 sm:bottom-6 sm:w-[390px]">
      <p className="text-sm text-muted">{t("tour.step", { n: step + 1, m: STEPS.length })}</p>
      <div className="mt-2 flex gap-1.5" aria-hidden>{STEPS.map((_, i) => <i key={i} className={cx("h-1 w-7 rounded-full", i <= step ? "bg-accent" : "bg-line2")} />)}</div>
      <div aria-live="polite"><h2 id="tour-title" className="mt-3 text-lg">{t(`tour.s${step + 1}h`)}</h2><p className="mt-1 text-[15px] text-soft">{t(`tour.s${step + 1}p`)}</p></div>
      <div className="mt-4 flex items-center justify-between gap-2"><Button size="sm" kind="ghost" onClick={end}>{t("tour.skip")}</Button><span className="flex gap-2">{step > 0 && <Button size="sm" kind="secondary" onClick={() => go(step - 1)}>{t("tour.back")}</Button>}<button ref={next} type="button" className="min-h-8 rounded-lg bg-brand px-4 text-sm font-medium text-onbrand hover:opacity-88" onClick={() => (last ? end() : go(step + 1))}>{t(last ? "tour.done" : "tour.next")}</button></span></div>
    </section>
  );
}
