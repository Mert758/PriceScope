import { useEffect, useRef } from "react";
import { DEPARTMENTS } from "@engine/departments/index.ts";

export type Node = "idle" | "lit" | "working" | "waiting" | "done" | "alert";
interface Props {
  /** State of each department, by slug. Drives the 20 segments of the outer ring. */
  nodes?: Record<string, Node>;
  /** rest: nothing runs. listen: someone types or speaks. work: departments really are working. */
  mood?: "rest" | "listen" | "work";
  /** Any change sends one pulse through the core. */
  pulse?: unknown;
  onPick?: (slug: string) => void; label: string; className?: string; quiet?: boolean;
}
const RGB: Record<Node, string> = { idle: "95,165,205", lit: "0,200,255", working: "0,240,255", waiting: "90,130,170", done: "57,230,160", alert: "255,155,66" };
const TAU = Math.PI * 2, N = DEPARTMENTS.length, SLOT = TAU / N;
const POINTS = Array.from({ length: 1100 }, (_, i) => { const y = 1 - (i / 1099) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r, Math.random()] as const; });
const DUST = Array.from({ length: 46 }, () => [Math.random(), Math.random(), 0.2 + Math.random() * 0.8, Math.random() * TAU] as const);

/** The holographic core. Its ring has one segment per department, so it always shows what the company is doing. */
export function Core({ nodes = {}, mood = "rest", pulse, onPick, label, className = "", quiet }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), live = useRef({ nodes, mood, onPick, kick: 0, hover: -1, quiet });
  Object.assign(live.current, { nodes, mood, onPick, quiet });
  useEffect(() => { live.current.kick = 1; }, [pulse]);
  useEffect(() => {
    const el = canvas.current!, g = el.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches, s = live.current;
    let w = 0, h = 0, frame = 0, energy = 0.15, spin = 0, tx = 0, ty = 0, px = 0, py = 0, last = performance.now(), seen = true, tick = 0;
    const heat = new Float32Array(N);
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); w = el.clientWidth; h = el.clientHeight; el.width = w * d; el.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); if (still) draw(0); };
    const radius = () => (w > 560 && !s.quiet ? Math.min(w / 2 - 120, h / 2 - 26) : Math.min(w, h) / 2 - 10);
    const arc = (r: number, a: number, b: number, color: string, width: number) => { g.beginPath(); g.arc(0, 0, Math.max(0, r), a, b); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
    function draw(dt: number) {
      const R = radius(), t = spin; if (R <= 8) return;
      const goal = s.mood === "work" ? 1 : s.mood === "listen" ? 0.5 : 0.15;
      energy += (goal - energy) * Math.min(1, dt * 2.5); s.kick *= Math.exp(-dt * 3.2); spin += dt * (0.16 + energy * 0.55); px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      const e = Math.min(1.3, energy + s.kick * 0.45);
      g.clearRect(0, 0, w, h);
      g.save(); g.translate(w / 2, h / 2); g.globalCompositeOperation = "lighter"; g.lineCap = "butt";
      // Air
      if (!s.quiet) for (const [x, y, z, a] of DUST) { const dx = ((x + t * 0.006 * z) % 1) - 0.5, dy = y - 0.5 + Math.sin(t * 0.4 + a) * 0.01; g.fillStyle = `rgba(120,210,255,${0.10 + 0.16 * z})`; g.fillRect(dx * w - px * 14 * z, dy * h - py * 14 * z, 1.4 * z, 1.4 * z); }
      // Light
      const glow = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.72); glow.addColorStop(0, `rgba(150,240,255,${0.5 + e * 0.35})`); glow.addColorStop(0.18, `rgba(0,200,255,${0.24 + e * 0.16})`); glow.addColorStop(0.55, `rgba(70,80,255,${0.09 + e * 0.06})`); glow.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, R * 0.72, 0, TAU); g.fill();
      // Sphere
      const ry = t * 0.7 + px * 0.5, rx = 0.35 + py * 0.4, cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), r0 = R * 0.4;
      const skip = R < 60 ? 9 : R < 130 ? 2 : 1;                    // a small core with every point would be a white blob
      for (let j = 0; j < POINTS.length; j += skip) {
        const [x, y, z, k] = POINTS[j];
        const swell = 1 + e * 0.085 * Math.sin(5 * y + t * 5 + k * 2) + s.kick * 0.09 * k, X = x * cy + z * sy, Z = z * cy - x * sy, Y = y * cx - Z * sx, D = Z * cx + y * sx, q = (D + 1) / 2;
        g.fillStyle = k > 0.93 ? `rgba(180,140,255,${0.25 + q * 0.7})` : `rgba(${40 + q * 120},${190 + q * 60},255,${0.14 + q * q * (0.75 + e * 0.35)})`; const u = (0.8 + q * 1.7) * Math.max(0.55, Math.min(1.15, R / 230)); g.fillRect(X * r0 * swell, Y * r0 * swell, u, u);
      }
      // Orbits
      for (let i = 0; i < 3; i++) {
        g.save(); g.rotate(i * 1.05 + t * 0.08 * (i % 2 ? -1 : 1)); const a = R * (0.5 + i * 0.045), b = a * (0.24 + i * 0.05 + py * 0.05);
        g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, TAU); g.strokeStyle = i === 1 ? "rgba(139,92,255,.38)" : "rgba(0,200,255,.26)"; g.lineWidth = 1; g.stroke();
        const p = t * (1.3 + i * 0.4) + i * 2; g.fillStyle = "rgba(220,250,255,.95)"; g.beginPath(); g.arc(Math.cos(p) * a, Math.sin(p) * b, 1.9, 0, TAU); g.fill(); g.restore();
      }
      // Dials
      arc(R * 0.66, t * 0.35, t * 0.35 + 1.9, "rgba(0,240,255,.55)", 1.5); arc(R * 0.66, t * 0.35 + 2.6, t * 0.35 + 5.6, "rgba(0,200,255,.16)", 1.5);
      arc(R * 0.71, -t * 0.22, -t * 0.22 + 0.8, "rgba(139,92,255,.75)", 3); arc(R * 0.71, -t * 0.22 + 3.1, -t * 0.22 + 4.4, "rgba(139,92,255,.3)", 3);
      g.save(); g.setLineDash([1.5, (TAU * R * 0.775) / 120 - 1.5]); g.lineDashOffset = t * 8; arc(R * 0.775, 0, TAU, "rgba(130,215,250,.5)", 5); g.restore();
      // Departments
      g.font = `500 ${R > 200 ? 13 : 12}px "Saira Variable", system-ui, sans-serif`; g.textBaseline = "middle";
      DEPARTMENTS.forEach((d, i) => {
        const n = s.nodes[d.slug] ?? "idle", c = RGB[n], mid = -Math.PI / 2 + i * SLOT, a = mid - SLOT / 2 + 0.03, b = mid + SLOT / 2 - 0.03, hot = s.hover === i, on = n !== "idle" && n !== "waiting";
        heat[i] += ((on || hot ? 1 : 0) - heat[i]) * Math.min(1, dt * 7 + (still ? 1 : 0)); const f = heat[i], beat = n === "working" ? 0.65 + 0.35 * Math.sin(t * 9) : 1, r = R * 0.875;
        arc(r, a, b, `rgba(${c},${0.34 + f * 0.6 * beat})`, 3 + f * 5); if (f > 0.05) arc(r, a, b, `rgba(${c},${0.13 * f * beat})`, 16 * f + 3);
        if (n === "waiting") arc(r + 7, a, b, `rgba(${c},.5)`, 1);
        // Data really flows only while the department works.
        if (n === "working" || (n === "lit" && s.mood !== "rest")) for (let k = 0; k < (n === "working" ? 5 : 2); k++) { const q = (t * 1.6 + k / 5 + i * 0.13) % 1, u = R * (0.42 + 0.43 * q); g.fillStyle = `rgba(${c},${Math.sin(q * Math.PI)})`; g.beginPath(); g.arc(Math.cos(mid) * u, Math.sin(mid) * u, 1.8, 0, TAU); g.fill(); }
        if (w > 560 && !s.quiet && f > 0.04 && (R > 180 || hot || n === "working" || n === "alert")) { const x = Math.cos(mid), y = Math.sin(mid), u = R * 0.875 + 18; g.textAlign = Math.abs(x) < 0.2 ? "center" : x > 0 ? "left" : "right"; g.fillStyle = `rgba(${n === "idle" ? "234,246,255" : c},${f * 0.95})`; g.fillText(d.name, x * u, y * (u + (Math.abs(x) < 0.2 ? 2 : 0))); }
      });
      if (s.kick > 0.04) arc(R * (0.42 + (1 - s.kick) * 0.44), 0, TAU, `rgba(0,240,255,${s.kick * 0.4})`, 1.5);
      g.restore();
    }
    const loop = (now: number) => { frame = requestAnimationFrame(loop); if (!seen) { last = now; return; } if (energy < 0.2 && s.kick < 0.05 && ++tick % 2) return; const dt = Math.min(0.06, (now - last) / 1000); last = now; draw(dt); };
    const hit = (e: PointerEvent) => { const b = el.getBoundingClientRect(), x = e.clientX - b.left - w / 2, y = e.clientY - b.top - h / 2, d = Math.hypot(x, y), R = radius(); tx = x / w; ty = y / h; return s.onPick && d > R * 0.8 && d < R * 1.02 ? Math.floor(((Math.atan2(y, x) + Math.PI / 2 + SLOT / 2 + TAU) % TAU) / SLOT) % N : -1; };
    const move = (e: PointerEvent) => { s.hover = hit(e); el.style.cursor = s.hover >= 0 ? "pointer" : ""; if (still) draw(1); }, out = () => { s.hover = -1; tx = ty = 0; }, click = (e: PointerEvent) => { const i = hit(e); if (i >= 0) s.onPick!(DEPARTMENTS[i].slug); else s.kick = 1; };
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([x]) => { seen = x.isIntersecting; }); ro.observe(el); io.observe(el); size();
    el.addEventListener("pointermove", move); el.addEventListener("pointerleave", out); el.addEventListener("pointerup", click);
    let slow = 0; if (still) slow = window.setInterval(() => draw(0.2), 500); else frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); clearInterval(slow); ro.disconnect(); io.disconnect(); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", out); el.removeEventListener("pointerup", click); };
  }, []);
  return <canvas ref={canvas} role="img" aria-label={label} className={`block h-full w-full touch-pan-y ${className}`} />;
}
