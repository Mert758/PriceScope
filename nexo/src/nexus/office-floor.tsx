import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useDark } from "@/lib/theme";
import type { DeptId, Reading } from "./departments";
import { BAR, COUNTER, DESKS, GLASS, H, Office, PLANTS, SOFA, TABLES, W, type Person } from "./office";

const DARK = { floor: ["#0c1825", "#0e1d2c"], edge: "#0a1420", wall: ["#0f2133", "#13293e"], glow: "#00c8ff", desk: ["#28425c", "#1b2f44", "#213951"], wood: ["#4a3b36", "#342925", "#3e312c"], soft: ["#3b4f9b", "#28376e", "#31438a"], metal: ["#5d7387", "#3d5063", "#4b6074"], chair: "#1a2a3b", leaf: "#2f9e6e", pot: "#8a5a44", rug: "rgba(0,200,255,.09)", pane: "rgba(120,210,255,.13)", line: "rgba(150,220,255,.5)", tag: "rgba(4,12,20,.86)", tagText: "#eaf6ff", tagLine: "rgba(120,190,230,.35)", sky: "#1b3a57", shade: "rgba(0,0,0,.35)", off: "#13202e" };
const LIGHT: typeof DARK = { floor: ["#eef2f7", "#e6ebf3"], edge: "#cfd7e3", wall: ["#dfe6f0", "#d3dce9"], glow: "#3478f6", desk: ["#ffffff", "#cdd6e2", "#dde4ed"], wood: ["#d8bfa6", "#b3977d", "#c5aa90"], soft: ["#8ea6ee", "#6a83d0", "#7b94df"], metal: ["#c4ced9", "#98a5b3", "#adb9c6"], chair: "#8592a6", leaf: "#2f9e6e", pot: "#b9795c", rug: "rgba(52,120,246,.1)", pane: "rgba(80,140,220,.14)", line: "rgba(60,110,190,.45)", tag: "rgba(255,255,255,.94)", tagText: "#101828", tagLine: "rgba(16,24,40,.18)", sky: "#a9cdf5", shade: "rgba(16,24,40,.16)", off: "#aeb9c8" };
const SKIN = ["#f1c7a5", "#d9a074", "#a86f45", "#7b4a2d", "#f6d7be"], HAIR = ["#4a3327", "#7a4d2e", "#d19a4a", "#39404d", "#a9b0ba", "#a5432b"];
const PAD = 14, WALL = 1.75;

/** Below this width the floor keeps its size and scrolls sideways, so that names stay readable. */
const MIN = 840;

