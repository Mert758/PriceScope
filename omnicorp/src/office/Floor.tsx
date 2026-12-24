import { useEffect, useRef, useState } from "react";
import { bySlug } from "@engine/departments/index.ts";
import { drawRoom, drawScene, drawTags, px, SHIRT, WORLD } from "./draw.ts";
import { type Doing, Office } from "./sim.ts";
import { type Lang, NAMES, T } from "./text.ts";

/** The living office. Departments in `working` hurry to their desks and stay there until they are done. */
export function Floor({ working, lang, selected, onPick }: { working: string[]; lang: Lang; selected?: string | null; onPick: (slug: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), scroller = useRef<HTMLDivElement>(null), office = useRef<Office>(null!), hot = useRef(-1), lg = useRef(lang), [pause, setPause] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches), still = useRef(pause), [card, setCard] = useState<{ i: number; doing: Doing; busy: boolean; x: number; y: number } | null>(null), pinned = useRef(-1), pickRef = useRef(onPick), t = T[lang]; pickRef.current = onPick;
  office.current ??= new Office(); lg.current = lang; still.current = pause;
  pinned.current = selected ? office.current.people.findIndex((p) => p.slug === selected) : -1;
  const jobs = working.join(); useEffect(() => { office.current.setJobs(jobs ? jobs.split(",") : []); }, [jobs]);
  useEffect(() => {
    const el = canvas.current!, g = el.getContext("2d")!, room = document.createElement("canvas"), o = office.current; let k = 1, d = 1, frame = 0, last = performance.now(), t = 0, seen = true, tick = 0;
    const size = () => { d = Math.min(devicePixelRatio || 1, 2); const w = el.clientWidth; k = w / WORLD.w; el.width = w * d; el.height = Math.round(WORLD.h * k * d); room.width = el.width; room.height = el.height; const r = room.getContext("2d")!; r.scale(k * d, k * d); drawRoom(r); const s = scroller.current; if (s && s.scrollWidth > s.clientWidth && !s.scrollLeft) s.scrollLeft = (s.scrollWidth - s.clientWidth) * 0.42; };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!seen || !el.width || !room.width) return;
      if (!still.current) { t += dt; o.step(dt); } g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, el.width, el.height); g.drawImage(room, 0, 0); g.setTransform(k * d, 0, 0, k * d, 0, 0); const h = hot.current >= 0 ? hot.current : pinned.current; drawScene(g, o, t, h); g.setTransform(d, 0, 0, d, 0, 0); drawTags(g, o, k, (s) => NAMES[lg.current][s], h, t);
      if (++tick % 6 === 0) { if (hot.current < 0) setCard((c) => (c ? null : c)); else { const p = o.people[h], [x, y] = px(p.x + 0.5, p.y + 0.5); setCard({ i: h, doing: p.doing === "walk" ? "walk" : p.doing, busy: p.busy, x: x * k, y: (y - 58) * k }); } }
    };
    const hit = (e: PointerEvent) => { const b = el.getBoundingClientRect(), x = (e.clientX - b.left) / k, y = (e.clientY - b.top) / k; let best = -1, dist = 30; for (const p of o.people) { const [X, Y] = px(p.x + 0.5, p.y + 0.5), q = Math.hypot((x - X) * 1.1, (y - (Y - 26)) * 0.75); if (q < dist) { dist = q; best = p.i; } } return best; };
    const move = (e: PointerEvent) => { if (e.pointerType !== "touch") { hot.current = hit(e); el.style.cursor = hot.current >= 0 ? "pointer" : ""; } }, out = () => { hot.current = -1; }, click = (e: PointerEvent) => { const i = hit(e); if (i >= 0) { o.people[i].wave = 1; pickRef.current(o.people[i].slug); } };
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([x]) => { seen = x.isIntersecting; }); ro.observe(el); io.observe(el); el.addEventListener("pointermove", move); el.addEventListener("pointerleave", out); el.addEventListener("pointerup", click); frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", out); el.removeEventListener("pointerup", click); };
  }, []);
  const p = card && office.current.people[card.i], dept = p && bySlug[p.slug];
  return <div className="relative"><div ref={scroller} className="rail overflow-x-auto overscroll-x-contain"><div className="relative mx-auto w-full min-w-[52rem] max-w-[86rem]">
    <canvas ref={canvas} role="img" aria-label={t.floorLabel} className="block w-full touch-pan-x touch-pan-y" style={{ aspectRatio: `${WORLD.w}/${WORLD.h}` }} />
    {card && dept && <div className="pointer-events-none absolute z-10 w-60 -translate-x-1/2 -translate-y-full border border-blue/60 bg-[#0a111bf5] p-3 text-sm shadow-xl" style={{ left: Math.max(124, Math.min((canvas.current?.clientWidth ?? 900) - 124, card.x)), top: Math.max(130, card.y - 12) }}><p className="flex items-center gap-2 font-semibold"><span className="size-2.5 rounded-full" style={{ background: SHIRT[dept.slug] }} />{NAMES[lang][dept.slug]}</p><p className="mt-0.5 text-blue">{card.busy ? t.busy : t.doing[card.doing]}</p><p className="mt-1.5 leading-snug text-mist">{t.jobs[dept.slug]}</p><p className="mt-2 text-blue">{t.open}</p></div>}
  </div></div>
  <button type="button" onClick={() => setPause(!pause)} aria-pressed={pause} className="absolute right-3 top-3 border border-navy-3 bg-[#0a111bd9] px-3 py-1.5 text-sm text-mist hover:text-ink">{pause ? t.play : t.pause}</button></div>;
}
