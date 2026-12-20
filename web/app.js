/* PriceScope customer program */
{
  const t = PS.t, esc = PS.esc;
  const root = () => document.getElementById('root');
  let acc = null, ws = null, pricing = null;
  let tab = PS.ls.get('tab') || 'dash';
  let selPid = null, period = 'weekly', strategy = 'match';
  const COLORS = ['#0d7680','#e07a1f','#6a4fb3','#2f8f3a','#c2410c','#2563eb','#b45309','#0f766e','#9d174d','#4d7c0f'];

  /* ---------- a new account starts empty (no demo data) ---------- */
  PS.newWorkspace = a => ({ v:1, currency: '$', company: a.company, competitors: [], products: [], rules: { anyChange: true, dropPct: 3, push: true, daily: true },
    notifications: [{ id: PS.uid('n'), ts: Date.now(), type: 'welcome', read: false }], lastCheck: null, autoPricing: false, tutorialDone: false });

  /* ---------- helpers ---------- */
  const save = async () => {
    try{ await PS.api.saveWs(acc, ws); return true; }
    catch(e){ console.error(e); PS.toast(t(e.code === 'limit_products' ? 'limit.products' : e.code === 'limit_comps' ? 'limit.comps' : 'err.save')); return false; }
  };
  const planOf = () => pricing.plans.find(p => p.id === acc.plan) || pricing.plans[pricing.plans.length - 1];
  const can = f => PS.has(planOf(), f);
  /* first plan that includes a feature, for upgrade prompts */
  const planWith = f => pricing.plans.find(p => PS.has(p, f));
  const locked = f => { const p = planWith(f);
    if (!p) return `<div class="lock">${PS.icon.lock}<h3 style="margin-top:10px">${t('lock.h', {f: t('lock.f.' + f)})}</h3><p class="mut">${t('lock.none')}</p></div>`; // the admin turned it off in every plan
    return `<div class="lock">${PS.icon.lock}<h3 style="margin-top:10px">${t('lock.h', {f: t('lock.f.' + f)})}</h3>
    <p class="mut">${t('lock.p', {plan: p ? t('plan.' + p.id) : '', price: p ? PS.money(p.monthly, pricing.currency) : ''})}</p>
    <button class="btn p" data-upgrade="${p ? p.id : ''}">${t('lock.btn', {plan: p ? t('plan.' + p.id) : ''})}</button></div>`; };
  const trialLeft = () => Math.max(0, Math.ceil((acc.trialEnds - Date.now()) / 864e5));
  /* case/accent-insensitive compare (İ/i, é/e ...) for duplicate competitor names */
  const fold = v => String(v || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').toLowerCase();
  /* only real web addresses (http / https) are kept for competitors and product links */
  const okUrl = v => { try{ const u = new URL(String(v).trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes('.'); }catch{ return false; } };
  const compName = id => ws.competitors.find(c => c.id === id)?.name || '?';
  const prices = p => p.links.filter(l => l.price > 0 && ws.competitors.find(c => c.id === l.cid));
  const lowest = p => { const ps = prices(p).map(l => l.price); return ps.length ? Math.min(...ps) : null; };
  const highest = p => { const ps = prices(p).map(l => l.price); return ps.length ? Math.max(...ps) : null; };
  const position = p => {
    const lo = lowest(p); if (lo == null) return 'none';
    if (p.me <= lo) return 'cheapest';
    if (p.me > highest(p)) return 'highest';
    return (p.me - lo) / lo <= 0.03 ? 'close' : 'above';
  };
  const posTag = p => { const s = position(p); return `<span class="tag ${s==='above'||s==='highest'?'r':''}">${t('pos.'+s)}</span>`; };
  const ntfText = n => n.type === 'change'
    ? t('ntf.change', { comp: n.comp, prod: n.prod, from: PS.money(n.from), to: PS.money(n.to), pct: PS.pct((n.to - n.from) / n.from * 100) })
    : n.type === 'mine' ? t('ntf.mine', { prod: n.prod, from: PS.money(n.from), to: PS.money(n.to) })
    : n.type === 'check' ? t('ntf.check', { n: n.n })
    : n.type === 'alarm' ? t('ntf.alarm.' + (n.reason || 'any'), { comp: n.comp, prod: n.prod, from: PS.money(n.from), to: PS.money(n.to), lim: PS.money(n.limit) })
    : t('ntf.welcome');
  const unread = () => ws.notifications.filter(n => !n.read).length;
  const notify = n => { ws.notifications.unshift({ id: PS.uid('n'), ts: Date.now(), read: false, ...n }); ws.notifications = ws.notifications.slice(0, 200); };

  /* ---------- alarms: same rules as the server ---------- */
  const alarmHits = (p, oldC, newC) => {
    const out = [];
    for (const [cid, to] of Object.entries(newC)){
      const from = oldC[cid]; if (from == null || from === to) continue;
      const pct = (to - from) / from * 100, a = p.alarm, base = { comp: compName(cid), prod: p.name, pid: p.id, from, to };
      if (a?.type === 'below' && a.value && to <= a.value && from > a.value) out.push({ type: 'alarm', reason: 'below', limit: a.value, ...base });
      else if (a?.type === 'undercut' && to < p.me && from >= p.me) out.push({ type: 'alarm', reason: 'undercut', ...base });
      else if (a?.type === 'any') out.push({ type: 'alarm', reason: 'any', ...base });
      else if (ws.rules.anyChange || pct <= -ws.rules.dropPct) out.push({ type: 'change', ...base });
    }
    return out;
  };
  // in test mode the alarm rings in this browser (sound + vibration + system notification if allowed)
  const ring = n => {
    try{ navigator.vibrate?.([200, 100, 200]); }catch{}
    try{ const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.15, ac.currentTime); o.start(); o.stop(ac.currentTime + .35); }catch{}
    try{ if (window.Notification?.permission === 'granted') new Notification('PriceScope', { body: ntfText(n), tag: 'ps-' + n.pid }); }catch{}
    PS.toast('🔔 ' + ntfText(n));
  };

  const runCheck = async () => {
    if (PS.api.checkNow){ // live: the server reads the competitor pages
      const r = await PS.api.checkNow();
      ws = await PS.api.loadWs(acc);
      return { changes: r.changes, checked: r.checked, found: r.found, errors: r.errors || [], live: true };
    }
    const now = Date.now(); let changes = 0; const moves = [], rings = [];
    for (const p of ws.products){
      const point = { t: now, me: p.me, c: {} }, oldC = {}, newC = {};
      for (const l of p.links){
        if (!(l.price > 0)) continue;
        oldC[l.cid] = l.price;
        if (Math.random() < 0.35) l.price = PS.roundNice(l.price * (1 + (Math.random() * 0.1 - 0.06)));
        newC[l.cid] = l.price; point.c[l.cid] = l.price;
      }
      for (const n of alarmHits(p, oldC, newC)){
        changes++; moves.push(n); notify(n);
        if (n.type === 'alarm' || ws.rules.push) rings.push(n);
      }
      p.hist.push(point); if (p.hist.length > 150) p.hist = p.hist.slice(-150);
    }
    ws.lastCheck = now;
    // one sound, at most 3 alarm toasts (product alarms first), then a summary
    rings.sort((a, b) => (b.type === 'alarm') - (a.type === 'alarm'));
    rings.slice(0, 3).forEach((n, i) => i ? PS.toast('🔔 ' + ntfText(n)) : ring(n));
    if (rings.length > 3) PS.toast(t('ring.more', {n: rings.length - 3}));
    notify({ type: 'check', n: changes });
    await save();
    return { changes, moves };
  };

  /* ---------- chart ---------- */
  const drawChart = (svg, p, days) => {
    const w = svg.clientWidth || 600, h = svg.clientHeight || 260, pad = { l: 64, r: 12, t: 12, b: 26 };
    const since = Date.now() - days * 864e5;
    const H = p.hist.filter(x => x.t >= since);
    if (H.length < 2){ svg.innerHTML = `<text x="10" y="30">${esc(t('chart.empty'))}</text>`; return; }
    const series = [{ key: 'me', name: t('home.you'), col: PS.isDark() ? '#ff6f97' : '#990f3d', w: 3 }]
      .concat(p.links.map((l, i) => ({ key: l.cid, name: compName(l.cid), col: COLORS[i % COLORS.length], w: 1.8 })));
    const val = (pt, s) => s.key === 'me' ? pt.me : pt.c[s.key];
    let lo = Infinity, hi = -Infinity;
    H.forEach(pt => series.forEach(s => { const v = val(pt, s); if (v > 0){ lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
    const span = (hi - lo) || hi * 0.05; lo -= span * 0.08; hi += span * 0.08;
    const t0 = H[0].t, t1 = H[H.length - 1].t;
    const X = tt => pad.l + (tt - t0) / ((t1 - t0) || 1) * (w - pad.l - pad.r);
    const Y = v => pad.t + (hi - v) / (hi - lo) * (h - pad.t - pad.b);
    let g = '';
    for (let i = 0; i <= 4; i++){ const v = lo + (hi - lo) * i / 4; const y = Y(v);
      g += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${y + 4}" text-anchor="end">${esc(PS.num(v))}</text>`; }
    [t0, (t0 + t1) / 2, t1].forEach((tt, i) => g += `<text x="${X(tt)}" y="${h - 6}" text-anchor="${['start','middle','end'][i]}">${esc(new Date(tt).toLocaleDateString(PS.locale(), {day:'numeric', month:'short'}))}</text>`);
    series.slice().reverse().forEach(s => {
      const pts = H.filter(pt => val(pt, s) > 0).map(pt => `${X(pt.t).toFixed(1)},${Y(val(pt, s)).toFixed(1)}`);
      if (pts.length > 1) g += `<polyline fill="none" stroke="${s.col}" stroke-width="${s.w}" stroke-linejoin="round" points="${pts.join(' ')}"/>`;
    });
    svg.innerHTML = g;
    const lg = svg.parentElement.querySelector('.legend');
    if (lg) lg.innerHTML = series.map(s => `<span><i style="background:${s.col}"></i>${esc(s.name)}</span>`).join('');
  };

  /* ---------- views ---------- */
  const TABS = [['dash','dash'],['products','box'],['compare','scale'],['smart','bulb'],['competitors','store'],['alerts','bell'],['reports','doc'],['startup','rocket'],['stores','download'],['billing','gear']];

  const shell = body => `<header class="top"><div class="wrap" style="max-width:none">
      <button class="logo" id="goHome">${PS.icon.logo}<span>PriceScope</span></button>
      <div class="nav">
        <span class="small mut">${esc(acc.company)} · <span class="tag">${t('plan.'+acc.plan)}</span></span>
        ${PS.tools()}
        <button class="ico" id="tutBtn" aria-label="${t('tut.again')}" title="${t('tut.again')}">?</button>
        ${PS.api.isAdmin() ? `<button class="btn sm p" id="toAdmin">${PS.icon.gear.replace('<svg', '<svg width="16" height="16"')} ${t('app.adminPage')}</button>` : ''}
        <button class="btn sm" id="logout">${t('app.logout')}</button>
      </div></div></header>
    <div class="shell">
      <nav class="side" aria-label="app">${TABS.map(([k, ic]) => `<button data-tab="${k}" class="${tab===k?'on':''}">${PS.icon[ic]}<span>${t('tab.'+k)}${(k==='smart' && !can('smart')) || (k==='reports' && !can('reports')) || (k==='startup' && !can('startup')) || (k==='stores' && !can('stores')) ? ' ' + PS.icon.lock.replace('<svg','<svg width="14" height="14" style="vertical-align:-2px;color:var(--mut)"') : ''}${k==='alerts' && unread() ? ` <span class="tag r">${unread()}</span>` : ''}</span></button>`).join('')}
        <div class="sp" style="flex:1"></div>
        <div class="sp tiny mut" style="padding:8px 12px">${t('app.storage.'+PS.api.mode())}</div>
      </nav>
      <main class="main" id="main">${acc.status === 'trial' ? `<div class="notice row" style="justify-content:space-between;margin:0 0 18px"><span><strong>${t('trial.left', {n: trialLeft()})}</strong> · ${t('trial.then', {d: PS.date(acc.trialEnds), a: PS.money(PS.chargeFor(acc, acc.trialEnds), acc.currency)})}</span><button class="btn sm" data-goto="billing">${t('tab.billing')}</button></div>` : ''}${body}</main>
    </div>
    <button class="btn ${can('ai') ? 'p' : ''} agent-fab" id="agentFab">${PS.icon.bot.replace('<svg','<svg width="20" height="20"')} ${t('ai.open')}${can('ai') ? '' : ' ' + PS.icon.lock.replace('<svg','<svg width="16" height="16"')}</button>
    <div id="agentBox"></div>`;

  const V = {};

  V.dash = () => {
    const ps = ws.products;
    const cheapest = ps.filter(p => position(p) === 'cheapest').length;
    const above = ps.filter(p => ['above','highest'].includes(position(p))).length;
    const since = Date.now() - 7 * 864e5;
    const moves = [];
    ps.forEach(p => { const H = p.hist; const old = H.find(x => x.t >= since) || H[0]; if (!old) return;
      p.links.forEach(l => { const a = old.c[l.cid], b = l.price; if (a > 0 && b > 0 && a !== b) moves.push({ p, comp: compName(l.cid), a, b, pct: (b - a) / a * 100 }); }); });
    moves.sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct));
    return `<div class="row" style="justify-content:space-between"><div><h1 style="font-size:32px">${t('dash.h', {name: esc(acc.name)})}</h1>
      <p class="mut" style="margin:0">${ws.lastCheck ? t('dash.last', {d: PS.dt(ws.lastCheck)}) : t('dash.never')}</p></div>
      <button class="btn p" id="checkNow">${PS.icon.refresh.replace('<svg','<svg width="18" height="18"')} ${t('dash.check')}</button></div>
    ${!ps.length ? `<div class="card" style="margin-top:20px"><h3>${t('dash.emptyH')}</h3><p class="mut">${t('dash.emptyP')}</p><div class="row"><button class="btn p" data-goto="competitors">${t('comp.add')}</button><button class="btn" data-goto="products">${t('prod.add')}</button><button class="btn" id="tutAgain">${t('tut.again')}</button></div></div>` : ''}
    <div class="grid g4" style="margin:20px 0">
      <div class="card kpi"><div class="v">${ps.length}</div><div class="l">${t('kpi.products')}</div></div>
      <div class="card kpi"><div class="v">${ws.competitors.length}</div><div class="l">${t('kpi.comps')}</div></div>
      <div class="card kpi"><div class="v down">${cheapest}</div><div class="l">${t('kpi.cheapest')}</div></div>
      <div class="card kpi"><div class="v up">${above}</div><div class="l">${t('kpi.above')}</div></div>
    </div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr))">
      <div class="card"><h3>${t('dash.position')}</h3><div class="scroll"><table class="stack"><thead><tr><th>${t('col.product')}</th><th class="n">${t('col.mine')}</th><th class="n">${t('col.lowest')}</th><th class="n">${t('col.diff')}</th><th>${t('col.status')}</th></tr></thead><tbody>
        ${ps.map(p => { const lo = lowest(p); return `<tr><td><button class="btn sm" style="border:0;padding:0;background:none;min-height:32px;text-align:start" data-open="${p.id}">${esc(p.name)}</button></td><td class="n">${PS.money(p.me)}</td><td class="n">${PS.money(lo)}</td><td class="n ${lo && p.me > lo ? 'up' : 'down'}">${lo ? PS.pct((p.me - lo) / lo * 100) : '–'}</td><td>${posTag(p)}</td></tr>`; }).join('')}
      </tbody></table></div></div>
      <div class="card"><h3>${t('dash.moves')}</h3>
        ${moves.length ? moves.slice(0, 7).map(m => `<div class="ntf"><div style="flex:1"><strong>${esc(m.comp)}</strong> · ${esc(m.p.name)}<div class="small mut">${PS.money(m.a)} → ${PS.money(m.b)}</div></div><strong class="${m.pct < 0 ? 'down' : 'up'}">${PS.pct(m.pct)}</strong></div>`).join('') : `<p class="mut">${t('dash.noMoves')}</p>`}
        <button class="btn sm" data-goto="alerts" style="margin-top:12px">${t('dash.allAlerts')}</button>
      </div>
    </div>`;
  };

  V.products = () => `<div class="row" style="justify-content:space-between"><h1 style="font-size:32px">${t('tab.products')}</h1>
      <div class="row" style="gap:8px">${ws.products.length ? `<button class="btn" id="csvOut">${PS.icon.download} ${t('prod.csv')}</button>` : ''}<button class="btn p" id="addProd">${t('prod.add')}</button></div></div>
    <p class="mut">${t('prod.limit', {n: ws.products.length, max: planOf().products ? PS.num(planOf().products) : '∞'})}</p>
    <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>${t('col.product')}</th><th>SKU</th><th class="n">${t('sp.cost')}</th><th class="n">${t('col.mine')}</th><th class="n">${t('col.lowest')}</th><th>${t('col.links')}</th><th>${t('col.status')}</th><th></th></tr></thead><tbody>
    ${ws.products.map(p => `<tr><td><strong>${esc(p.name)}</strong>${p.alarm ? `<div class="alarm">${PS.icon.bell.replace('<svg', '<svg width="13" height="13"')} ${esc(alarmLabel(p.alarm))}</div>` : ''}</td><td>${esc(p.sku)}</td><td class="n">${PS.money(p.cost)}</td><td class="n">${PS.money(p.me)}</td><td class="n">${PS.money(lowest(p))}</td><td>${prices(p).length}</td><td>${posTag(p)}</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" data-open="${p.id}">${t('prod.view')}</button><button class="btn sm" data-edit="${p.id}">${t('edit')}</button><button class="btn sm" data-del="${p.id}" aria-label="${t('delete')}">×</button></div></td></tr>`).join('') || `<tr><td colspan="8" class="mut">${t('prod.none')}</td></tr>`}
    </tbody></table></div></div>`;

  /* CSV export: every product with current prices + full price history (one row per price point) */
  const exportCsv = () => {
    const q = v => { const x = String(v ?? ''); return /^[=+\-@\t\r]/.test(x) ? `"'${x.replace(/"/g, '""')}"` : `"${x.replace(/"/g, '""')}"`; };
    const rows = [[t('csv.date'), t('col.product'), 'SKU', t('sp.cost'), t('col.mine'), t('csv.comp'), t('csv.price')]];
    for (const p of ws.products){
      const pts = (p.hist || []).length ? p.hist : [{ t: Date.now(), me: p.me, c: Object.fromEntries(prices(p).map(l => [l.cid, l.price])) }];
      for (const h of pts){
        const cs = Object.entries(h.c || {});
        if (!cs.length) rows.push([new Date(h.t).toISOString(), p.name, p.sku, p.cost, h.me, '', '']);
        for (const [cid, v] of cs) rows.push([new Date(h.t).toISOString(), p.name, p.sku, p.cost, h.me, compName(cid), v]);
      }
    }
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'pricescope-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    PS.toast(t('csv.done'));
  };

  const alarmLabel = a => a.type === 'below' ? t('alarm.belowShort', {v: PS.money(a.value)}) : t('alarm.' + a.type);
  const productPicker = () => `<label for="pPick">${t('col.product')}</label><select id="pPick" style="max-width:420px">${ws.products.map(p => `<option value="${p.id}" ${p.id===selPid?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`;
  const curProd = () => { if (!ws.products.find(p => p.id === selPid)) selPid = ws.products[0]?.id; return ws.products.find(p => p.id === selPid); };

  /* what the competitors' rating, reviews and units sold say next to their price */
  const socInsight = p => {
    const ls = prices(p).filter(l => l.rating || l.reviews || l.sold);
    if (!ls.length) return `<p class="tiny mut" style="margin:12px 0 0">${t('so.none')}</p>`;
    const name = l => esc(compName(l.cid)), out = [];
    const best = [...ls].filter(l => l.rating).sort((a, b) => b.rating - a.rating || (b.reviews || 0) - (a.reviews || 0))[0];
    const top = [...ls].filter(l => l.sold).sort((a, b) => b.sold - a.sold)[0];
    const cheap = [...ls].sort((a, b) => a.price - b.price)[0];
    if (best) out.push(t('so.best', { c: name(best), r: PS.num(best.rating, 1), n: PS.num(best.reviews || 0, 0), p: PS.money(best.price) }));
    if (top) out.push(t('so.top', { c: name(top), s: PS.num(top.sold, 0), p: PS.money(top.price) }));
    if (best && best.price > p.me) out.push(t('so.premium', { c: name(best) }));
    if (cheap && best && cheap !== best && cheap.rating && best.rating - cheap.rating >= 0.5) out.push(t('so.cheapLow', { c: name(cheap), r: PS.num(cheap.rating, 1) }));
    if (top && top.price < p.me) out.push(t('so.volume', { c: name(top) }));
    return `<div class="notice" style="margin-top:12px"><strong>${t('so.h')}</strong><ul class="small" style="margin:6px 0 0;padding-inline-start:18px">${out.map(x => `<li>${x}</li>`).join('')}</ul></div>`;
  };

  V.compare = () => {
    const p = curProd();
    if (!p) return `<h1 style="font-size:32px">${t('tab.compare')}</h1><p class="mut">${t('prod.none')}</p>`;
    const rows = [{ name: t('home.you'), price: p.me, me: true }].concat(prices(p).map(l => ({ name: compName(l.cid), price: l.price, url: l.url, rating: l.rating, reviews: l.reviews, sold: l.sold }))).sort((a, b) => a.price - b.price);
    const hasSoc = rows.some(r => r.rating || r.reviews || r.sold);
    const fmtN = n => n == null ? '–' : PS.num(n, 0);
    const max = Math.max(...rows.map(r => r.price)) * 1.04, lo = lowest(p);
    return `<h1 style="font-size:32px">${t('tab.compare')}</h1>${productPicker()}
    <div class="grid g2" style="margin-top:20px">
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(p.name)}</h3>${posTag(p)}</div>
        <div class="cmp" style="margin-top:16px">${rows.map(r => `<div class="r ${r.me ? 'me' : r.price === lo ? 'low' : ''}"><span>${esc(r.name)}</span><div class="bar"><i style="width:${(r.price / max * 100).toFixed(1)}%"></i></div><strong style="text-align:end">${PS.money(r.price)}</strong></div>`).join('')}</div>
        <div class="scroll" style="margin-top:16px"><table class="stack"><thead><tr><th>${t('col.store')}</th><th class="n">${t('col.price')}</th><th class="n">${t('col.vsYou')}</th>${hasSoc ? `<th class="n">★ ${t('so.rating')}</th><th class="n">${t('so.reviews')}</th><th class="n">${t('so.sold')}</th>` : ''}<th>${t('col.link')}</th></tr></thead><tbody>
          ${rows.filter(r => !r.me).map(r => `<tr><td>${esc(r.name)}</td><td class="n">${PS.money(r.price)}</td><td class="n ${r.price < p.me ? 'up' : 'down'}">${PS.pct((r.price - p.me) / p.me * 100)}</td>${hasSoc ? `<td class="n">${r.rating ? PS.num(r.rating, 1) : '–'}</td><td class="n">${fmtN(r.reviews)}</td><td class="n">${fmtN(r.sold)}</td>` : ''}<td class="small">${/^https:\/\//.test(r.url || '') ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${t('col.open')}</a>` : '–'}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="row" style="margin-top:12px"><button class="btn sm" data-edit="${p.id}">${t('prod.editLinks')}</button><button class="btn sm p" data-goto="smart">${t('tab.smart')}</button></div>
        ${socInsight(p)}
      </div>
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('cmp.history')}</h3>
        <select id="days" style="width:auto"><option value="7">7 ${t('days')}</option><option value="30" selected>30 ${t('days')}</option><option value="60">60 ${t('days')}</option><option value="365">${t('all')}</option></select></div>
        <svg class="chart" id="chart" role="img" aria-label="${t('cmp.history')}"></svg><div class="legend"></div></div>
    </div>`;
  };

  V.smart = () => {
    if (!can('smart')) return `<h1 style="font-size:32px">${t('tab.smart')}</h1>` + locked('smart');
    const p = curProd();
    if (!p) return `<h1 style="font-size:32px">${t('tab.smart')}</h1><p class="mut">${t('prod.none')}</p>`;
    const comps = prices(p).map(l => l.price);
    const r = PS.suggest(p.cost, p.margin, comps, strategy);
    const all = ws.products.map(x => ({ x, r: PS.suggest(x.cost, x.margin, prices(x).map(l => l.price), strategy) })).filter(o => o.r && o.r.price !== o.x.me);
    return `<h1 style="font-size:32px">${t('tab.smart')}</h1><p class="mut">${t('sp.intro')}</p>
    <div class="row">${productPicker().replace('<label', '<div><label').replace('</select>', '</select></div>')}
      <div><label for="strat">${t('sp.strategy')}</label><select id="strat">${['match','under','premium'].map(s => `<option value="${s}" ${s===strategy?'selected':''}>${t('sp.s.'+s)}</option>`).join('')}</select></div></div>
    <div class="grid g2" style="margin-top:20px">
      <div class="card"><h3>${esc(p.name)}</h3>
        <div class="grid g2" style="gap:10px">
          <div><label for="spCost">${t('sp.cost')}</label><input id="spCost" type="number" value="${p.cost}"></div>
          <div><label for="spMargin">${t('sp.margin')}</label><input id="spMargin" type="number" value="${p.margin}"></div>
        </div>
        <div class="sum" style="margin-top:12px"><span>${t('col.mine')}</span><strong>${PS.money(p.me)}</strong></div>
        <div class="sum"><span>${t('sp.range')}</span><strong>${comps.length ? PS.money(Math.min(...comps)) + ' – ' + PS.money(Math.max(...comps)) : '–'}</strong></div>
        <div class="sum"><span>${t('sp.floor')}</span><strong>${r ? PS.money(Math.ceil(r.floor)) : '–'}</strong></div>
        <div class="sum"><span>${t('sp.curMargin')}</span><strong>${PS.num((p.me - p.cost) / p.me * 100, 1)}%</strong></div>
      </div>
      <div class="sugg">${r ? `<div class="small">${t('sp.suggested')}</div><div class="big">${PS.money(r.price)}</div>
        <p style="margin:10px 0">${t('sp.resMargin')}: <strong>${PS.num(r.margin, 1)}%</strong> · ${t('sp.change')}: <strong>${PS.pct((r.price - p.me) / p.me * 100)}</strong></p>
        <p class="small">${esc(t('sp.why.' + r.why))}</p>
        <div class="row"><button class="btn p" id="approve" ${r.price === p.me ? 'disabled' : ''}>${t('sp.approve')}</button><span class="small mut">${t('sp.approveNote')}</span></div>
        ${socInsight(p)}` : `<p>${t('sp.invalid')}</p>`}
        <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
        <label class="row" style="font-weight:600;gap:10px"><input type="checkbox" disabled style="width:20px;min-height:20px"> ${t('sp.auto')}</label>
        <p class="tiny mut" style="margin:4px 0 0">${t('sp.autoNote')}</p>
      </div>
    </div>
    <div class="card" style="margin-top:20px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('sp.allH')}</h3>${all.length ? `<button class="btn sm p" id="approveAll">${t('sp.approveAll')}</button>` : ''}</div>
      <div class="scroll"><table class="stack"><thead><tr><th>${t('col.product')}</th><th class="n">${t('col.mine')}</th><th class="n">${t('sp.suggested')}</th><th class="n">${t('sp.change')}</th><th class="n">${t('sp.resMargin')}</th></tr></thead><tbody>
      ${all.map(o => `<tr><td>${esc(o.x.name)}</td><td class="n">${PS.money(o.x.me)}</td><td class="n"><strong>${PS.money(o.r.price)}</strong></td><td class="n ${o.r.price > o.x.me ? 'up' : 'down'}">${PS.pct((o.r.price - o.x.me) / o.x.me * 100)}</td><td class="n">${PS.num(o.r.margin, 1)}%</td></tr>`).join('') || `<tr><td colspan="5" class="mut">${t('sp.allGood')}</td></tr>`}
      </tbody></table></div></div>`;
  };

  V.competitors = () => `<div class="row" style="justify-content:space-between"><h1 style="font-size:32px">${t('tab.competitors')}</h1><button class="btn p" id="addComp">${t('comp.add')}</button></div>
    <p class="mut">${t('comp.limit', {n: ws.competitors.length, max: planOf().competitors >= 999 ? '∞' : planOf().competitors})}</p>
    <div class="grid g3">${ws.competitors.map((c, i) => `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0"><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${COLORS[i % COLORS.length]};margin-inline-end:6px"></i>${esc(c.name)}</h3><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" data-editc="${c.id}">${t('edit')}</button><button class="btn sm" data-delc="${c.id}" aria-label="${t('delete')} ${esc(c.name)}">×</button></div></div>
      <p class="small mut" style="margin:6px 0">${esc(c.url)}</p><p class="small" style="margin:0">${t('comp.tracked', {n: ws.products.filter(p => p.links.some(l => l.cid === c.id && l.price > 0)).length})}</p></div>`).join('') || `<p class="mut">${t('comp.none')}</p>`}</div>
    <div class="notice" style="margin-top:20px">${t('comp.legal')}</div>`;

  V.alerts = () => `<h1 style="font-size:32px">${t('tab.alerts')}</h1>
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('al.list')}</h3><button class="btn sm" id="readAll">${t('al.readAll')}</button></div>
        ${ws.notifications.slice(0, 60).map(n => `<div class="ntf ${n.read ? '' : 'unread'}"><span class="dot"></span><div><div>${n.type === 'alarm' ? '🔔 ' : ''}${esc(ntfText(n))}</div><div class="tiny mut">${PS.dt(n.ts)}</div></div></div>`).join('') || `<p class="mut">${t('al.none')}</p>`}
      </div>
      <div class="grid" style="gap:20px">
        <div class="card"><h3>${PS.icon.bell.replace('<svg', '<svg width="20" height="20" style="vertical-align:-3px"')} ${t('push.h')}</h3>
          <p class="small mut">${t('push.p')}</p>
          <div class="row"><button class="btn p" id="pushOn">${t('push.enable')}</button><button class="btn" id="pushTest">${t('push.test')}</button></div>
          <p class="tiny mut" id="pushInfo" style="margin:10px 0 0"></p>
          <h3 style="margin-top:18px">${t('alarm.listH')}</h3>
          ${ws.products.filter(p => p.alarm).map(p => `<div class="ntf"><div style="flex:1"><strong>${esc(p.name)}</strong><div class="small mut">${esc(alarmLabel(p.alarm))}</div></div><button class="btn sm" data-alarm="${p.id}">${t('edit')}</button></div>`).join('') || `<p class="small mut">${t('alarm.empty')}</p>`}
          <button class="btn sm" id="addAlarm" style="margin-top:10px">${t('alarm.add')}</button>
        </div>
        <form class="card" id="rulesForm"><h3>${t('al.rules')}</h3>
          <label class="row" style="font-weight:400;gap:10px"><input type="checkbox" id="rAny" ${ws.rules.anyChange ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('al.any')}</label>
          <label for="rDrop">${t('al.drop')}</label><input id="rDrop" type="number" min="0.5" max="90" step="0.5" value="${ws.rules.dropPct}">
          <label class="row" style="font-weight:400;gap:10px"><input type="checkbox" id="rPush" ${ws.rules.push !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('al.push')}</label>
          <label class="row" style="font-weight:400;gap:10px"><input type="checkbox" id="rDaily" ${ws.rules.daily ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('al.daily')}</label>
          <button class="btn p" type="submit" style="margin-top:12px">${t('save')}</button>
          <p class="tiny mut" style="margin:10px 0 0">${PS.api.live ? t('al.noteLive', {f: t('pf.freq.' + planOf().freq)}) : t('al.note')}</p>
        </form>
      </div>
    </div>`;

  /* alarm editor for one product */
  const editAlarm = async p => {
    if (!p){
      const r = await PS.modal(`<form><h3>${t('alarm.add')}</h3><label for="aP">${t('col.product')}</label><select id="aP" name="pid">${ws.products.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
        <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('ok')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`);
      if (!r) return; p = ws.products.find(x => x.id === r.pid); if (!p) return;
    }
    const a = p.alarm || { type: 'below', value: '' };
    const r = await PS.modal(`<form><h3>${t('alarm.h')}: ${esc(p.name)}</h3>
      <label for="aT">${t('alarm.when')}</label><select id="aT" name="type">${['none', 'below', 'undercut', 'any'].map(k => `<option value="${k}" ${(p.alarm ? a.type : 'none') === k ? 'selected' : ''}>${t('alarm.' + k)}</option>`).join('')}</select>
      <label for="aV">${t('alarm.value')}</label><input id="aV" name="value" type="number" step="0.01" min="0" value="${a.value ?? ''}" placeholder="${PS.money(lowest(p) || p.me)}">
      <p class="tiny mut">${t('alarm.note')}</p>
      <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('save')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`);
    if (!r) return;
    p.alarm = r.type === 'none' ? null : { type: r.type, ...(r.type === 'below' ? { value: +r.value || 0 } : {}) };
    if (p.alarm?.type === 'below' && !(p.alarm.value > 0)) return PS.toast(t('alarm.needValue'));
    await save(); draw();
    if (p.alarm && PS.api.pushReady() && window.Notification?.permission !== 'granted') PS.enablePush();
  };

  const reportText = () => {
    const days = period === 'weekly' ? 7 : 30, since = Date.now() - days * 864e5;
    let changes = 0, drops = 0, ups = 0;
    const lines = ws.products.map(p => {
      const old = p.hist.find(x => x.t >= since) || p.hist[0];
      p.hist.filter(x => x.t >= since).forEach((x, i, a) => { if (!i) return; for (const k in x.c) if (a[i-1].c[k] && x.c[k] !== a[i-1].c[k]){ changes++; x.c[k] < a[i-1].c[k] ? drops++ : ups++; } });
      const lo = lowest(p), loOld = old ? Math.min(...Object.values(old.c).filter(v => v > 0)) : lo;
      const r = PS.suggest(p.cost, p.margin, prices(p).map(l => l.price), 'match');
      return `• ${p.name}\n   ${t('col.mine')}: ${PS.money(p.me)} | ${t('col.lowest')}: ${PS.money(lo)} (${isFinite(loOld) && lo ? PS.pct((lo - loOld) / loOld * 100) : '–'}) | ${t('pos.' + position(p))}${r && r.price !== p.me ? `\n   ${t('sp.suggested')}: ${PS.money(r.price)}` : ''}`;
    });
    return `PriceScope — ${t('rep.' + period)} · ${acc.company}\n${PS.date(since)} – ${PS.date(Date.now())}\n\n` +
      `${t('rep.sum', { c: changes, d: drops, u: ups, p: ws.products.length, k: ws.competitors.length })}\n` +
      `${t('kpi.cheapest')}: ${ws.products.filter(p => position(p) === 'cheapest').length} · ${t('kpi.above')}: ${ws.products.filter(p => ['above','highest'].includes(position(p))).length}\n\n` + lines.join('\n');
  };
  V.reports = () => !can('reports') ? `<h1 style="font-size:32px">${t('tab.reports')}</h1>` + locked('reports') : `<h1 style="font-size:32px">${t('tab.reports')}</h1>
    <div class="row" style="margin-bottom:16px"><div class="cycle"><button data-per="weekly" class="${period==='weekly'?'on':''}">${t('rep.weekly')}</button><button data-per="monthly" class="${period==='monthly'?'on':''}">${t('rep.monthly')}</button></div>
      <button class="btn" id="copyRep">${t('copy')}</button>${can('ai') ? `<button class="btn p" id="aiRep">${PS.icon.bot.replace('<svg','<svg width="18" height="18"')} ${t('rep.ai')}</button>` : planWith('ai') ? `<button class="btn" data-upgrade="${planWith('ai').id}">${PS.icon.lock.replace('<svg','<svg width="16" height="16"')} ${t('rep.ai')}</button>` : ''}</div>
    <div class="grid g2" style="align-items:start"><div class="rep" id="repText">${esc(reportText())}</div><div class="card"><h3>${t('rep.aiH')}</h3><div id="aiOut" class="small" style="white-space:pre-wrap">${t('rep.aiP')}</div></div></div>`;

  /* ---------- store connections: import products from Shopify / WooCommerce stores ---------- */
  const PLATFORMS = ['shopify', 'woocommerce', 'trendyol', 'hepsiburada', 'n11', 'amazon', 'ciceksepeti', 'pazarama', 'pttavm', 'idefix', 'getir', 'yemeksepeti', 'ikas', 'ticimax', 'ideasoft', 'tsoft', 'shopier', 'faprika', 'akinsoft', 'ebay', 'etsy', 'aliexpress', 'temu', 'walmart', 'target', 'bestbuy', 'mercadolibre', 'allegro', 'otto', 'zalando', 'cdiscount', 'bol', 'ozon', 'wildberries', 'noon', 'jumia', 'flipkart', 'shopee', 'lazada', 'rakuten', 'tiktok', 'wix', 'squarespace', 'bigcommerce', 'magento', 'prestashop', 'opencart', 'shopware', 'ecwid', 'other'];
  const IMPORTABLE = ['shopify', 'woocommerce'];
  V.stores = () => {
    if (!can('stores')) return `<h1 style="font-size:32px">${t('tab.stores')}</h1>` + locked('stores');
    const list = ws.stores || [];
    return `<h1 style="font-size:32px">${t('tab.stores')}</h1>
    <p class="mut" style="max-width:52em">${t('ms.p')}</p>
    <div class="grid g2" style="align-items:start">
      <form class="card" id="msForm" novalidate><h3>${t('ms.addH')}</h3>
        <label for="msPlat">${t('ms.platform')}</label><select id="msPlat" name="platform">${PLATFORMS.map(k => `<option value="${k}">${t('ms.pl.' + k)}</option>`).join('')}</select>
        <label for="msUrl">${t('ms.url')}</label><input id="msUrl" name="url" type="url" placeholder="https://magazam.com" required>
        <label for="msName">${t('ms.name')}</label><input id="msName" name="name" maxlength="60">
        <p class="tiny mut">${t('ms.safe')}</p>
        <div class="err" id="msErr" role="alert"></div>
        <button class="btn p" type="submit" style="margin-top:8px">${t('ms.add')}</button></form>
      <div class="card"><h3>${t('ms.listH')}</h3>
        ${list.length ? `<div class="scroll"><table><tbody>${list.map(x => `<tr>
          <td><strong>${esc(x.name || x.url)}</strong><div class="tiny mut">${t('ms.pl.' + x.platform)} · <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url.replace(/^https?:\/\//, ''))}</a></div>
            <div class="tiny mut">${x.last ? t('ms.last', {d: new Date(x.last).toLocaleString(PS.locale()), n: x.count || 0}) : t('ms.never')}</div></td>
          <td style="text-align:end;white-space:nowrap">${IMPORTABLE.includes(x.platform) ? `<button class="btn sm p" data-msimp="${x.id}">${t('ms.import')}</button>` : `<span class="tiny mut">${t('ms.manual')}</span>`}
            <button class="btn sm" data-msrm="${x.id}" aria-label="${t('delete')}">✕</button></td></tr>`).join('')}</tbody></table></div>` : `<p class="small mut">${t('ms.empty')}</p>`}
        <p class="tiny mut" style="margin-top:10px">${t('ms.costNote')}</p></div>
    </div>`;
  };
  const msImport = async (x, btn) => {
    btn.disabled = true; btn.textContent = t('ms.importing');
    try{
      const items = await PS.api.storeProducts(x.platform, x.url);
      if (!items.length){ btn.disabled = false; btn.textContent = t('ms.import'); x.last = Date.now(); x.count = 0; await save(); return PS.toast(t('ms.none')); }
      const lim = planOf().products || Infinity, have = new Set(ws.products.map(p => fold(p.sku || p.name)));
      let added = 0, updated = 0, full = false;
      for (const it of items){
        const key = fold(it.sku || it.name), ex = ws.products.find(p => fold(p.sku || p.name) === key);
        if (ex){ if (it.price > 0 && ex.me !== it.price){ ex.me = it.price; ex.hist.push({ t: Date.now(), me: ex.me, c: {} }); updated++; } continue; }
        if (have.has(key)) continue;
        if (ws.products.length >= lim){ full = true; break; }
        ws.products.push({ id: PS.uid('p'), cat: '', hist: [{ t: Date.now(), me: it.price, c: {} }], name: it.name.slice(0, 120), sku: (it.sku || '').slice(0, 60), me: it.price, cost: 0, margin: 20, links: [], alarm: null, src: x.id, url: it.url });
        have.add(key); added++;
      }
      x.last = Date.now(); x.count = items.length;
      await save(); draw();
      PS.toast(t('ms.done', {a: added, u: updated}) + (full ? ' ' + t('limit.products') : ''));
    }catch(e){ console.warn(e); btn.disabled = false; btn.textContent = t('ms.import'); PS.toast(t('ms.fail')); }
  };

  /* ---------- new companies: advice checklist + pricing analysis (quick for everyone, AI on plans with the assistant) ---------- */
  const SU_TIPS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8'];
  const suNums = v => String(v || '').split(/[;,\s]+/).map(x => parseFloat(x.replace(',', '.'))).filter(x => x > 0);
  V.startup = () => {
    if (!can('startup')) return `<h1 style="font-size:32px">${t('tab.startup')}</h1>` + locked('startup');
    const f = ws.startupForm || {}, done = new Set(ws.suChecks || []);
    const inp = (k, type = 'text', extra = '') => `<input id="su_${k}" name="${k}" type="${type}" value="${esc(f[k] ?? '')}" ${extra}>`;
    return `<h1 style="font-size:32px">${PS.icon.rocket.replace('<svg', '<svg width="28" height="28" style="vertical-align:-4px"')} ${t('tab.startup')}</h1>
    <p class="mut" style="max-width:52em">${t('su.appIntro')}</p>
    <div class="grid g2" style="align-items:start">
      <div class="card"><h3>${t('su.tipsH')}</h3><p class="tiny mut">${t('su.tipsP', {n: done.size, m: SU_TIPS.length})}</p>
        <ul class="checklist">${SU_TIPS.map(k => `<li><label class="row" style="gap:10px;align-items:flex-start;font-weight:400;margin:0"><input type="checkbox" data-su="${k}" ${done.has(k) ? 'checked' : ''} style="width:20px;min-height:20px;flex:none;margin-top:3px"><span><strong>${t('su.' + k)}</strong><br><span class="small mut">${t('su.' + k + '.d')}</span></span></label></li>`).join('')}</ul></div>
      <form class="card" id="suForm" novalidate><h3>🤖 ${t('su.aiH')}</h3><p class="small mut">${t('su.aiP')}</p>
        <div class="grid g2" style="gap:0 14px">
          <div><label for="su_sector">${t('co.sector')}</label><select id="su_sector" name="sector">${PS.SECTORS.map(x => `<option value="${x}" ${(f.sector || acc.sector) === x ? 'selected' : ''}>${t('sector.' + x)}</option>`).join('')}</select></div>
          <div><label for="su_channel">${t('su.channel')}</label><select id="su_channel" name="channel">${['own', 'market', 'social', 'mixed'].map(x => `<option value="${x}" ${f.channel === x ? 'selected' : ''}>${t('su.ch.' + x)}</option>`).join('')}</select></div>
        </div>
        <label for="su_product">${t('su.product')}</label>${inp('product', 'text', 'maxlength="200"')}
        <div class="grid g2" style="gap:0 14px">
          <div><label for="su_cost">${t('su.cost')} (${esc(ws.currency || 'TL')})</label>${inp('cost', 'number', 'min="0" step="0.01" inputmode="decimal"')}</div>
          <div><label for="su_price">${t('su.price')} (${esc(ws.currency || 'TL')})</label>${inp('price', 'number', 'min="0" step="0.01" inputmode="decimal"')}</div>
          <div><label for="su_fixed">${t('su.fixed')}</label>${inp('fixed', 'number', 'min="0" step="1" inputmode="decimal"')}</div>
          <div><label for="su_units">${t('su.units')}</label>${inp('units', 'number', 'min="0" step="1" inputmode="numeric"')}</div>
        </div>
        <label for="su_comps">${t('su.comps')}</label>${inp('comps', 'text', 'placeholder="1000, 1150, 1090" maxlength="200"')}
        <label for="su_goal">${t('su.goal')} <span class="mut" style="font-weight:400">(${t('co.optional')})</span></label><textarea id="su_goal" name="goal" rows="2" maxlength="600">${esc(f.goal || '')}</textarea>
        <div class="err" id="suErr" role="alert"></div>
        <div class="row" style="margin-top:6px"><button class="btn" type="submit" data-k="quick">${t('su.quick')}</button>
          <button class="btn ${can('ai') ? 'p' : ''}" type="submit" data-k="ai">${PS.icon.bot.replace('<svg', '<svg width="18" height="18"')} ${t('su.ai')}${can('ai') ? '' : ' ' + PS.icon.lock.replace('<svg', '<svg width="15" height="15"')}</button></div>
        ${can('ai') ? '' : `<p class="tiny mut" style="margin:8px 0 0">${t('su.aiLocked')}</p>`}
      </form>
    </div>
    <div id="suOut" aria-live="polite">${ws.suLast ? suResult(ws.suLast) : ''}</div>`;
  };
  const suResult = r => `<div class="card" style="margin-top:20px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${r.ai ? '🤖 ' + t('su.resAi') : t('su.resQuick')}</h3><span class="tiny mut">${PS.dt(r.ts)}</span></div>
    <div class="small" style="white-space:pre-wrap;margin-top:10px">${esc(r.text)}</div>
    <p class="tiny mut" style="margin:10px 0 0">${t('su.disclaimer')}</p></div>`;
  const suQuick = f => {
    const cost = +f.cost, price = +f.price, fixed = +f.fixed || 0, units = +f.units || 0, comps = suNums(f.comps), cur = ws.currency || 'TL', m = v => PS.money(v, cur);
    const L = [];
    if (price > 0 && cost >= 0){
      const unit = price - cost, mg = price ? unit / price * 100 : 0;
      L.push('• ' + t('su.q.margin', {u: m(unit), p: PS.num(mg, 1)}));
      if (fixed > 0) L.push('• ' + (unit > 0 ? t('su.q.be', {n: PS.num(Math.ceil(fixed / unit))}) : t('su.q.loss')));
      if (units > 0) L.push('• ' + t('su.q.month', {p: m(unit * units - fixed)}));
      if (mg < 20) L.push('• ' + t('su.q.low'));
    }
    if (comps.length){
      const lo = Math.min(...comps), hi = Math.max(...comps), avg = comps.reduce((a, b) => a + b, 0) / comps.length;
      L.push('• ' + t('su.q.comps', {lo: m(lo), avg: m(avg), hi: m(hi)}));
      if (price > 0) L.push('• ' + t(price < lo ? 'su.q.below' : price > hi ? 'su.q.above' : 'su.q.inside'));
      if (cost > 0){ const sg = PS.suggest(cost, 25, comps, 'match'); if (sg) L.push('• ' + t('su.q.sug', {p: m(sg.price), g: PS.num(sg.margin, 1)})); }
    }
    L.push('• ' + t('su.q.next'));
    return L.join('\n');
  };
  const suPrompt = f => `You are PriceScope's startup advisor for founders who have just started a company that sells online.
Answer in ${PS.langName()}. Write plain text (no markdown tables or headings), 6-10 short bullet lines grouped as: quick verdict, unit economics (margin %, break-even units per month, using only the numbers given), price position against the competitors, three concrete next steps, and one risk to watch. Use only the numbers given; if one is missing, say what it changes. This is guidance, not legal, tax or financial advice.

My new company:
Sector: ${t('sector.' + f.sector)}
Product or service: ${f.product || '-'}
Currency: ${ws.currency || 'TL'}
Unit cost: ${f.cost || '-'}
Planned selling price: ${f.price || '-'}
Competitor prices: ${f.comps || '-'}
Monthly fixed costs: ${f.fixed || '-'}
Expected monthly sales (units): ${f.units || '-'}
Sales channel: ${t('su.ch.' + f.channel)}
Goal / notes: ${f.goal || '-'}`;
  const suRun = async (f, useAi) => {
    const out = document.getElementById('suOut'), cur = ws.currency || 'TL';
    ws.startupForm = f;
    if (!useAi){ ws.suLast = { ts: Date.now(), ai: false, text: suQuick(f) }; await save(); out.innerHTML = suResult(ws.suLast); return; }
    out.innerHTML = `<div class="card" style="margin-top:20px"><p class="mut" style="margin:0">${t('ai.thinking')}</p></div>`;
    try{
      let text = '';
      {
        const s = await PS.getSample();
        if (!s){ ws.suLast = { ts: Date.now(), ai: false, text: t('gm.needKey') + '\n' + suQuick(f) }; await save(); out.innerHTML = suResult(ws.suLast); return; }
        const r = await s(suPrompt(f), { cache: false, onText: x => { const d = out.querySelector('.small'); if (d) d.textContent = x.text; else out.innerHTML = suResult({ ts: Date.now(), ai: true, text: x.text || '' }); } });
        text = r.text;
      }
      ws.suLast = { ts: Date.now(), ai: true, text: text || '—' }; await save(); out.innerHTML = suResult(ws.suLast);
    }catch(x){
      console.error(x);
      ws.suLast = { ts: Date.now(), ai: false, text: (['rate_limited', 'bad_key', 'bad_model'].includes(x?.code) ? aiErr(x) : t('su.noAi')) + '\n' + suQuick(f) }; await save(); out.innerHTML = suResult(ws.suLast);
    }
  };

  V.billing = () => {
    const p = planOf(), pr = pricing;
    if (acc.comp) return `<h1 style="font-size:32px">${t('tab.billing')}</h1>
      <div class="card" style="max-width:640px"><span class="tag">★ ${t('bill.compTag')}</span><h3 style="margin-top:10px">${t('bill.compH')}</h3><p class="mut" style="margin:0">${t('bill.compP')}</p></div>`;
    const stx = acc.startup ? `<div class="notice ${acc.startup.status === 'rejected' ? 'w' : ''}" style="margin-bottom:16px">🚀 <strong>${t('su.tag')}</strong> · ${t('su.status.' + acc.startup.status, {a: PS.money(PS.accountPrice(pr, { ...acc, startup: { status: 'approved' } }, pr.plans.find(x => x.id === (pr.startup.plan || 'pro')) || p, 'monthly'), pr.currency), p: PS.money(PS.accountPrice(pr, { ...acc, startup: null }, pr.plans.find(x => x.id === (pr.startup.plan || 'pro')) || p, 'monthly'), pr.currency)})}</div>` : '';
    return `<h1 style="font-size:32px">${t('tab.billing')}</h1>${stx}
    <div class="grid g2" style="align-items:start">
      <div class="card"><h3>${t('bill.sub')}</h3>
        <div class="sum"><span>${t('co.plan')}</span><strong>${t('plan.' + acc.plan)}</strong></div>
        <div class="sum"><span>${t('cycle')}</span><strong>${t('cycle.' + acc.cycle)}</strong></div>
        <div class="sum"><span>${t('bill.amount')}</span><strong>${PS.money(acc.amount, acc.currency)} ${acc.cycle === 'yearly' ? t('plan.perYear') : t('plan.perMonth')}</strong></div>
        ${acc.launch && acc.cycle === 'monthly' && acc.launch.until > Date.now() ? `<div class="sum down"><span>🎉 ${t('lo.tag')}</span><strong>${PS.money(PS.chargeFor(acc), acc.currency)} ${t('plan.perMonth')}</strong></div><div class="tiny mut">${t('lo.until', {d: PS.date(acc.launch.until), a: PS.money(acc.amount, acc.currency)})}</div>` : ''}
        ${acc.status === 'trial' ? `<div class="sum"><span>${t('trial.ends')}</span><strong>${PS.date(acc.trialEnds)}</strong></div>` : ''}
        <div class="sum"><span>${acc.status === 'trial' ? t('trial.first') : t('bill.renews')}</span><strong>${PS.date(acc.renews)}</strong></div>
        <div class="sum"><span>${t('bill.status')}</span><span class="tag">${t('st.' + acc.status)}</span></div>
        ${acc.cycle === 'monthly' && PS.savePct(p) > 0 && PS.accountPrice(pr, acc, p, 'monthly') * 12 > PS.accountPrice(pr, acc, p, 'yearly') ? `<div class="notice">${t('bill.yearHint', {y: PS.money(PS.accountPrice(pr, acc, p, 'yearly'), pr.currency), m: PS.money(Math.round(PS.accountPrice(pr, acc, p, 'monthly') * 1200) / 100, pr.currency), s: PS.money(Math.round((PS.accountPrice(pr, acc, p, 'monthly') * 12 - PS.accountPrice(pr, acc, p, 'yearly')) * 100) / 100, pr.currency)})}<div style="margin-top:8px"><button class="btn sm p" id="toYearly">${t('bill.toYearly')}</button></div></div>` : ''}
      </div>
      ${!['trial', 'active'].includes(acc.status) ? `<div class="card"><h3>${t('bill.change')}</h3><p class="small mut">${t('bill.rebuyP')}</p><button class="btn p" id="rebuy">${t('lockApp.btn')}</button></div>` : `<form class="card" id="changePlan"><h3>${t('bill.change')}</h3>
        <label for="cpPlan">${t('co.plan')}</label><select id="cpPlan" name="plan">${pr.plans.map(x => `<option value="${x.id}" ${x.id === planOf().id ? 'selected' : ''}>${t('plan.' + x.id)} — ${PS.money(x.monthly, pr.currency)} ${t('plan.perMonth')} / ${PS.money(PS.yearPrice(x), pr.currency)} ${t('plan.perYear')}</option>`).join('')}</select>
        <label for="cpCycle">${t('cycle')}</label><select id="cpCycle" name="cycle"><option value="monthly" ${acc.cycle === 'monthly' ? 'selected' : ''}>${t('cycle.monthly')}</option><option value="yearly" ${acc.cycle === 'yearly' ? 'selected' : ''}>${t('cycle.yearlySave', {n: PS.maxSave(pr)})}</option></select>
        <button class="btn p" type="submit" style="margin-top:12px">${t('bill.apply')}</button>
        <p class="tiny mut" style="margin:8px 0 0">${PS.api.live ? t('bill.liveNote') : t('co.payTest')}</p>
        ${acc.stripe ? `<button class="btn sm" type="button" id="portal" style="margin-top:8px">${t('bill.portal')}</button>` : ''}
      </form>`}
      ${can('ai') ? `<div class="card">${PS.geminiKey() ? `<h3 style="margin-top:0">${t('gm.h')}</h3><p class="small">✓ ${t('gm.connected', {m: esc(PS.geminiModel())})}</p><p class="tiny mut">${t('gm.safe')}</p><div class="row" style="gap:8px"><button class="btn sm" data-gmchange>${t('gm.change')}</button><button class="btn sm" data-gmdel2>${t('gm.del')}</button></div>` : gmSetup()}</div>` : ''}
      <form class="card" id="accForm"><h3>${t('bill.account')}</h3>
        <label for="acCompany">${t('co.company')}</label><input id="acCompany" name="company" maxlength="80" value="${esc(acc.company)}">
        <label for="acName">${t('co.name')}</label><input id="acName" name="name" value="${esc(acc.name)}">
        <label>${t('co.email')}</label><input value="${esc(acc.email)}" disabled>
        <button class="btn" type="submit" style="margin-top:12px">${t('save')}</button>
      </form>
      ${PS.requestForm({ name: acc.name, email: acc.email, title: t('req.appH'), sub: t('req.appP') })}
      <div class="card"><h3>${t('bill.danger')}</h3><p class="small mut">${t('bill.cancelP')}</p><button class="btn c" id="cancelSub" ${acc.status === 'cancelled' ? 'disabled' : ''}>${t('bill.cancel')}</button></div>
    </div>`;
  };

  /* ---------- product editor ---------- */
  const editProduct = async (p) => {
    const isNew = !p;
    if (isNew && planOf().products && ws.products.length >= planOf().products) return PS.toast(t('limit.products'));
    const linkFor = cid => p?.links.find(l => l.cid === cid) || {};
    const res = await PS.modal(`<form><h3>${isNew ? t('prod.add') : t('edit') + ': ' + esc(p.name)}</h3>
      <label for="mName">${t('col.product')}</label><input id="mName" name="name" required value="${esc(p?.name || '')}">
      <div class="grid g2" style="gap:10px"><div><label for="mSku">SKU</label><input id="mSku" name="sku" value="${esc(p?.sku || '')}"></div>
      <div><label for="mMe">${t('col.mine')}</label><input id="mMe" name="me" type="number" step="0.01" min="0" required value="${p?.me ?? ''}"></div>
      <div><label for="mCost">${t('sp.cost')}</label><input id="mCost" name="cost" type="number" step="0.01" min="0" required value="${p?.cost ?? ''}"></div>
      <div><label for="mMargin">${t('sp.margin')}</label><input id="mMargin" name="margin" type="number" step="0.5" min="0" max="95" value="${p?.margin ?? 20}"></div></div>
      <h3 style="margin-top:18px">${t('prod.links')}</h3><p class="tiny mut">${PS.api.live ? t('prod.linksLive') : t('prod.linksNote')}</p>
      ${ws.competitors.map(c => `<fieldset style="border:1px solid var(--line);border-radius:8px;margin:8px 0;padding:8px 12px"><legend class="small" style="font-weight:700">${esc(c.name)}</legend>
        <div class="grid g2" style="gap:8px"><input name="url_${c.id}" aria-label="URL" placeholder="https://…" value="${esc(linkFor(c.id).url || '')}"><input name="price_${c.id}" aria-label="${t('col.price')}" type="number" step="0.01" placeholder="${t('col.price')}" value="${linkFor(c.id).price ?? ''}"></div>
        <div class="grid g3" style="gap:8px;margin-top:6px"><input name="rt_${c.id}" type="number" step="0.1" min="0" max="5" aria-label="${t('so.rating')}" placeholder="★ ${t('so.rating')}" value="${linkFor(c.id).rating ?? ''}"><input name="rv_${c.id}" type="number" step="1" min="0" aria-label="${t('so.reviews')}" placeholder="${t('so.reviews')}" value="${linkFor(c.id).reviews ?? ''}"><input name="sd_${c.id}" type="number" step="1" min="0" aria-label="${t('so.sold')}" placeholder="${t('so.sold')}" value="${linkFor(c.id).sold ?? ''}"></div></fieldset>`).join('') || `<p class="small mut">${t('comp.none')}</p>`}
      <h3 style="margin-top:18px">${t('alarm.h')}</h3>
      <div class="grid g2" style="gap:8px"><select name="alarmType" aria-label="${t('alarm.when')}">${['none', 'below', 'undercut', 'any'].map(k => `<option value="${k}" ${(p?.alarm?.type || 'none') === k ? 'selected' : ''}>${t('alarm.' + k)}</option>`).join('')}</select>
        <input name="alarmValue" type="number" step="0.01" min="0" aria-label="${t('alarm.value')}" placeholder="${t('alarm.value')}" value="${p?.alarm?.value ?? ''}"></div>
      <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('save')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`);
    if (!res) return;
    const alarm = res.alarmType === 'none' ? null : { type: res.alarmType, ...(res.alarmType === 'below' ? { value: +res.alarmValue || 0 } : {}) };
    if (alarm?.type === 'below' && !(alarm.value > 0)) return PS.toast(t('alarm.needValue'));
    const soc = (v, max) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) && n > 0 ? Math.min(max, n) : undefined; };
    const links = ws.competitors.map(c => {
      const l = { cid: c.id, url: (res['url_' + c.id] || '').trim(), price: Math.max(0, +res['price_' + c.id] || 0) };
      const rt = soc(res['rt_' + c.id], 5), rv = soc(res['rv_' + c.id], 1e9), sd = soc(res['sd_' + c.id], 1e9);
      if (rt) l.rating = Math.round(rt * 10) / 10; if (rv) l.reviews = Math.round(rv); if (sd) l.sold = Math.round(sd);
      return l; }).filter(l => l.url || l.price);
    if (!(+res.me >= 0) || !(+res.cost >= 0) || +res.margin < 0 || +res.margin >= 100) return PS.toast(t('err.negative'));
    if (links.some(l => l.url && !okUrl(l.url))) return PS.toast(t('err.url'));
    const data = { name: res.name.trim() || '—', sku: res.sku.trim(), me: +res.me || 0, cost: +res.cost || 0, margin: +res.margin || 0, links, alarm };
    if (isNew){
      const np = { id: PS.uid('p'), cat: '', hist: [], ...data };
      np.hist.push({ t: Date.now(), me: np.me, c: Object.fromEntries(links.filter(l => l.price).map(l => [l.cid, l.price])) });
      ws.products.push(np); selPid = np.id;
    } else {
      if (data.me !== p.me) notify({ type: 'mine', prod: data.name, from: p.me, to: data.me });
      Object.assign(p, data);
      p.hist.push({ t: Date.now(), me: p.me, c: Object.fromEntries(links.filter(l => l.price).map(l => [l.cid, l.price])) });
    }
    await save(); draw();
  };

  const setMyPrice = async (p, price) => {
    notify({ type: 'mine', prod: p.name, from: p.me, to: price });
    p.me = price;
    p.hist.push({ t: Date.now(), me: price, c: Object.fromEntries(prices(p).map(l => [l.cid, l.price])) });
    await save();
  };

  /* ---------- draw + bind ---------- */
  let chartObs = null;
  const draw = () => {
    chartObs?.disconnect(); chartObs = null;
    PS.ls.set('tab', tab);
    const keepAgent = document.getElementById('agentBox')?.firstChild;
    root().innerHTML = shell(V[tab] ? V[tab]() : V.dash());
    if (keepAgent) document.getElementById('agentBox').appendChild(keepAgent);
    bind();
  };

  const bind = () => {
    const el = root();
    bindGm(el);
    el.querySelector('[data-gmdel2]')?.addEventListener('click', () => { PS.setGemini(''); PS.toast(t('gm.deleted')); draw(); });
    el.querySelector('[data-gmchange]')?.addEventListener('click', () => { const c = el.querySelector('[data-gmchange]').closest('.card'); c.innerHTML = gmSetup(); bindGm(c); });
    PS.bindTools(el);
    el.querySelector('#goHome').addEventListener('click', () => {
      document.querySelectorAll('.modal').forEach(m => m.remove());
      agentOpen = false; renderAgent();
      tab = 'dash'; PS.ls.set('tab', tab); draw(); window.scrollTo?.({ top: 0 });
    });
    PS.sideArrows(el);
    el.querySelector('#rebuy')?.addEventListener('click', () => PS.go('checkout'));
    el.querySelector('#toAdmin')?.addEventListener('click', () => PS.go('admin'));
    el.querySelector('#logout').addEventListener('click', async () => { await PS.api.logout(); PS.agentReset(); PS.go('login'); });
    el.querySelector('#msForm')?.addEventListener('submit', async e => { e.preventDefault();
      const f = e.target, er = el.querySelector('#msErr'); er.textContent = '';
      let url = f.url.value.trim(); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      if (!okUrl(url)) return er.textContent = t('err.url');
      url = new URL(url).origin;
      ws.stores = ws.stores || [];
      if (ws.stores.some(x => x.url === url)) return er.textContent = t('ms.dup');
      if (ws.stores.length >= 20) return er.textContent = t('ms.max');
      ws.stores.push({ id: PS.uid('s'), platform: PLATFORMS.includes(f.platform.value) ? f.platform.value : 'other', url, name: f.name.value.trim().slice(0, 60), added: Date.now() });
      await save(); draw(); PS.toast(t('ms.added')); });
    el.querySelectorAll('[data-msrm]').forEach(b => b.addEventListener('click', async () => {
      const x = (ws.stores || []).find(y => y.id === b.dataset.msrm); if (!x) return;
      if (!(await PS.confirm(t('delete') + ': ' + (x.name || x.url), t('ms.rmQ')))) return;
      ws.stores = ws.stores.filter(y => y !== x); await save(); draw(); }));
    el.querySelectorAll('[data-msimp]').forEach(b => b.addEventListener('click', () => { const x = (ws.stores || []).find(y => y.id === b.dataset.msimp); if (x) msImport(x, b); }));
    el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; draw(); el.querySelector('#main')?.scrollIntoView?.(); }));
    el.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.goto; draw(); }));
    el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { selPid = b.dataset.open; tab = 'compare'; draw(); }));
    el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => editProduct(ws.products.find(p => p.id === b.dataset.edit))));
    el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      const p = ws.products.find(x => x.id === b.dataset.del);
      if (await PS.confirm(t('delete'), t('prod.delQ', {n: p.name}))){ ws.products = ws.products.filter(x => x !== p); await save(); draw(); }
    }));
    el.querySelector('#addProd')?.addEventListener('click', () => editProduct(null));
    el.querySelector('#csvOut')?.addEventListener('click', exportCsv);
    el.querySelector('#checkNow')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = t('dash.checking');
      try{ const r = await runCheck(); draw(); showCheck(r); }
      catch(x){ PS.toast(x.code === 'too_soon' ? t('dash.tooSoon') : t('err.check')); draw(); }
    });
    el.querySelector('#tutAgain')?.addEventListener('click', () => tutorial(0));
    el.querySelector('#tutBtn')?.addEventListener('click', () => tutorial(0));
    PS.bindRequestForm(el);
    el.querySelector('#pPick')?.addEventListener('change', e => { selPid = e.target.value; draw(); });
    const svg = el.querySelector('#chart');
    if (svg){ const p = curProd(); const ds = el.querySelector('#days'); const go = () => drawChart(svg, p, +ds.value);
      ds.addEventListener('change', go); chartObs = new ResizeObserver(go); chartObs.observe(svg); }
    el.querySelector('#strat')?.addEventListener('change', e => { strategy = e.target.value; draw(); });
    const cm = () => { const p = curProd(); p.cost = +el.querySelector('#spCost').value || p.cost; p.margin = +el.querySelector('#spMargin').value; save(); draw(); };
    el.querySelector('#spCost')?.addEventListener('change', cm);
    el.querySelector('#spMargin')?.addEventListener('change', cm);
    el.querySelector('#approve')?.addEventListener('click', async () => {
      const p = curProd(); const r = PS.suggest(p.cost, p.margin, prices(p).map(l => l.price), strategy);
      if (await PS.confirm(t('sp.approve'), t('sp.confirm', {p: p.name, a: PS.money(p.me), b: PS.money(r.price)}))){ await setMyPrice(p, r.price); PS.toast(t('sp.done')); draw(); }
    });
    el.querySelector('#approveAll')?.addEventListener('click', async () => {
      const list = ws.products.map(x => ({ x, r: PS.suggest(x.cost, x.margin, prices(x).map(l => l.price), strategy) })).filter(o => o.r && o.r.price !== o.x.me);
      if (await PS.confirm(t('sp.approveAll'), t('sp.confirmAll', {n: list.length}))){ for (const o of list) await setMyPrice(o.x, o.r.price); PS.toast(t('sp.done')); draw(); }
    });
    const compForm = c => PS.modal(`<form><h3>${c ? t('comp.edit') : t('comp.add')}</h3>
      <label for="cN">${t('comp.name')}</label><input id="cN" name="name" required maxlength="80" value="${esc(c?.name || '')}">
      <label for="cU">${t('comp.url')}</label><input id="cU" name="url" type="url" placeholder="https://" value="${esc(c?.url || '')}">
      ${c ? `<p class="tiny mut">${t('comp.editNote')}</p>` : ''}
      <p class="err" id="cErr" role="alert"></p>
      <div class="row" style="margin-top:4px"><button class="btn p" type="submit">${t('save')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`,
      m => m.addEventListener('submit', e => {   // capture phase: runs before the modal's own submit, so a duplicate keeps the form open
        const inp = m.querySelector('#cN'), url = m.querySelector('#cU'), dup = ws.competitors.some(x => x !== c && fold(x.name) === fold(inp.value));
        const badUrl = url.value.trim() && !okUrl(url.value);
        m.querySelector('#cErr').textContent = dup ? t('comp.dup') : badUrl ? t('err.url') : '';
        if (dup || badUrl){ e.preventDefault(); e.stopImmediatePropagation(); const f = dup ? inp : url; f.setAttribute('aria-invalid', 'true'); f.focus(); }
      }, true));
    el.querySelector('#addComp')?.addEventListener('click', async () => {
      const max = planOf().competitors; if (max && ws.competitors.length >= max) return PS.toast(t('limit.comps'));
      const r = await compForm(null);
      if (r && r.name.trim()){ ws.competitors.push({ id: PS.uid('c'), name: r.name.trim(), url: r.url.trim() }); await save(); draw(); }
    });
    el.querySelectorAll('[data-editc]').forEach(b => b.addEventListener('click', async () => {
      const c = ws.competitors.find(x => x.id === b.dataset.editc); if (!c) return;
      const r = await compForm(c);
      if (!r || !r.name.trim()) return;
      c.name = r.name.trim(); c.url = r.url.trim();
      if (await save()){ PS.toast(t('saved')); draw(); }
    }));
    el.querySelectorAll('[data-delc]').forEach(b => b.addEventListener('click', async () => {
      const c = ws.competitors.find(x => x.id === b.dataset.delc);
      if (await PS.confirm(t('delete'), t('comp.delQ', {n: c.name}))){ ws.competitors = ws.competitors.filter(x => x !== c); ws.products.forEach(p => p.links = p.links.filter(l => l.cid !== c.id)); await save(); draw(); }
    }));
    el.querySelectorAll('[data-su]').forEach(c => c.addEventListener('change', async () => {
      const s2 = new Set(ws.suChecks || []); c.checked ? s2.add(c.dataset.su) : s2.delete(c.dataset.su); ws.suChecks = [...s2]; await save();
      const p = c.closest('.card')?.querySelector('.tiny'); if (p) p.textContent = t('su.tipsP', {n: s2.size, m: SU_TIPS.length});
    }));
    el.querySelector('#suForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const useAi = e.submitter?.dataset.k === 'ai', f = Object.fromEntries(new FormData(e.target)), err = el.querySelector('#suErr');
      err.textContent = '';
      if (!(+f.price > 0) && !suNums(f.comps).length) return err.textContent = t('su.errNeed');
      if (useAi && !can('ai')) return PS.toast(t('su.aiLocked'));
      const bs = e.target.querySelectorAll('button'); bs.forEach(b => b.disabled = true);
      try{ await suRun(f, useAi); } finally { bs.forEach(b => b.disabled = false); }
    });
    el.querySelector('#readAll')?.addEventListener('click', async () => { ws.notifications.forEach(n => n.read = true); await save(); draw(); });
    el.querySelector('#rulesForm')?.addEventListener('submit', async e => { e.preventDefault();
      ws.rules = { anyChange: el.querySelector('#rAny').checked, dropPct: Math.min(90, Math.max(0.5, Math.round((+el.querySelector('#rDrop').value || 3) * 2) / 2)), push: el.querySelector('#rPush').checked, daily: el.querySelector('#rDaily').checked };
      await save(); PS.toast(t('saved')); });
    el.querySelectorAll('[data-alarm]').forEach(b => b.addEventListener('click', () => editAlarm(ws.products.find(p => p.id === b.dataset.alarm))));
    el.querySelector('#addAlarm')?.addEventListener('click', () => ws.products.length ? editAlarm(null) : PS.toast(t('prod.none')));
    const pInfo = el.querySelector('#pushInfo');
    if (pInfo){
      const perm = window.Notification?.permission;
      pInfo.textContent = !PS.api.pushReady() ? (PS.api.live ? t('push.unsupported') : t('push.preview')) : perm === 'granted' ? t('push.granted') : perm === 'denied' ? t('push.denied') : t('push.off');
      if (PS.api.pushDevices && PS.api.pushReady()) PS.api.pushDevices().then(d => { if (d.length) pInfo.textContent += ' · ' + t('push.devices', {n: d.length}); }).catch(() => {});
    }
    el.querySelector('#pushOn')?.addEventListener('click', async () => { if (await PS.enablePush()) draw(); });
    el.querySelector('#pushTest')?.addEventListener('click', async () => {
      if (!PS.api.pushTest){ ring({ type: 'alarm', reason: 'any', comp: 'TeknoMarket', prod: ws.products[0]?.name || 'Test', from: 1100, to: 1050, pid: 'test' }); return; }
      try{ const r = await PS.api.pushTest(PS.lang); PS.toast(r.sent ? t('push.sent', {n: r.sent}) : t('push.noDevice')); }
      catch(x){ PS.toast(x.code === 'push_not_configured' ? t('push.notConfigured') : t('push.err')); }
    });
    el.querySelector('#portal')?.addEventListener('click', () => PS.api.portal?.());
    el.querySelectorAll('[data-per]').forEach(b => b.addEventListener('click', () => { period = b.dataset.per; draw(); }));
    el.querySelector('#copyRep')?.addEventListener('click', async () => { try{ await navigator.clipboard.writeText(reportText()); PS.toast(t('copied')); }catch{ PS.toast(t('copyFail')); } });
    el.querySelector('#aiRep')?.addEventListener('click', async e => {
      const out = el.querySelector('#aiOut'); const s = await PS.getSample();
      if (!s){ out.textContent = t('gm.needKey'); PS.agentToggle?.(); return; }
      e.target.disabled = true; out.textContent = t('ai.thinking');
      try{
        const r = await s(`You are PriceScope's pricing analyst. Write a short ${period} executive summary (max 180 words) in ${PS.langName()} for the business owner, with 3 concrete recommended actions. Plain text, no markdown headings.\n\nREPORT DATA:\n${reportText()}`, { onText: x => out.textContent = x.text, cache: false });
        out.textContent = r.text;
      }catch(x){ out.textContent = aiErr(x); }
      e.target.disabled = false;
    });
    el.querySelector('#toYearly')?.addEventListener('click', () => changeSub(acc.plan, 'yearly'));
    el.querySelector('#changePlan')?.addEventListener('submit', e => { e.preventDefault(); changeSub(el.querySelector('#cpPlan').value, el.querySelector('#cpCycle').value); });
    el.querySelector('#accForm')?.addEventListener('submit', async e => { e.preventDefault();
      const company = el.querySelector('#acCompany').value.trim().slice(0, 80);
      if (!company){ el.querySelector('#acCompany').focus(); return PS.toast(t('err.company')); }
      await updateAcc({ company, name: el.querySelector('#acName').value.trim() || acc.name }); PS.toast(t('saved')); draw(); });
    el.querySelector('#cancelSub')?.addEventListener('click', async () => { if (await PS.confirm(t('bill.cancel'), t('bill.cancelQ'))){ try{ const r = await PS.api.cancel(); acc = await PS.api.me(); PS.toast(r?.at_period_end ? t('bill.cancelEnd', {d: PS.date(acc.renews)}) : t('saved')); }catch{ PS.toast(t('err.save')); } // cancelled at once (no paid period left): back to the locked screen
      acc.status === 'cancelled' ? PS.render() : draw(); } });
    el.querySelector('#agentFab').addEventListener('click', () => can('ai') ? PS.agentToggle() : PS.modal(locked('ai').replace('class="lock"', 'class="lock" style="border:0;margin:0"'), (m, close) => m.querySelector('[data-upgrade]')?.addEventListener('click', () => { close(null); upgradeTo('ai'); })));
    el.querySelectorAll('[data-upgrade]').forEach(b => b.addEventListener('click', () => { const p = pricing.plans.find(x => x.id === b.dataset.upgrade); if (p) changeSub(p.id, acc.cycle); }));
  };

  const upgradeTo = f => { const p = planWith(f); if (p) changeSub(p.id, acc.cycle); };
  const updateAcc = async patch => { acc = (await PS.api.updateProfile(patch)) || { ...acc, ...patch }; };
  const changeSub = async (planId, cyc) => {
    const p = pricing.plans.find(x => x.id === planId); if (!p) return;
    const amount = PS.accountPrice(pricing, acc, p, cyc);
    if (!(await PS.confirm(t('bill.change'), t('bill.confirm', {p: t('plan.' + planId), c: t('cycle.' + cyc), a: PS.money(amount, pricing.currency)})))) return;
    try{ await PS.api.changePlan(planId, cyc); acc = await PS.api.me(); PS.toast(t('bill.done')); }
    catch(x){ if (!x.code) console.error(x); PS.toast(t(x.code === 'subscription_required' ? 'bill.rebuyP' : 'err.save')); }
    draw();
  };
  const showCheck = r => {
    if (!r.live) return PS.toast(t('ntf.check', {n: r.changes}));
    const errs = r.errors || [];
    if (!errs.length) return PS.toast(t('dash.checkRes', {n: r.found, c: r.changes}));
    PS.modal(`<h3>${t('dash.checkH')}</h3><p>${t('dash.checkRes', {n: r.found, c: r.changes})}</p>
      <p class="small mut">${t('dash.checkErr', {n: errs.length})}</p>
      <div class="scroll"><table><tbody>${errs.slice(0, 30).map(x => `<tr><td class="small">${esc(x.prod)}</td><td class="small">${esc(x.comp)}</td><td class="small mut">${esc(x.error)}</td></tr>`).join('')}</tbody></table></div>
      <p class="tiny mut">${t('dash.checkHelp')}</p><button class="btn p" data-cancel>${t('ok')}</button>`);
  };

  /* ---------- AI agent ---------- */
  let chat = [], agentOpen = false, busy = false, abort = null;
  PS.langName = () => ({ tr: 'Turkish', en: 'English', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', ru: 'Russian', ar: 'Arabic' }[PS.lang]);
  /* ---------- AI: Google Gemini with the COMPANY'S OWN API key ----------
     The key is typed in by the customer, kept only in this browser and sent only to Google.
     PriceScope's servers and the site owner's keys are never used for it. */
  const GK = () => 'pricescope:gemini:' + (acc?.id || ''), GM = () => 'pricescope:geminiModel:' + (acc?.id || '');
  PS.geminiKey = () => { try{ return localStorage.getItem(GK()) || ''; }catch{ return ''; } };
  PS.geminiModel = () => { try{ return localStorage.getItem(GM()) || 'gemini-2.5-flash'; }catch{ return 'gemini-2.5-flash'; } };
  PS.setGemini = (key, model) => { try{ key ? localStorage.setItem(GK(), key) : localStorage.removeItem(GK()); if (model) localStorage.setItem(GM(), model); }catch{} };
  const gSchema = s => s && ({ ...s, type: String(s.type || 'object').toUpperCase(),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, gSchema(v)])) } : {}), ...(s.items ? { items: gSchema(s.items) } : {}) });
  const gemini = async (input, { tools = [], signal, onText, key = PS.geminiKey(), model = PS.geminiModel() } = {}) => {
    if (!key) throw Object.assign(new Error('no key'), { code: 'no_key' });
    const contents = typeof input === 'string' ? [{ role: 'user', parts: [{ text: input }] }]
      : input.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '') }] }));
    const decl = tools.length ? { tools: [{ functionDeclarations: tools.map(x => ({ name: x.name, description: x.description, ...(x.inputSchema ? { parameters: gSchema(x.inputSchema) } : {}) })) }] } : {};
    for (let i = 0; i < 8; i++){
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents, ...decl }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok){
        const m = String(j?.error?.message || r.status);
        throw Object.assign(new Error(m), { code: r.status === 429 ? 'rate_limited' : /api key|api_key|permission|unauthenticated/i.test(m) || r.status === 401 || r.status === 403 ? 'bad_key' : r.status === 404 ? 'bad_model' : 'ai_error' });
      }
      const parts = j?.candidates?.[0]?.content?.parts || [];
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length){ const text = parts.map(p => p.text || '').join('').trim() || (j?.promptFeedback?.blockReason ? t('ai.err') : '…'); onText?.({ text }); return { text }; }
      contents.push({ role: 'model', parts });
      const res = [];
      for (const c of calls){
        const tl = tools.find(x => x.name === c.functionCall.name); let out;
        try{ out = tl ? await tl.execute(c.functionCall.args || {}) : { error: 'unknown tool' }; }catch(e){ out = { error: e.message }; }
        res.push({ functionResponse: { name: c.functionCall.name, response: { result: out ?? null } } });
      }
      contents.push({ role: 'user', parts: res });
    }
    return { text: '…' };
  };
  PS.gemini = gemini;
  PS.getSample = async () => PS.geminiKey() ? gemini : null;
  const aiErr = x => x?.code === 'rate_limited' ? t('ai.rate') : x?.code === 'bad_key' ? t('gm.badKey') : x?.code === 'bad_model' ? t('gm.badModel') : t('ai.err');
  /* the form where a company enters its own Gemini key */
  const gmSetup = () => `<div class="gmset"><h4 style="margin:0 0 6px">${t('gm.h')}</h4>
      <p class="small mut" style="margin:0 0 8px">${t('gm.p')}</p>
      <ol class="small" style="margin:0 0 8px;padding-inline-start:20px"><li>${t('gm.s1', {link: '<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>'})}</li><li>${t('gm.s2')}</li><li>${t('gm.s3')}</li></ol>
      <form class="gmForm"><label class="small">${t('gm.key')}</label><input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="AIza…" value="">
        <label class="small">${t('gm.model')}</label><input name="model" value="${esc(PS.geminiModel())}" spellcheck="false">
        <p class="tiny mut" style="margin:6px 0">${t('gm.safe')}</p>
        <div class="row" style="gap:8px"><button class="btn p sm" type="submit">${t('gm.save')}</button>${PS.geminiKey() ? `<button class="btn sm" type="button" data-gmdel>${t('gm.del')}</button>` : ''}</div>
        <div class="err small" role="alert"></div></form></div>`;
  const bindGm = root => root.querySelectorAll('.gmForm').forEach(f => {
    f.addEventListener('submit', async e => { e.preventDefault(); const er = f.querySelector('.err'); er.textContent = '';
      const key = f.key.value.trim() || PS.geminiKey(), model = f.model.value.trim() || 'gemini-2.5-flash';
      if (!/^[\w-]{20,200}$/.test(key)) return er.textContent = t('gm.badKey');
      if (!/^[\w.-]{3,80}$/.test(model)) return er.textContent = t('gm.badModel');
      const b = f.querySelector('button[type=submit]'); b.disabled = true; b.textContent = t('gm.testing');
      try{ await gemini('Reply with just: OK', { key, model }); PS.setGemini(key, model); PS.toast(t('gm.ok')); draw(); renderAgent(); }
      catch(x){ er.textContent = aiErr(x); b.disabled = false; b.textContent = t('gm.save'); } });
    f.querySelector('[data-gmdel]')?.addEventListener('click', () => { PS.setGemini(''); PS.toast(t('gm.deleted')); draw(); renderAgent(); });
  });
  PS.agentReset = () => { chat = []; agentOpen = false; };

  const findProd = q => { q = String(q || '').toLowerCase(); return ws.products.find(p => p.id === q) || ws.products.find(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase() === q); };
  const tools = () => [
    { name: 'list_products', description: 'List all tracked products with my price, cost, target margin, lowest competitor price and position, and for each competitor its price, rating (out of 5), number of reviews and units sold when known. Use rating, reviews and sales to judge whether a cheaper or dearer price makes sense.',
      execute: () => ws.products.map(p => ({ id: p.id, name: p.name, sku: p.sku, my_price: p.me, cost: p.cost, target_margin_pct: p.margin, lowest_competitor: lowest(p), position: position(p), competitors: Object.fromEntries(prices(p).map(l => [compName(l.cid), { price: l.price, rating_out_of_5: l.rating ?? null, reviews: l.reviews ?? null, units_sold: l.sold ?? null }])) })) },
    { name: 'price_history', description: 'Price history of one product for the last N days (my price and each competitor).',
      inputSchema: { type: 'object', properties: { product: { type: 'string', description: 'product id, name or SKU' }, days: { type: 'number' } }, required: ['product'] },
      execute: ({ product, days = 30 }) => { const p = findProd(product); if (!p) throw new Error('product not found');
        const since = Date.now() - days * 864e5; return p.hist.filter(x => x.t >= since).filter((x, i, a) => i % Math.ceil(a.length / 30) === 0 || i === a.length - 1).map(x => ({ date: new Date(x.t).toISOString().slice(0, 10), mine: x.me, ...Object.fromEntries(Object.entries(x.c).map(([k, v]) => [compName(k), v])) })); } },
    { name: 'suggest_price', description: 'Smart Pricing Assistant: suggested price for a product based on cost, target margin and competitor prices. strategy: match | under | premium.',
      inputSchema: { type: 'object', properties: { product: { type: 'string' }, strategy: { type: 'string', enum: ['match', 'under', 'premium'] } }, required: ['product'] },
      execute: ({ product, strategy: s = 'match' }) => { const p = findProd(product); if (!p) throw new Error('product not found');
        const r = PS.suggest(p.cost, p.margin, prices(p).map(l => l.price), s); return { product: p.name, my_price: p.me, suggested: r?.price, min_price_for_margin: r && Math.ceil(r.floor), resulting_margin_pct: r && +r.margin.toFixed(1), reason: r && t('sp.why.' + r.why) }; } },
    { name: 'propose_price_change', description: 'Ask the business owner to approve changing MY selling price of a product. The owner sees an approval dialog; never claim success unless this returns approved:true.',
      inputSchema: { type: 'object', properties: { product: { type: 'string' }, new_price: { type: 'number' } }, required: ['product', 'new_price'] },
      execute: async ({ product, new_price }) => { const p = findProd(product); if (!p) throw new Error('product not found');
        const ok = await PS.confirm(t('sp.approve'), t('sp.confirm', { p: p.name, a: PS.money(p.me), b: PS.money(new_price) }));
        if (ok){ await setMyPrice(p, Math.round(new_price * 100) / 100); draw(); } return { approved: !!ok }; } },
    { name: 'add_competitor', description: 'Add a competitor store to track.',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, url: { type: 'string' } }, required: ['name'] },
      execute: async ({ name, url = '' }) => { const max = planOf().competitors; if (max && ws.competitors.length >= max) throw new Error('plan limit reached');
        ws.competitors.push({ id: PS.uid('c'), name, url }); await save(); draw(); return { ok: true }; } },
    { name: 'run_price_check', description: 'Check all competitor prices now and return changes found.',
      execute: async () => { const r = await runCheck(); draw(); return r; } },
    { name: 'get_notifications', description: 'Recent alerts and notifications.',
      execute: () => ws.notifications.slice(0, 15).map(n => ({ when: new Date(n.ts).toISOString(), text: ntfText(n), read: n.read })) },
    { name: 'open_screen', description: 'Navigate the app UI to a screen: dash, products, compare, smart, competitors, alerts, reports, billing. Optional product for compare/smart.',
      inputSchema: { type: 'object', properties: { screen: { type: 'string' }, product: { type: 'string' } }, required: ['screen'] },
      execute: ({ screen, product }) => { if (!V[screen]) throw new Error('unknown screen'); if (product){ const p = findProd(product); if (p) selPid = p.id; } tab = screen; draw(); return { ok: true }; } }
  ];

  const sys = () => `You are the PriceScope AI assistant inside a competitor price tracking app for online stores. Company: ${acc.company}. Plan: ${acc.plan}. Product price currency: ${ws.currency || 'TL'}. Today: ${new Date().toLocaleDateString('en-CA')}.
Always answer in ${PS.langName()}. Be concise and practical (short paragraphs or bullet lines, no markdown tables, no headings). Use the tools to read real data before answering about products, prices or competitors; never invent numbers. When competitors' rating, reviews or units sold are known, take them into account: a better-rated or better-selling competitor can justify a different price than the cheapest one.
To change the user's own price, call propose_price_change: the owner must approve each change. You can also add competitors, run a price check and open app screens.
Prices in demo mode are simulated; in live mode they come from official APIs/feeds and permitted sources that respect sites' terms.`;

  const renderAgent = () => {
    const box = document.getElementById('agentBox'); if (!box) return;
    if (!agentOpen){ box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card agent" role="dialog" aria-label="${t('ai.title')}"><header>${PS.icon.bot.replace('<svg', '<svg width="22" height="22"')}<strong>${t('ai.title')}</strong><button id="agClose" aria-label="${t('close')}">×</button></header>
      ${can('ai') && !PS.geminiKey() ? gmSetup() : ''}
      <div class="msgs" id="msgs">${chat.length ? '' : `<div class="msg a">${esc(t(can('ai') && !PS.geminiKey() ? 'gm.noKeyChat' : 'ai.hello'))}</div>`}${chat.map(m => `<div class="msg ${m.k}">${esc(m.text)}</div>`).join('')}</div>
      ${chat.length ? '' : `<div class="chips">${['c1', 'c2', 'c3', 'c4'].map(c => `<button data-chip="${c}">${t('ai.' + c)}</button>`).join('')}</div>`}
      <form id="agForm"><input id="agIn" autocomplete="off" placeholder="${t('ai.ph')}" aria-label="${t('ai.ph')}"><button class="btn p" ${busy ? 'disabled' : ''}>${t('ai.send')}</button></form></div>`;
    const m = box.querySelector('#msgs'); m.scrollTop = m.scrollHeight;
    box.querySelector('#agClose').addEventListener('click', () => { agentOpen = false; renderAgent(); });
    box.querySelector('#agForm').addEventListener('submit', e => { e.preventDefault(); const v = box.querySelector('#agIn').value.trim(); if (v && !busy) ask(v); });
    box.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => !busy && ask(b.textContent)));
    bindGm(box);
    if (!box.querySelector('.gmForm')) box.querySelector('#agIn').focus();
  };
  PS.agentToggle = () => { agentOpen = !agentOpen; renderAgent(); };

  const ask = async q => {
    chat.push({ k: 'u', text: q }); busy = true;
    const ans = { k: 'a', text: t('ai.thinking') }; chat.push(ans); renderAgent();
    const setAns = txt => { ans.text = txt; const els = document.querySelectorAll('#msgs .msg.a'); const last = els[els.length - 1]; if (last) last.textContent = txt; else renderAgent(); const m = document.getElementById('msgs'); if (m) m.scrollTop = m.scrollHeight; };
    const s = await PS.getSample();
    if (!s || !can('ai')){ setAns(offline(q)); busy = false; renderAgent(); return; }
    const hist = chat.filter(m => m.k !== 't' && m !== ans).map(m => ({ role: m.k === 'u' ? 'user' : 'assistant', content: m.text }));
    hist[0] = { role: 'user', content: sys() + '\n\nUser: ' + hist[0].content };
    // ensure alternation
    const msgs = []; hist.forEach(m => { if (msgs.length && msgs[msgs.length - 1].role === m.role) msgs[msgs.length - 1].content += '\n' + m.content; else msgs.push({ ...m }); });
    try{
      abort = new AbortController();
      const toolList = tools().map(tl => ({ ...tl, execute: async inp => { chat.splice(chat.indexOf(ans), 0, { k: 't', text: '⚙ ' + t('ai.tool') + ': ' + tl.name }); renderAgent(); return await tl.execute(inp || {}); } }));
      const r = await s(msgs, { tools: toolList, signal: abort.signal, cache: false, onText: x => setAns(x.text || t('ai.thinking')) });
      setAns(r.text || '…');
    }catch(x){
      setAns(x?.name === 'AbortError' ? '…' : aiErr(x));
    }
    busy = false; renderAgent();
  };

  // actions the server agent proposed; changes need the owner's approval
  const runActions = async list => {
    for (const a of list){
      if (a.type === 'price'){
        const p = ws.products.find(x => x.id === a.pid); if (!p) continue;
        if (await PS.confirm(t('sp.approve'), t('sp.confirm', { p: p.name, a: PS.money(p.me), b: PS.money(a.price) }))){ await setMyPrice(p, a.price); PS.toast(t('sp.done')); }
      } else if (a.type === 'competitor'){
        const max = planOf().competitors; if (max && ws.competitors.length >= max){ PS.toast(t('limit.comps')); continue; }
        if (await PS.confirm(t('comp.add'), `${a.name}${a.url ? ' — ' + a.url : ''}`)){ ws.competitors.push({ id: PS.uid('c'), name: a.name, url: a.url }); await save(); }
      } else if (a.type === 'check'){
        try{ showCheck(await runCheck()); }catch(x){ PS.toast(x.code === 'too_soon' ? t('dash.tooSoon') : t('err.check')); }
      } else if (a.type === 'open'){
        if (a.pid) selPid = a.pid; tab = a.screen;
      }
    }
    if (list.length) draw();
  };

  // simple rule-based helper when Claude is not available in this view
  const offline = q => {
    const s = q.toLowerCase();
    if (/öner|suggest|vorschlag|sugg|fiyat|price|preis|prix/.test(s)){
      const lines = ws.products.map(p => { const r = PS.suggest(p.cost, p.margin, prices(p).map(l => l.price), 'match'); return r ? `• ${p.name}: ${PS.money(p.me)} → ${PS.money(r.price)} (${PS.num(r.margin, 1)}%)` : ''; }).filter(Boolean);
      return t('ai.offlineSug') + '\n' + lines.join('\n');
    }
    if (/pahal|expensive|teuer|cher|above/.test(s)){
      const l = ws.products.filter(p => ['above', 'highest'].includes(position(p)));
      return l.length ? l.map(p => `• ${p.name}: ${PS.money(p.me)} / ${t('col.lowest')} ${PS.money(lowest(p))}`).join('\n') : t('ai.noneAbove');
    }
    return t('ai.offline');
  };

  /* ---------- first-run tutorial: shown once after purchase, can be reopened with "?" ---------- */
  const TUT = [
    { tab: 'dash', sel: null },
    { tab: 'competitors', sel: '#addComp' },
    { tab: 'products', sel: '#addProd' },
    { tab: 'alerts', sel: '#addAlarm' },
    { tab: 'dash', sel: '#checkNow' },
    { tab: 'smart', sel: '[data-tab="smart"]' },
    { tab: 'dash', sel: '#agentFab' }
  ];
  const tutorial = (i = 0) => {
    document.getElementById('tut')?.remove();
    document.querySelectorAll('.tut-hi').forEach(x => x.classList.remove('tut-hi'));
    const finish = async () => {
      document.getElementById('tut')?.remove();
      document.querySelectorAll('.tut-hi').forEach(x => x.classList.remove('tut-hi'));
      if (!ws.tutorialDone){ ws.tutorialDone = true; await save(); }
      tab = 'dash'; draw();
    };
    if (i >= TUT.length) return finish();
    const st = TUT[i], n = i + 1;
    if (tab !== st.tab){ tab = st.tab; draw(); }
    const box = document.createElement('div');
    box.id = 'tut'; box.className = 'tut card'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'tutH'); box.setAttribute('aria-live', 'polite');
    box.innerHTML = `<div class="tiny mut">${t('tut.step', {n, m: TUT.length})}</div>
      <div class="tut-dots" aria-hidden="true">${TUT.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <h3 id="tutH" style="margin:6px 0">${t('tut.s' + n + '.h')}</h3><p class="small" style="margin:0 0 14px">${t('tut.s' + n + '.p')}</p>
      <div class="row" style="justify-content:space-between"><button class="btn sm" data-t="skip">${t('tut.skip')}</button>
        <div class="row" style="gap:8px">${i ? `<button class="btn sm" data-t="back">${t('tut.back')}</button>` : ''}<button class="btn p sm" data-t="next">${n === TUT.length ? t('tut.done') : t('tut.next')}</button></div></div>`;
    document.body.append(box);
    box.querySelector('[data-t="next"]').addEventListener('click', () => tutorial(i + 1));
    box.querySelector('[data-t="back"]')?.addEventListener('click', () => tutorial(i - 1));
    box.querySelector('[data-t="skip"]').addEventListener('click', finish);
    box.addEventListener('keydown', e => { if (e.key === 'Escape') finish(); });
    const target = st.sel && document.querySelector(st.sel);
    if (target){ target.classList.add('tut-hi'); target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    box.querySelector('[data-t="next"]').focus();
  };

  /* ---------- entry ---------- */
  const inactive = a => !['trial', 'active'].includes(a.status) || (a.status === 'trial' && a.trialEnds && a.trialEnds < Date.now());
  PS.views.app = async () => {
    if (!PS.api.signedIn()) return PS.go('login');
    root().innerHTML = `<div class="narrow"><p class="mut">${t('loading')}</p></div>`;
    try{
      pricing = await PS.getPricing(); PS.currency = pricing.currency;
      acc = await PS.api.me();
      if (!acc){ await PS.api.logout(); return PS.go('login'); }
      if (acc.status === 'suspended'){ await PS.api.logout(); PS.toast(t('err.suspended')); return PS.go('login'); }
      if (acc.status === 'pending' && acc.payMethod === 'transfer') return PS.go('transfer'); // waiting for the bank transfer
      if (inactive(acc)){ // no free use without a purchase
        root().innerHTML = `<div class="lockpage card">${PS.icon.lock.replace('<svg', '<svg width="40" height="40" style="color:var(--claret)"')}
          <h1 style="font-size:30px;margin-top:12px">${t('lockApp.h')}</h1><p class="mut">${t('lockApp.' + (acc.status === 'pending' ? 'pending' : 'ended'))}</p>
          <div class="row" style="justify-content:center"><button class="btn p" id="toBuy">${t('lockApp.btn')}</button><button class="btn" id="lo">${t('app.logout')}</button></div></div>`;
        root().querySelector('#toBuy').addEventListener('click', () => PS.go('checkout'));
        root().querySelector('#lo').addEventListener('click', async () => { await PS.api.logout(); PS.go('home'); });
        return;
      }
      ws = await PS.api.loadWs(acc);
      ws.rules = { anyChange: true, dropPct: 3, push: true, daily: true, ...(ws.rules || {}) };
      PS.currency = ws.currency || 'TL'; // product prices are in the store's own currency
      draw(); renderAgent();
      // the tour opens once per account: it counts as seen as soon as it is shown (also if the page is closed half-way)
      const tutKey = 'tutSeen:' + acc.id;
      if (!ws.tutorialDone && !PS.ls.get(tutKey)){ PS.ls.set(tutKey, true); ws.tutorialDone = true; save(); setTimeout(() => tutorial(0), 350); }
      else if (!ws.tutorialDone){ ws.tutorialDone = true; save(); }
      PS.api.onChange(acc, async () => { // a new alert arrived from the server
        if (PS.route() !== 'app' || document.querySelector('.modal')) return;
        ws = await PS.api.loadWs(acc); PS.currency = ws.currency || 'TL';
        const n = ws.notifications[0]; if (n) PS.toast('🔔 ' + ntfText(n));
        draw();
      });
    }catch(e){ console.error(e); root().innerHTML = `<div class="narrow"><p>${t('err.save')}</p></div>`; }
  };
}