export function OfficeFloor({ base, readings, running, match }: { base: string; readings: Reading[]; running: DeptId[]; match: (id: DeptId) => boolean }) {
  const { t } = useTranslation(), nav = useNavigate(), dark = useDark(), box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), office = useMemo(() => new Office(), []), hot = useRef<{ id: DeptId; x: number; y: number; w: number; h: number }[]>([]);
  const [over, setOver] = useState<{ id: DeptId; doing: Person["doing"] } | null>(null), aim = useRef<DeptId | null>(null);
  // Read inside the animation, which must not restart whenever a figure changes.
  const live = useRef({ readings, running, match, t }); live.current = { readings, running, match, t };

  useEffect(() => {
    const c = canvas.current!, host = box.current!, g = c.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches, C = dark ? DARK : LIGHT;
    let tw = 0, ox = 0, oy = 0, z = 0, frame = 0, before = 0, shown = true, width = 0, height = 0;
    const size = () => {
      width = Math.max(MIN, host.clientWidth); tw = ((width - PAD * 2) * 2) / (W + H); z = tw * 0.5; ox = PAD + (H * tw) / 2; oy = PAD + WALL * z + 8; height = Math.ceil(oy + ((W + H) * tw) / 4 + PAD);
      const d = Math.min(devicePixelRatio || 1, 2); c.width = width * d; c.height = height * d; c.style.width = `${width}px`; c.style.height = `${height}px`; g.setTransform(d, 0, 0, d, 0, 0); draw(before);
    };
    const at = (x: number, y: number, h = 0): [number, number] => [ox + ((x - y) * tw) / 2, oy + ((x + y) * tw) / 4 - h * z];
    const face = (pts: [number, number][], fill: string, stroke?: string) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
    const block = (x: number, y: number, w: number, d: number, h: number, [top, left, right]: string[], b = 0) => { face([at(x, y + d, b + h), at(x + w, y + d, b + h), at(x + w, y + d, b), at(x, y + d, b)], left); face([at(x + w, y, b + h), at(x + w, y + d, b + h), at(x + w, y + d, b), at(x + w, y, b)], right); face([at(x, y, b + h), at(x + w, y, b + h), at(x + w, y + d, b + h), at(x, y + d, b + h)], top); };
    const disc = (x: number, y: number, r: number, h: number, fill: string) => { const [a, b] = at(x, y, h); g.beginPath(); g.ellipse(a, b, r * tw * 0.5, r * tw * 0.25, 0, 0, 7); g.fillStyle = fill; g.fill(); };

    const room = () => {
      face([at(0, 0), at(W, 0), at(W, H), at(0, H)], C.floor[0], C.edge);
      for (let x = 0; x < W; x += 2) for (let y = 0; y < H; y += 2) if ((x + y) % 4 === 0) face([at(x, y), at(x + 2, y), at(x + 2, y + 2), at(x, y + 2)], C.floor[1]);
      face([at(0, 0, WALL), at(W, 0, WALL), at(W, 0), at(0, 0)], C.wall[1]); face([at(0, 0, WALL), at(0, H, WALL), at(0, H), at(0, 0)], C.wall[0]);
      for (let x = 1; x < 11; x += 3.5) face([at(x, 0, 1.45), at(x + 2.4, 0, 1.45), at(x + 2.4, 0, 0.6), at(x, 0, 0.6)], C.sky, C.line);
      for (let y = 1; y < 13; y += 3) face([at(0, y, 1.45), at(0, y + 2, 1.45), at(0, y + 2, 0.6), at(0, y, 0.6)], C.sky, C.line);
      face([at(16.7, 4.8), at(20.4, 4.8), at(20.4, 8.2), at(16.7, 8.2)], C.rug);
      // The sign follows the slope of the wall.
      const [a, b] = at(12.1, 0, 0.98); g.save(); g.transform(1, 0.5, 0, 1, a, b); g.font = `700 ${tw * 0.72}px "Saira Variable", sans-serif`; g.fillStyle = C.glow; g.fillText("NEXO", 0, 0); g.restore();
    };

    const person = (p: Person, now: number, i: number, busy: boolean) => {
      const sits = p.doing === "work" || p.doing === "sofa", walks = p.doing === "walk", [px, py] = at(p.x + 0.5, p.y + (p.doing === "sofa" ? 0.62 : 0.5), sits ? 0.3 : 0), s = tw / 47, swing = walks ? Math.sin(now * (busy ? 0.02 : 0.011) + i) : 0, bob = walks ? Math.abs(swing) * 1.4 * s : Math.sin(now * 0.002 + i) * 0.35 * s;
      // Screen direction: +x goes right and down, +y left and down. Away from the viewer the back of the head shows.
      const side = p.face === 0 || p.face === 3 ? 1 : -1, back = p.face >= 2, shirt = `hsl(${(i * 137) % 360} ${dark ? 62 : 58}% ${dark ? 58 : 50}%)`, dim = `hsl(${(i * 137) % 360} 45% ${dark ? 40 : 36}%)`, skin = SKIN[i % SKIN.length], hair = HAIR[(i * 5) % HAIR.length];
      if (!sits) { g.beginPath(); g.ellipse(px, py + 1 * s, 8 * s, 3.6 * s, 0, 0, 7); g.fillStyle = C.shade; g.fill(); }
      g.save(); g.translate(px, py - bob); g.scale(s * side, s); g.lineCap = "round";
      g.strokeStyle = dark ? "#5a7690" : "#3b4758"; g.lineWidth = 4;
      if (sits) { if (!back) { g.beginPath(); g.moveTo(-3, -7); g.lineTo(1, -3); g.lineTo(1, 4); g.moveTo(3, -7); g.lineTo(6, -4); g.lineTo(6, 3); g.stroke(); } }
      else { g.beginPath(); g.moveTo(-2.5, -11); g.lineTo(-2.5 + swing * 4, -1); g.moveTo(2.5, -11); g.lineTo(2.5 - swing * 4, -1); g.stroke(); }
      const y = sits ? -8 : -11, types = p.doing === "work" ? Math.sin(now * (busy ? 0.03 : 0.012) + i * 2) * 1.2 : 0, cup = office.hasCup(p) && p.doing !== "work";
      g.fillStyle = shirt; g.beginPath(); g.roundRect(-6, y - 14, 12, 16, 5); g.fill();
      g.strokeStyle = dim; g.lineWidth = 3.4; g.beginPath(); g.moveTo(-5, y - 10); g.lineTo(p.doing === "work" ? -7 : -7 - swing * 3, p.doing === "work" ? y - 5 + types : y - 2); g.moveTo(5, y - 10); g.lineTo(cup ? 9 : 7 + swing * 3, cup ? y - 6 : p.doing === "work" ? y - 5 - types : y - 2); g.stroke();
      g.fillStyle = skin; g.beginPath(); g.arc(0, y - 20, 6.6, 0, 7); g.fill();
      g.fillStyle = hair; g.beginPath(); if (back) g.arc(0, y - 21, 6.9, 0, 7); else { g.arc(0, y - 21, 7, Math.PI * 0.98, Math.PI * 2.05); g.quadraticCurveTo(2, y - 24, -7, y - 20); } g.fill();
      if (i % 3 === 0) { g.beginPath(); g.ellipse(back ? 0 : -6, y - 16, back ? 5.5 : 2.4, 5, 0, 0, 7); g.fill(); }
      if (!back) { const wink = (now * 0.001 + i * 1.7) % 4.3 < 0.12; g.fillStyle = "#1d2430"; for (const e of [0.4, 4.2]) { g.beginPath(); g.ellipse(e, y - 19.5, 0.95, wink ? 0.2 : 1.15, 0, 0, 7); g.fill(); } g.strokeStyle = "#1d2430"; g.lineWidth = 0.8; g.beginPath(); g.arc(2.2, y - 17.4, 1.7, 0.2, 2.6); g.stroke(); }
      if (cup) { g.fillStyle = "#fff"; g.beginPath(); g.roundRect(8, y - 9, 4.4, 5, 1); g.fill(); g.strokeStyle = dark ? "rgba(255,255,255,.55)" : "rgba(70,85,105,.55)"; g.lineWidth = 0.9; g.beginPath(); const st = Math.sin(now * 0.004 + i); g.moveTo(10, y - 11); g.quadraticCurveTo(10 + st * 2, y - 14, 10, y - 17); g.stroke(); }
      g.restore();
      return { x: px, y: py - (sits ? 36 : 39) * s };
    };

    const draw = (now: number) => {
      g.clearRect(0, 0, width, height); room();
      const { readings, running, match, t } = live.current, seen = new Map(readings.map((r) => [r.id, r])), run = new Set(running), tags: { p: Person; x: number; y: number }[] = [], items: [number, () => void][] = [];
      for (const d of DESKS) {
        const p = office.people.find((x) => x.id === d.id)!, on = p.doing === "work", hard = run.has(d.id), corner = d.id === "ceo";
        items.push([d.x + d.y + 1.4, () => {
          block(d.x + 0.05, d.y + 0.15, 1.9, 0.75, 0.62, corner ? C.wood : C.desk); block(d.x + 0.18, d.y + 0.3, 0.66, 0.09, 0.44, [C.metal[0], on ? C.glow : C.off, C.metal[2]], 0.68);
          if (on) { const [a, b] = at(d.x + 0.5, d.y + 0.42, 0.88); g.globalAlpha = hard ? 0.5 + Math.sin(now * 0.012) * 0.2 : 0.2; const r = g.createRadialGradient(a, b, 0, a, b, tw * 0.55); r.addColorStop(0, C.glow); r.addColorStop(1, "transparent"); g.fillStyle = r; g.fillRect(a - tw, b - tw, tw * 2, tw * 2); g.globalAlpha = 1; }
          block(d.x + 1.15, d.y + 0.35, 0.42, 0.34, 0.05, dark ? ["#c9d8e6", "#8fa2b4", "#a5b7c7"] : ["#ffffff", "#c2ccd8", "#d4dce5"], 0.62);
        }], [d.x + d.y + 1.9, () => { disc(d.x + 0.5, d.y + 1.52, 0.52, 0, C.shade); block(d.x + 0.24, d.y + 1.26, 0.52, 0.5, 0.08, [C.chair, C.chair, C.chair], 0.26); }]);
        // The back of the chair stands between the viewer and whoever sits there.
        items.push([d.x + d.y + 2.25, () => block(d.x + 0.26, d.y + 1.8, 0.48, 0.08, 0.42, [C.metal[1], C.chair, C.chair], 0.3)]);
      }
      COUNTER.forEach((c, i) => items.push([c.x + 0.5, () => { block(c.x, 0.05, 1, 0.8, 0.8, C.wood); if (i === 1 || i === 2) { block(c.x + 0.25, 0.2, 0.5, 0.4, 0.55, C.metal, 0.8); const [a, b] = at(c.x + 0.5, 0.62, 1.12); g.fillStyle = i === 1 ? "#ff9b42" : "#39e6a0"; g.beginPath(); g.arc(a, b, tw * 0.035, 0, 7); g.fill(); } if (i === 3) for (const k of [0.2, 0.45, 0.7]) block(c.x + k, 0.35, 0.14, 0.14, 0.16, ["#ffffff", "#c9d2dc", "#dde3ea"], 0.8); if (i === 0) block(c.x + 0.15, 0.2, 0.6, 0.45, 0.28, C.metal, 0.8); }]));
      SOFA.forEach((c, i) => items.push([c.x + c.y + 0.5, () => { block(c.x, c.y + 0.02, 1, 0.26, 0.8, C.soft); if (i === 0) block(c.x - 0.18, c.y + 0.02, 0.18, 0.92, 0.55, C.soft); block(c.x, c.y + 0.28, 1, 0.66, 0.34, C.soft); if (i === SOFA.length - 1) block(c.x + 1, c.y + 0.02, 0.18, 0.92, 0.55, C.soft); }]));
      for (const c of TABLES) items.push([c.x + c.y + 1, () => { block(c.x, c.y + 0.15, 1, 0.7, 0.3, C.wood); block(c.x + 0.3, c.y + 0.35, 0.34, 0.24, 0.04, ["#ff9b42", "#b5682a", "#d17c35"], 0.3); }]);
      for (const c of BAR) items.push([c.x + c.y + 1, () => { block(c.x + 0.44, c.y + 0.44, 0.12, 0.12, 0.9, C.metal); disc(c.x + 0.5, c.y + 0.5, 0.86, 0.88, C.wood[1]); disc(c.x + 0.5, c.y + 0.5, 0.86, 0.94, C.wood[0]); }]);
      for (const c of GLASS) items.push([c.x + c.y + 1, () => { face([at(c.x, c.y + 0.5, 1.35), at(c.x + 1, c.y + 0.5, 1.35), at(c.x + 1, c.y + 0.5), at(c.x, c.y + 0.5)], C.pane, C.line); }]);
      PLANTS.forEach((c, k) => items.push([c.x + c.y + 1, () => { block(c.x + 0.32, c.y + 0.32, 0.36, 0.36, 0.34, [C.pot, C.pot, C.pot]); for (let i = 0; i < 7; i++) { const [a, b] = at(c.x + 0.5, c.y + 0.5, 0.34), an = -Math.PI / 2 + (i - 3) * 0.42 + Math.sin(now * 0.0008 + k + i) * 0.04; g.strokeStyle = C.leaf; g.globalAlpha = 0.65 + (i % 3) * 0.17; g.lineWidth = tw * 0.075; g.lineCap = "round"; g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(a + Math.cos(an) * tw * 0.2, b + Math.sin(an) * tw * 0.42, a + Math.cos(an) * tw * 0.42, b + Math.sin(an) * tw * 0.52); g.stroke(); } g.globalAlpha = 1; }]));
      office.people.forEach((p, i) => items.push([p.x + p.y + (p.doing === "work" ? 1.1 : p.doing === "sofa" ? 1.05 : 1), () => { const fade = !match(p.id); if (fade) g.globalAlpha = 0.25; const top = person(p, now, i, run.has(p.id)); g.globalAlpha = 1; if (!fade) tags.push({ p, ...top }); }]));
      items.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());

      // Names on top of everything. Where people meet, the names move apart.
      const px = Math.max(10, Math.min(12, tw * 0.185)), placed: { x: number; y: number; w: number; h: number }[] = []; hot.current = [];
      g.font = `600 ${px}px "IBM Plex Sans Variable", "IBM Plex Sans Arabic", system-ui, sans-serif`; g.textBaseline = "middle"; g.textAlign = "center";
      for (const { p, x, y } of tags.sort((a, b) => b.y - a.y)) {
        const name = t(`nx.dept.${p.id}`), alarm = seen.get(p.id)?.status === "attention", w = g.measureText(name).width + 11 + (alarm ? px : 0), h = px + 6, lit = aim.current === p.id || run.has(p.id); let left = Math.max(2, Math.min(width - w - 2, x - w / 2)), top = y - h;
        for (let i = 0; i < 6; i++) { const hit = placed.find((q) => left < q.x + q.w + 2 && left + w + 2 > q.x && top < q.y + q.h + 1 && top + h + 1 > q.y); if (!hit) break; top = hit.y - h - 2; }
        placed.push({ x: left, y: top, w, h }); hot.current.push({ id: p.id, x: Math.min(left, x - 14), y: top, w: Math.max(w, 28), h: y - top + (40 * tw) / 47 });
        g.beginPath(); g.roundRect(left, top, w, h, h / 2); g.fillStyle = lit ? C.glow : C.tag; g.fill(); g.strokeStyle = alarm ? "#ff9b42" : C.tagLine; g.lineWidth = 1; g.stroke();
        g.fillStyle = lit ? (dark ? "#03121b" : "#fff") : C.tagText; g.fillText(name, left + (w - (alarm ? px : 0)) / 2, top + h / 2 + 0.5);
        if (alarm) { g.beginPath(); g.arc(left + w - px * 0.75, top + h / 2, px * 0.38, 0, 7); g.fillStyle = "#ff9b42"; g.fill(); g.fillStyle = "#1c0e02"; g.font = `800 ${px * 0.68}px system-ui`; g.fillText("!", left + w - px * 0.75, top + h / 2 + 0.5); g.font = `600 ${px}px "IBM Plex Sans Variable", "IBM Plex Sans Arabic", system-ui, sans-serif`; }
      }
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (!shown || now - before < 30) return;
      const dt = Math.min(0.1, (now - before) / 1000); before = now;
      office.step(dt, new Set(live.current.running)); draw(now);
      const id = aim.current, p = id && office.people.find((x) => x.id === id);
      if (p) setOver((o) => (o && o.id === p.id && o.doing === p.doing ? o : { id: p.id, doing: p.doing }));
    };
    size(); void document.fonts?.ready.then(() => draw(before));
    const sized = new ResizeObserver(size), visible = new IntersectionObserver(([e]) => { shown = e.isIntersecting; }); sized.observe(host); visible.observe(c);
    if (still) { const x = setInterval(() => draw(0), 1000); return () => { clearInterval(x); sized.disconnect(); visible.disconnect(); }; }
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); sized.disconnect(); visible.disconnect(); };
  }, [dark, office]);

  // Small screens start in the middle of the floor.
  useEffect(() => { const b = box.current!; b.scrollLeft = (b.scrollWidth - b.clientWidth) / 2; }, []);
  const find = (e: { clientX: number; clientY: number }) => { const r = canvas.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return hot.current.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h)?.id ?? null; };
  return (
    <figure>
      <div ref={box} className="overflow-x-auto overflow-y-hidden rounded-xl border border-line bg-sunken/40" dir="ltr">
        <canvas ref={canvas} role="img" aria-label={t("nx.office.label")} className="block" onPointerMove={(e) => { const id = find(e); aim.current = id; e.currentTarget.style.cursor = id ? "pointer" : ""; if (!id) setOver(null); }} onPointerLeave={() => { aim.current = null; setOver(null); }} onClick={(e) => { const id = find(e); if (id) nav(`${base}/departments/${id}`); }} />
      </div>
      <figcaption className="mt-2 min-h-5 text-sm text-muted">{over ? <><strong className="font-semibold text-ink">{t(`nx.dept.${over.id}`)}</strong>: {t(`nx.office.${over.doing}`)}</> : t("nx.office.note")}</figcaption>
    </figure>
  );
}
