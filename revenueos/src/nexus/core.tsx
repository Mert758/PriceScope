import { useEffect, useRef } from "react";
import { cx } from "@/components/ui";
import type { Reading } from "./departments";

const COLOR: Record<Reading["status"], string> = { attention: "#ff9b42", active: "#00c8ff", standby: "#2a3d52" };
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The holographic core: the face of the product. A turning sphere of points on one small canvas, and around it
 * one segment per department in its real state. It speeds up only while a command is actually running.
 */
export function AiCore({ processing, readings, running = [], className, label }: { processing: boolean; readings: Reading[]; running?: string[]; className?: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), want = useRef(0.2), pointer = useRef({ x: 0, y: 0, over: false });
  want.current = processing ? 1 : 0.2;

  useEffect(() => {
    const c = canvas.current!, g = c.getContext("2d")!, N = 620, quiet = still();
    let size = 0, frame = 0, energy = 0.2, spin = 0, last = performance.now(), visible = true, tx = 0.35, ty = 0;
    const pts = Array.from({ length: N }, (_, i) => { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5)); return [Math.cos(a) * r, y, Math.sin(a) * r, i % 13 === 0 ? 1 : 0]; });
    const fit = () => { const d = Math.min(2, devicePixelRatio || 1); size = c.clientWidth; c.width = c.height = Math.round(size * d); g.setTransform(d, 0, 0, d, 0, 0); };
    const draw = (now: number) => {
      const dt = Math.min(50, now - last) / 1000; last = now;
      const p = pointer.current, goal = Math.max(want.current, p.over ? 0.45 : 0);
      energy += (goal - energy) * Math.min(1, dt * 3);
      spin += dt * (0.16 + energy * 1.1);
      tx += ((p.over ? p.y * 0.5 : 0) + 0.35 - tx) * dt * 4; ty += ((p.over ? p.x * 0.6 : 0) - ty) * dt * 4;
      const h = size / 2, R = size * 0.3 * (1 + Math.sin(now / (900 - energy * 600)) * (0.012 + energy * 0.03));
      g.clearRect(0, 0, size, size);
      const glow = g.createRadialGradient(h, h, 0, h, h, R * 1.5);
      glow.addColorStop(0, `rgba(0,240,255,${0.2 + energy * 0.25})`); glow.addColorStop(0.4, `rgba(0,140,255,${0.08 + energy * 0.1})`); glow.addColorStop(1, "rgba(139,92,255,0)");
      g.fillStyle = glow; g.fillRect(0, 0, size, size);
      const ca = Math.cos(spin + ty), sa = Math.sin(spin + ty), cb = Math.cos(tx), sb = Math.sin(tx);
      const project = (x: number, y: number, z: number) => { const x1 = x * ca + z * sa, z1 = z * ca - x * sa, y1 = y * cb - z1 * sb, z2 = z1 * cb + y * sb, k = 1 / (1.9 - z2 * 0.55); return [h + x1 * R * k * 1.9, h + y1 * R * k * 1.9, z2]; };
      for (const [x, y, z, hot] of pts) {
        const wave = 1 + Math.sin(y * 7 + now / 420) * energy * 0.07, [px, py, d] = project(x * wave, y * wave, z * wave), a = 0.12 + ((d + 1) / 2) * 0.75, s = (hot ? 1.5 : 0.85) * (0.7 + (d + 1) * 0.45) * (size / 420 + 0.35);
        g.fillStyle = hot ? `rgba(174,150,255,${a})` : `rgba(${20 + energy * 60},${205 + energy * 30},255,${a})`;
        g.fillRect(px - s / 2, py - s / 2, s, s);
      }
      // Three great circles, tilted against each other.
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        const t = k * 1.05 + spin * (k % 2 ? -0.35 : 0.25), ct = Math.cos(t), st = Math.sin(t), rr = 1.16 + k * 0.1;
        for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2, X = Math.cos(a) * rr, Y = Math.sin(a) * rr, [px, py] = project(X * ct, Y * 0.92, X * st + Y * 0.3); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
        g.strokeStyle = k === 2 ? `rgba(139,92,255,${0.22 + energy * 0.3})` : `rgba(0,200,255,${0.16 + energy * 0.28})`; g.lineWidth = 1; g.stroke();
      }
      if (!quiet && visible && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const start = () => { cancelAnimationFrame(frame); last = performance.now(); frame = requestAnimationFrame(draw); };
    const ro = new ResizeObserver(() => { fit(); start(); }), io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    ro.observe(c); io.observe(c); document.addEventListener("visibilitychange", start);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", start); };
  }, []);

  const n = Math.max(readings.length, 1), arc = (i: number, r: number, pad: number) => { const a = (i / n) * 360 - 90 + pad, b = ((i + 1) / n) * 360 - 90 - pad, at = (d: number) => `${200 + Math.cos((d * Math.PI) / 180) * r} ${200 + Math.sin((d * Math.PI) / 180) * r}`; return `M${at(a)}A${r} ${r} 0 0 1 ${at(b)}`; };
  return (
    <div role="img" aria-label={label} className={cx("relative aspect-square select-none", className)}
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); pointer.current = { x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5, over: true }; }} onPointerLeave={() => { pointer.current.over = false; }}>
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      <svg viewBox="0 0 400 400" className="absolute inset-0 size-full" fill="none" aria-hidden>
        <g className="origin-center animate-[turn_90s_linear_infinite]"><circle cx="200" cy="200" r="192" stroke="#00c8ff" strokeOpacity=".28" strokeDasharray="1 9" strokeWidth="5" /></g>
        <g className="origin-center animate-[turn_60s_linear_infinite_reverse]"><path d="M200 22a178 178 0 0 1 126 52M200 378a178 178 0 0 1-126-52" stroke="#8b5cff" strokeOpacity=".7" strokeWidth="1.5" /><path d="M378 200a178 178 0 0 1-30 99" stroke="#00f0ff" strokeOpacity=".6" strokeWidth="1.5" /></g>
        {readings.map((r, i) => <path key={r.id} d={arc(i, 165, 1.6)} stroke={running.includes(r.id) ? "#00f0ff" : COLOR[r.status]} strokeWidth={running.includes(r.id) ? 7 : 4} className="transition-all duration-300" />)}
        <circle cx="200" cy="200" r="152" stroke="#00c8ff" strokeOpacity=".16" />
      </svg>
    </div>
  );
}
