import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "./ui.tsx";
export interface TourStep { to?: string; target?: string; title: string; text: string }
/** A short tour. It can be skipped at any step and never blocks the page. */
export function Tour({ steps, onEnd, tr }: { steps: TourStep[]; onEnd: () => void; tr?: boolean }) {
  const [i, go] = useState(0), s = steps[i], nav = useNavigate(), { pathname } = useLocation(), next = useRef<HTMLButtonElement>(null), move = useRef(nav), last = i === steps.length - 1; move.current = nav;
  useEffect(() => { if (s.to !== undefined) move.current(s.to); next.current?.focus({ preventScroll: true }); }, [s]);
  useEffect(() => { if (!s.target) return; let el: Element | undefined, n = 0; const look = setInterval(() => { el = [...document.querySelectorAll(s.target!)].find((x) => x.getClientRects().length); if (el) { el.classList.add("tour-on"); el.scrollIntoView({ block: "center" }); } if (el || ++n > 20) clearInterval(look); }, 150); return () => { clearInterval(look); el?.classList.remove("tour-on"); }; }, [s, pathname]);
  return <section role="dialog" aria-labelledby="tour-t" onKeyDown={(e) => { if (e.key === "Escape") onEnd(); }} className="arrive fixed inset-x-3 bottom-3 z-[60] border-2 border-blue bg-surface p-5 text-ink shadow-2xl max-md:bottom-16 sm:left-auto sm:right-6 sm:w-96 md:bottom-6">
    <div className="flex gap-1.5" aria-hidden>{steps.map((_, k) => <i key={k} className={`h-1 flex-1 ${k <= i ? "bg-blue" : "bg-line"}`} />)}</div>
    <div aria-live="polite"><h2 id="tour-t" className="mt-3 text-lg font-semibold">{s.title}</h2><p className="mt-1 text-soft">{s.text}</p></div>
    <div className="mt-4 flex items-center justify-between gap-2"><button type="button" className="link" onClick={onEnd}>{tr ? "Turu atla" : "Skip the tour"}</button><span className="flex gap-2">{i > 0 && <Button onClick={() => go(i - 1)}>{tr ? "Geri" : "Back"}</Button>}<button ref={next} type="button" className="min-h-9 rounded-md bg-blue px-3.5 font-medium text-on-blue" onClick={() => last ? onEnd() : go(i + 1)}>{last ? (tr ? "Başla" : "Start") : tr ? "İleri" : "Next"}</button></span></div></section>;
}
export const APP_TOUR: TourStep[] = [
  { to: "/", title: "Welcome", text: "Here you give the whole company an instruction. The departments it needs light up while you write." , target: "#main textarea" },
  { to: "/office", title: "The office floor", text: "Every small person is a department. Click one to give it a concrete job, such as a quote or a job posting.", target: "#main canvas" },
  { to: "/departments/finance", title: "Your own figures", text: "Each department keeps a register. The results get as good as the entries you add there.", target: "[role=tablist]" },
  { to: "/approvals", title: "You decide", text: "Nothing is sent, bought or signed without you. Open decisions wait here.", target: "#main h1" },
  { to: "/ai", title: "Your own AI accounts", text: "If you like, connect your own accounts, one per department: for example ElevenLabs for Marketing. Without them everything runs on fixed rules.", target: "#own-ai" },
];
export const LIGHT_TOUR = APP_TOUR.map((s) => (s.to === "/office" ? { to: "/departments", title: "The departments", text: "Twenty departments with their own registers and methods. Open one to give it a task.", target: "#main h1" } : s));
