import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from './ui'

export type Tick = 'on' | 'off' | 'late'
const colour: Record<Tick, string> = { on: '#00c8ff', off: '#24445a', late: '#ff9b42' }

// A sphere of evenly spread points with links between neighbours; computed once.
const N = 230
const points = Array.from({ length: N }, (_, i) => { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r] })
const links: [number, number][] = []
for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1], points[i][2] - points[j][2]) < 0.235) links.push([i, j])

/** The product's emblem: a rotating core inside a ring where every mark is a real record (an apartment, a payment).
 *  `busy` is set only while something is really being worked on; the core then turns faster and sends out waves. */
export function Core({ ticks, busy, share, children, className, label }: { ticks: Tick[]; busy?: boolean; share?: number | null; children?: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null), live = useRef({ ticks, busy, share, text: !!children }), redraw = useRef(() => {})
  live.current = { ticks, busy, share, text: !!children }
  useEffect(() => { redraw.current() }, [ticks, busy, share])
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let size = 0, raf = 0, last = 0, turn = 0, speed = 0.2, energy = 0, shown = true, tilt = [0, 0], aim = [0, 0], rgb = 1
    const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); size = c.clientWidth; c.width = c.height = Math.round(size * d); g.setTransform(d, 0, 0, d, 0, 0); if (still || !shown) draw(0) }
    function draw(dt: number) {
      const { ticks: tk, busy: b, share: s } = live.current, m = size / 2, R = m * 0.94
      if (!size) return
      energy += ((b ? 1 : 0) - energy) * Math.min(1, dt * 3); speed = 0.2 + energy * 1.3; turn += dt * speed; rgb += dt
      tilt = tilt.map((v, i) => v + (aim[i] - v) * Math.min(1, dt * 4)) as typeof tilt
      g.clearRect(0, 0, size, size); g.save(); g.translate(m, m)
      const glow = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.72); glow.addColorStop(0, `rgba(0,200,255,${0.34 + energy * 0.16})`); glow.addColorStop(0.55, 'rgba(0,140,220,.13)'); glow.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = glow; g.beginPath(); g.arc(0, 0, R * 0.72, 0, 7); g.fill()
      // record ring, starting at the top
      const n = tk.length, gap = n > 1 ? Math.min(0.3, 1.1 / n) : 0, w = Math.max(3, R * 0.045)
      g.lineWidth = w
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI * 2, e = a + (Math.PI * 2) / n - (n > 120 ? 0.006 : gap * 0.45); g.strokeStyle = colour[tk[i]]; g.globalAlpha = tk[i] === 'off' ? 0.75 : 0.92; g.beginPath(); g.arc(0, 0, R - w / 2, a, e); g.stroke() }
      g.globalAlpha = 1
      // turning HUD rings
      const ring = (r: number, dash: number[], width: number, col: string, rot: number) => { g.save(); g.rotate(rot); g.setLineDash(dash.map(x => x * size / 420)); g.lineWidth = width; g.strokeStyle = col; g.beginPath(); g.arc(0, 0, R * r, 0, Math.PI * 2); g.stroke(); g.restore() }
      ring(0.885, [1.5, 7], 5, 'rgba(0,200,255,.28)', turn * 0.12); ring(0.8, [70, 26, 12, 26], 1.4, 'rgba(0,240,255,.6)', -turn * 0.3); ring(0.755, [3, 9], 1, 'rgba(139,92,255,.75)', turn * 0.5)
      // share (collected or occupied) as an arc
      if (s != null) { g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = 'rgba(57,230,160,.16)'; g.beginPath(); g.arc(0, 0, R * 0.69, 0, 7); g.stroke(); if (s > 0) { g.strokeStyle = '#39e6a0'; g.beginPath(); g.arc(0, 0, R * 0.69, -Math.PI / 2, -Math.PI / 2 + Math.min(1, s) * Math.PI * 2); g.stroke() } g.lineCap = 'butt' }
      // sphere
      const cy = Math.cos(turn + tilt[0]), sy = Math.sin(turn + tilt[0]), cx_ = Math.cos(0.42 + tilt[1]), sx = Math.sin(0.42 + tilt[1]), r = R * (0.57 + energy * 0.015 * Math.sin(rgb * 7))
      const p = points.map(([x, y, z]) => { const X = x * cy + z * sy, Z = z * cy - x * sy; return [X * r, (y * cx_ - Z * sx) * r, y * sx + Z * cx_] })
      g.lineWidth = 0.8
      for (const front of [false, true]) { g.strokeStyle = front ? 'rgba(0,225,255,.62)' : 'rgba(0,150,210,.2)'; g.beginPath(); for (const [i, j] of links) if ((p[i][2] + p[j][2] > 0) === front) { g.moveTo(p[i][0], p[i][1]); g.lineTo(p[j][0], p[j][1]) } g.stroke() }
      for (const [x, y, z] of p) if (z > -0.2) { g.fillStyle = `rgba(190,245,255,${0.4 + z * 0.6})`; const q = (1 + z * 1.25) * size / 420; g.fillRect(x - q, y - q, q * 2, q * 2) }
      if (energy > 0.02) for (let k = 0; k < 3; k++) { const f = (rgb * 0.7 + k / 3) % 1; g.strokeStyle = `rgba(0,240,255,${(1 - f) * 0.5 * energy})`; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R * (0.57 + f * 0.36), 0, 7); g.stroke() }
      // calm centre so the figures stay readable
      if (live.current.text) { const hush = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.5); hush.addColorStop(0, 'rgba(4,12,20,.94)'); hush.addColorStop(0.62, 'rgba(4,12,20,.84)'); hush.addColorStop(1, 'rgba(5,8,13,0)'); g.fillStyle = hush; g.beginPath(); g.arc(0, 0, R * 0.5, 0, 7); g.fill() }
      g.restore()
    }
    const loop = (t: number) => { raf = requestAnimationFrame(loop); if (t - last < 30) return; draw(Math.min(0.1, (t - last) / 1000)); last = t }   // about 30 frames a second
    const start = () => { cancelAnimationFrame(raf); if (still) draw(0); else if (shown && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop) } }
    redraw.current = () => { if (still) { energy = live.current.busy ? 1 : 0; draw(0) } }
    const sized = new ResizeObserver(fit), seen = new IntersectionObserver(([e]) => { shown = e.isIntersecting; start() })
    const move = (e: PointerEvent) => { const b = c.getBoundingClientRect(); aim = [Math.max(-1, Math.min(1, (e.clientX - b.x - b.width / 2) / innerWidth)) * 1.1, Math.max(-1, Math.min(1, (e.clientY - b.y - b.height / 2) / innerHeight)) * -0.5] }
    sized.observe(c); seen.observe(c); document.addEventListener('visibilitychange', start); if (!still) addEventListener('pointermove', move, { passive: true })
    return () => { cancelAnimationFrame(raf); sized.disconnect(); seen.disconnect(); document.removeEventListener('visibilitychange', start); removeEventListener('pointermove', move) }
  }, [])
  return <div className={cx('relative aspect-square', className)}><canvas ref={ref} role="img" aria-label={label} className="absolute inset-0 size-full" /><div className="hud pointer-events-none absolute inset-0 grid place-content-center text-center">{children}</div></div>
}
