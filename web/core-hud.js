/* Dark mode: the holographic core. Everything it draws comes from data it is given: one arc per monitored source,
   one bar per day of recorded price changes. Without data (home page) it is only the emblem. */
window.PS = window.PS || {};
{
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DOTS = Array.from({ length: 240 }, (_, i) => { const y = 1 - (i + .5) / 120, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const C = { ok: '0,200,255', warn: '255,155,66', idle: '90,120,150', ai: '139,92,255', cyan: '0,240,255' };
  let live = null;
  const core = (cv, data = {}) => {
    const g = cv.getContext('2d'); let w = 0, dpr = 1, mx = 0, my = 0, tx = 0, ty = 0, last = 0, T = 0, act = 0, seen = true, waves = [], on = !!data.busy;
    const size = () => { const n = Math.round(Math.min(cv.clientWidth, cv.clientHeight)); dpr = Math.min(2, devicePixelRatio || 1); if (n && (n !== w || cv.width !== n * dpr)){ w = n; cv.width = cv.height = n * dpr; } return w; };
    const arc = (r, a, b, col, lw) => { g.beginPath(); g.arc(0, 0, r, a, b); g.strokeStyle = col; g.lineWidth = lw; g.stroke(); };
    const paint = () => {
      if (!size()) return;
      const R = w / 2, k = R / 200; g.setTransform(dpr, 0, 0, dpr, w * dpr / 2, w * dpr / 2); g.clearRect(-R, -R, w, w);
      const pulse = .5 + .5 * Math.sin(T * (1.1 + act * 3)), hue = act > .3 ? C.ai : C.ok;
      let gr = g.createRadialGradient(0, 0, 0, 0, 0, R); gr.addColorStop(0, `rgba(${hue},${.2 + act * .12})`); gr.addColorStop(.55, 'rgba(0,120,200,.05)'); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fillRect(-R, -R, w, w);
      // scale ring
      g.save(); g.rotate(T * .03); for (let i = 0; i < 120; i++){ const a = i * Math.PI / 60, big = i % 10 === 0, r1 = 192 * k, r0 = (big ? 182 : 188) * k; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.strokeStyle = `rgba(${C.ok},${big ? .6 : .22})`; g.lineWidth = 1; g.stroke(); } g.restore();
      // one arc per source
      const src = (data.sources || []).slice(0, 80), n = src.length, gap = n > 1 ? Math.min(.05, 1.2 / n) : 0;
      if (n) src.forEach((s, i) => { const a = -Math.PI / 2 + i / n * Math.PI * 2; arc(170 * k, a + gap, a + Math.PI * 2 / n - gap, `rgba(${C[s]},${s === 'idle' ? .45 : .9})`, 4 * k); });
      else arc(170 * k, 0, Math.PI * 2, `rgba(${C.ok},.25)`, 1);
      // price changes per day, oldest at the top, clockwise
      const d = data.days || [], mxd = Math.max(1, ...d); d.forEach((v, i) => { const a = -Math.PI / 2 + (i + .5) / d.length * Math.PI * 2, r0 = 140 * k, r1 = r0 + (v ? 5 + v / mxd * 16 : 1.5) * k; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.strokeStyle = `rgba(${C.cyan},${v ? .9 : .3})`; g.lineWidth = 3 * k; g.stroke(); });
      // turning rings
      const sp = 1 + act * 3; [[128, .35, 1.9, 1.5], [128, -.35 + Math.PI, 1.2, 1.5], [118, 0, 4.2, 1], [152, 2, .9, 2]].forEach(([r, o, len, lw], i) => { const a = o + T * (i % 2 ? -.22 : .3) * sp * (i === 2 ? .5 : 1); arc(r * k, a, a + len, `rgba(${i === 3 && act > .3 ? C.ai : C.ok},${i === 2 ? .3 : .75})`, lw * k); });
      // sphere
      const ry = T * .25 * sp + mx * .9, rx = .35 + my * .6, sy = Math.sin(ry), cy = Math.cos(ry), sx = Math.sin(rx), cx = Math.cos(rx), sr = (92 + pulse * (2 + act * 7)) * k;
      DOTS.forEach(([x, y, z]) => { const X = x * cy + z * sy, z1 = z * cy - x * sy, Y = y * cx - z1 * sx, Z = z1 * cx + y * sx, f = (Z + 1) / 2; g.fillStyle = `rgba(${f > .5 ? C.cyan : hue},${.1 + f * .75})`; const q = (.7 + f * 1.3) * k; g.beginPath(); g.arc(X * sr, Y * sr, Math.max(.5, q), 0, 7); g.fill(); });
      g.lineWidth = 1; [0, 1, 2].forEach(i => { g.save(); g.rotate(i * Math.PI / 3 + mx * .3); g.beginPath(); g.ellipse(0, 0, sr, sr * Math.abs(Math.cos(T * .2 * sp + i)), 0, 0, 7); g.strokeStyle = `rgba(${hue},.22)`; g.stroke(); g.restore(); });
      gr = g.createRadialGradient(0, 0, 0, 0, 0, 46 * k); gr.addColorStop(0, `rgba(234,246,255,${.75 + pulse * .25})`); gr.addColorStop(.25, `rgba(${hue},.75)`); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 46 * k, 0, 7); g.fill();
      waves = waves.filter(v => T - v < 1.4); waves.forEach(v => { const q = (T - v) / 1.4; arc((60 + q * 130) * k, 0, 7, `rgba(${hue},${(1 - q) * .7})`, 2 * k); });
    };
    const loop = ts => {
      if (!cv.isConnected){ io.disconnect(); ro.disconnect(); if (live === api) live = null; return; }
      requestAnimationFrame(loop); if (document.hidden || !seen || ts - last < 32) return;   // about 30 pictures a second, none while out of sight
      const dt = Math.min(.1, (ts - last) / 1000); last = ts; T += dt; act += ((on ? 1 : 0) - act) * dt * 4; mx += (tx - mx) * dt * 4; my += (ty - my) * dt * 4; paint(); };
    const api = { set: d => { Object.assign(data, d); if (still()) paint(); }, busy: v => { on = !!v; if (still()){ act = on ? 1 : 0; paint(); } }, wave: () => waves.push(T) };
    const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; }), ro = new ResizeObserver(() => paint()); io.observe(cv); ro.observe(cv);
    cv.parentElement.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (e.clientX - b.left) / b.width * 2 - 1)); ty = Math.max(-1, Math.min(1, (e.clientY - b.top) / b.height * 2 - 1)); });
    cv.parentElement.addEventListener('pointerleave', () => { tx = ty = 0; }); cv.parentElement.addEventListener('pointerdown', () => api.wave());
    T = 2; act = on ? 1 : 0; paint(); if (!still()) requestAnimationFrame(loop);
    return live = api;
  };
  PS.hud = { on: () => PS.isDark(), core, live: () => live, tabs: x => x, label: k => PS.t('tab.' + k), top: () => '' };
}
