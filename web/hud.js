/* Dark mode of the program: command centre, assistant, market map and decision centre.
   Light mode never uses this file. Every figure, step and state shown here is the program's real data. */
{
  const A = PS.app, V = A.V, S = PS.stats, H = PS.hud, U = A.ui, t = PS.t, esc = PS.esc, DAY = 864e5;
  const ic = (n, s = 18) => PS.icon[n].replace('<svg', `<svg width="${s}" height="${s}"`);
  const BAD = ['error', 'gone', 'mismatch'];
  const links = () => A.ws.products.flatMap(p => p.links.filter(l => A.ws.competitors.some(c => c.id === l.cid)).map(l => ({ p, l, s: A.status(p, l) })));
  const cls = s => BAD.includes(s.k) ? 'warn' : ['ok', 'out'].includes(s.k) || (!PS.api.live && A.ws.lastCheck && s.k === 'wait') ? 'ok' : 'idle';
  const perDay = (n = 30) => { const d = Array(n).fill(0), now = Date.now(); A.moves(now - n * DAY).forEach(m => { const i = n - 1 - Math.floor((now - m.t) / DAY); if (i >= 0 && i < n) d[i]++; }); return d; };
  const coreData = () => ({ sources: links().map(x => cls(x.s)), days: perDay(), busy: running() });

  /* ---------- navigation and top bar ---------- */
  H.tabs = T => !H.on() ? T : [['dash', 'dash'], ['ai', 'bot'], ['map', 'scale'], ['decide', 'bulb'], ...T.filter(x => x[0] !== 'dash')];
  H.label = k => t(H.on() && ['dash', 'ai', 'map', 'decide'].includes(k) ? 'h.' + k : 'tab.' + k);
  const state = () => { const bad = links().filter(x => BAD.includes(x.s.k)).length; return running() ? ['run', t('h.busy')] : bad ? ['warn', t('x.badN', { n: bad })] : ['ok', t(A.ws.lastCheck ? 'h.online' : 'h.ready')]; };
  H.top = () => { if (!H.on() || !A.ws) return ''; const [c, l] = state(); return `<button class="sys ${c}" id="hSys" title="${A.ws.lastCheck ? esc(t('dash.last', { d: PS.dt(A.ws.lastCheck) })) : ''}"><i></i><span>${esc(l)}</span></button><time class="clock" id="hClock">${clock()}</time>`; };
  const clock = () => new Date().toLocaleTimeString(PS.locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', ...(PS.tz ? { timeZone: PS.tz } : {}) });
  setInterval(() => { const c = document.getElementById('hClock'); if (c && !document.hidden) c.textContent = clock(); }, 1000);

  /* ---------- what is being worked on: only steps that really happened ---------- */
  let flow = null, act = 'all', inspect = false;
  const running = () => !!flow && flow.steps.some(s => s.s === 'run');
  const step = (key, s = 'ok', x = '') => { flow.steps.push({ key, s, x, t: Date.now() }); };
  const end = (s = 'ok') => flow.steps.forEach(q => { if (q.s === 'run') q.s = s; });
  const TOOL = { list_products: 'products', price_history: 'compare', suggest_price: 'smart', propose_price_change: 'smart', add_competitor: 'competitors', run_price_check: 'products', price_changes: 'compare', market_position: 'compare', data_sources: 'products', get_notifications: 'alerts', open_screen: 'settings' };
  let own = false;
  PS.onAgent = (k, d) => {
    if (!H.on()) return;
    if (k === 'received'){ flow = { q: d, steps: [], chat: true }; step('h.s.got'); step('h.s.read', 'run'); }
    else if (k === 'check'){ if (!flow || !running()){ flow = { q: t('dash.check'), steps: [] }; own = true; step('h.s.got'); } step('h.s.check', 'run', t('h.nSrc', { n: links().filter(x => x.l.url && !x.p.paused).length })); }
    else if (!flow) return k === 'chat' && showChat();
    else if (k === 'sent'){ end(); step('h.s.sent', 'run'); }
    else if (k === 'tool'){ end(); step('h.s.tool', 'run', d); }
    else if (k === 'tooldone' || k === 'toolfail'){ end(k === 'tooldone' ? 'ok' : 'bad'); step('h.s.sent', 'run'); }
    else if (k === 'checked'){ end(); step('h.s.checked', (d.errors || []).length ? 'warn' : 'ok', d.live ? t('dash.checkRes', { n: d.found, c: d.changes }) + (d.errors.length ? ' ' + t('x.badN', { n: d.errors.length }) : '') : t('ntf.check', { n: d.changes })); own = false; }
    else if (k === 'checkfail'){ end('bad'); if (own){ step(d?.code === 'too_soon' ? 'dash.tooSoon' : 'err.check', 'bad'); own = false; } }
    else if (k === 'offline'){ end(); step('h.s.local', 'warn'); }
    else if (k === 'done'){ end(); step('h.s.done'); }
    else if (k === 'error'){ end('bad'); step('h.s.fail', 'bad'); }
    H.live()?.busy(running()); if (k !== 'chat') H.live()?.wave();
    showFlow(); showChat();
  };
  const flowHtml = () => { if (!flow) return ''; const last = flow.chat && A.chat.filter(m => m.k === 'a').pop();
    return `<div class="flow"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><strong>› ${esc(flow.q)}</strong>${running() ? '' : `<button class="lnk" id="flX" aria-label="${t('close')}">×</button>`}</div>
      <ol>${flow.steps.map(s => { const tb = TOOL[s.x]; return `<li class="${s.s}"><i></i><span>${t(s.key)}${s.x ? `: ${tb ? esc(H.label(tb)) + ` <code>${esc(s.x)}</code>` : esc(s.x)}` : ''}</span><time>${new Date(s.t).toLocaleTimeString(PS.locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time></li>`; }).join('')}</ol>
      ${last && !running() ? `<div class="ans">${esc(last.text)}</div><p class="tiny mut">${t('x.ai.disc')}</p><button class="btn sm" data-goto2="ai">${t('h.full')}</button>` : ''}</div>`; };
  const showFlow = () => { const b = document.getElementById('hFlow'); if (!b) return; b.innerHTML = A.tab === 'ai' ? flowHtml().replace(/<div class="ans">[\s\S]*$/, '</div>') : flowHtml(); b.querySelector('#flX')?.addEventListener('click', () => { flow = null; showFlow(); });
    b.querySelector('[data-goto2]')?.addEventListener('click', () => { A.tab = 'ai'; A.draw(); });
    const s = document.getElementById('hSys'), [c, l] = state(); if (s){ s.className = 'sys ' + c; s.lastElementChild.textContent = l; } const h = document.getElementById('hStat'); if (h) h.textContent = l; };

  /* ---------- command line ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const cmdBar = () => { const h = +new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, ...(PS.tz ? { timeZone: PS.tz } : {}) }), g = t(h < 5 ? 'h.eve' : h < 12 ? 'h.morn' : h < 18 ? 'h.noon' : 'h.eve');
    return `<form class="cmd" id="hCmd">${SR ? `<button type="button" class="ico" id="hMic" aria-label="${t('h.mic')}" title="${t('h.micNote')}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ''}
      <input name="q" autocomplete="off" maxlength="600" aria-label="${t('h.ask')}" placeholder="${esc(g + ' ' + t('h.ask'))}"><button class="btn p" type="submit">${t('ai.send')}</button></form>`; };
  const chips = () => `<div class="hchips">${[t('dash.check'), t('ai.c1'), t('ai.c2'), H.label('decide')].map(c => `<button type="button" data-cmd="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
  const go = (label, fn) => { flow = { q: label, steps: [] }; step('h.s.got'); step('h.s.open', 'ok', label); fn(); };
  const command = async q => {
    q = q.trim(); if (!q || running() || A.busy) return;
    const f = A.fold(q), few = q.split(/\s+/).length <= 4 && !q.includes('?');   // a short order, not a question
    if (f === A.fold(t('dash.check')) || /^(check|update) (the )?prices/.test(f) || (few && /fiyat\S* (simdi )?kontrol/.test(f))){
      if (!A.canEdit()) return PS.toast(t('x.ro')); try{ const r = await A.runCheck(); A.draw(); if (r.live && r.errors.length) A.showCheck(r); }catch(x){ console.warn(x); A.draw(); } return; }
    const tb = few && [...document.querySelectorAll('.side [data-tab]')].map(b => b.dataset.tab).find(k => (' ' + f + ' ').includes(' ' + A.fold(H.label(k)) + ' ')); if (tb) return go(H.label(tb), () => { A.tab = tb; A.reset(); A.draw(); });
    const p = A.ws.products.find(x => A.fold(x.name) === f || (x.sku && A.fold(x.sku) === f)); if (p) return go(p.name, () => { A.pid = p.id; A.tab = 'compare'; A.draw(); });
    const c = A.ws.competitors.find(x => A.fold(x.name) === f); if (c) return go(c.name, () => U.openComp(c.id));
    A.ask(q);
  };

  /* ---------- decisions: price suggestions with their evidence. Rule-based, nothing happens without approval ---------- */
  const decisions = () => { if (!A.can('smart')) return []; const no = A.ws.rejected || {};
    return A.ws.products.map(p => { const ls = A.prices(p), r = PS.suggest(p.cost, p.margin, ls.map(l => l.price), 'match'); if (!ls.length || !r || !(p.me > 0) || Math.abs(r.price - p.me) / p.me < .005 || no[p.id] === r.price) return null;
      const st = ls.map(l => ({ l, s: A.status(p, l) })), why = [], old = st.filter(x => x.s.ok && Date.now() - x.s.ok > 2 * DAY), hand = st.filter(x => x.s.k === 'manual' || x.s.k === 'wait'), bad = st.filter(x => BAD.includes(x.s.k)), out = st.filter(x => x.s.k === 'out');
      if (ls.length < 2) why.push(t('h.c.one')); if (hand.length) why.push(t('h.c.hand', { n: hand.length })); if (bad.length) why.push(t('x.badN', { n: bad.length })); if (old.length) why.push(t('h.c.old', { n: old.length })); if (!PS.api.live) why.push(t('x.demo'));
      const m0 = p.cost > 0 ? (p.me - p.cost) / p.me * 100 : null, lo = Math.min(...ls.map(l => l.price)), up = r.price > p.me;
      return { p, r, st, why, out, up, m0, lo, d: (r.price - p.me) / p.me * 100, mk: S.market(p.me, ls.map(l => l.price)), mv: S.moves(p, Date.now() - 30 * DAY).length, conf: !why.length ? 'high' : why.length === 1 && PS.api.live ? 'mid' : 'low' }; }).filter(Boolean).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)); };
  V.decide = () => { if (!A.can('smart')) return `<h1>${t('h.decide')}</h1>` + A.locked('smart');
    const D = decisions(), noCost = A.ws.products.filter(p => !(p.cost > 0)).length, rej = Object.keys(A.ws.rejected || {}).length;
    return `<h1>${t('h.decide')}</h1><p class="mut" style="max-width:60em">${t('h.d.p')}</p>${noCost ? `<div class="notice">${t('h.d.noCost', { n: noCost })}</div>` : ''}
    ${D.slice(0, 20).map(x => `<article class="card dec"><header class="row" style="justify-content:space-between"><h2>${U.link(x.p.id, x.p.name)}</h2><span class="conf ${x.conf}" title="${esc(x.why.join(' · '))}"><i></i><i></i><i></i>${t('h.d.conf')}: ${t('h.c.' + x.conf)}</span></header>
      <div class="dgrid"><section><h3>${t('h.d.sit')}</h3><p>${t('h.d.sitT', { me: PS.money(x.p.me), lo: PS.money(x.mk.lo), avg: PS.money(Math.round(x.mk.avg * 100) / 100), n: x.mk.n, d: PS.pct(x.mk.pct) })}</p></section>
        <section><h3>${t('h.d.ev')}</h3><ul>${x.st.slice(0, 6).map(({ l, s }) => `<li>${esc(A.compName(l.cid))}: <strong>${PS.money(l.price)}</strong> <span class="tiny mut">${s.ok ? t('x.readAt', { d: PS.dt(s.ok) }) : t('x.st.' + s.k)}</span></li>`).join('')}<li>${t('h.d.mv', { n: x.mv })}</li></ul></section>
        <section class="good"><h3>${t('h.d.opp')}</h3><p>${x.up ? t('h.d.oppUp', { a: PS.num(x.m0, 1), b: PS.num(x.r.margin, 1) }) : t('h.d.oppDown', { p: PS.money(x.r.price) })}</p></section>
        <section class="risk"><h3>${t('h.d.risk')}</h3><ul><li>${x.up ? (x.r.price > x.lo ? t('h.d.riskUp', { d: PS.pct((x.r.price - x.lo) / x.lo * 100) }) : t('h.d.riskUp0')) : t('h.d.riskDown', { a: PS.num(x.m0, 1), b: PS.num(x.r.margin, 1) })}</li>${x.out.length ? `<li>${t('h.d.out', { n: x.out.length })}</li>` : ''}${x.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul></section></div>
      <footer class="row"><div class="rec"><span class="tiny mut">${t('h.d.rec')}</span><strong>${PS.money(x.p.me)} → ${PS.money(x.r.price)}</strong> ${U.pctCell(x.d)}<div class="small mut">${esc(t('sp.why.' + x.r.why))}</div></div>
        <button class="btn p ed" data-yes="${x.p.id}">${t('h.d.yes')}</button><button class="btn ed" data-no="${x.p.id}">${t('h.d.no')}</button></footer></article>`).join('') || `<div class="card empty">${ic('bulb', 28)}<p>${t(A.ws.products.length ? 'h.d.none' : 'prod.none')}</p></div>`}
    ${D.length > 20 ? `<p class="mut">+${D.length - 20}</p>` : ''}${rej ? `<button class="btn sm ed" id="dReset">${t('h.d.reset', { n: rej })}</button>` : ''}<p class="tiny mut" style="margin-top:14px">${t('h.d.note')}</p>`; };

  /* ---------- live activity ---------- */
  const events = () => { const e = A.ws.notifications.map(n => ({ t: n.ts, txt: A.ntfText(n), comp: n.comp || '', k: ['alarm', 'avg', 'gone'].includes(n.type) ? 'warn' : n.type === 'check' ? 'run' : 'ok', pid: n.pid }));
    const have = new Set(A.ws.notifications.filter(n => n.type === 'change' || n.type === 'alarm').map(n => n.prod + n.comp + n.to));
    A.moves(Date.now() - 30 * DAY).filter(m => !have.has(m.p.name + A.compName(m.cid) + m.to)).slice(0, 60).forEach(m => e.push({ t: m.t, txt: `${A.compName(m.cid)} · ${m.p.name}: ${PS.money(m.from)} → ${PS.money(m.to)} (${PS.pct(m.pct)})`, comp: A.compName(m.cid), k: m.pct < 0 ? 'down' : 'up', pid: m.p.id }));
    (A.ws.reports || []).forEach(r => e.push({ t: r.ts, txt: t('h.rep') + ': ' + t('x.rep.' + r.type), comp: '', k: 'ai', tab: 'reports' }));
    return e.sort((a, b) => b.t - a.t); };
  let newest = 0;
  const actHtml = () => { const l = events().filter(e => act === 'all' || e.comp === act).slice(0, 40), nw = newest; newest = Math.max(newest, ...l.map(e => e.t), 0);
    return l.map(e => `<li class="${e.k} ${nw && e.t > nw ? 'new' : ''}"><i></i><div>${e.pid && A.ws.products.some(p => p.id === e.pid) ? `<button class="lnk" data-open="${e.pid}">${esc(e.txt)}</button>` : e.tab ? `<button class="lnk" data-goto="${e.tab}">${esc(e.txt)}</button>` : `<span>${esc(e.txt)}</span>`}<time>${PS.dt(e.t)}</time></div></li>`).join('') || `<li class="mut">${t('al.none')}</li>`; };

  /* ---------- command centre ---------- */
  const dash0 = V.dash;
  V.dash = () => { if (!H.on()) return dash0();
    const ws = A.ws, since = S.since(U.st.dash), mv = A.moves(since), L = links(), bad = L.filter(x => BAD.includes(x.s.k)), D = decisions(), un = ws.notifications.filter(n => !n.read).length;
    let up = 0, down = 0, same = 0; ws.products.forEach(p => { const x = S.trend(p, A.prices(p).map(l => l.cid), since); if (x) x.dir > 0 ? up++ : x.dir < 0 ? down++ : same++; });
    const gap = S.avg(ws.products.map(p => S.market(p.me, A.prices(p).map(l => l.price))).filter(m => m && m.pct != null).map(m => m.pct)), ro = (v, l, c = '') => `<div class="ro1"><strong class="${c}">${v}</strong><span>${l}</span></div>`;
    const todo = [[D.length, t('h.n.dec', { n: D.length }), 'decide'], [bad.length, t('x.badN', { n: bad.length }), 'products'], [un, t('h.n.un', { n: un }), 'alerts']].filter(x => x[0]);
    return `<h1 class="sr">${t('h.dash')}</h1><section class="cc">
      <aside class="hp cc-l"><h2>${t('h.tele')}</h2>${ro(ws.products.length, t('kpi.products'))}${ro(ws.competitors.length, t('kpi.comps'))}${ro('▲ ' + up, t('x.k.up'), 'up')}${ro('▼ ' + down, t('x.k.down'), 'down')}${ro(same, t('x.k.same'))}${ro(gap == null ? '–' : PS.pct(gap), t('x.k.gap'), gap > 0 ? 'up' : 'down')}
        <h2 style="margin-top:18px">${t('h.att')}</h2>${todo.map(x => `<button class="att" data-goto="${x[2]}">${esc(x[1])} <span>›</span></button>`).join('') || `<p class="small mut">✓ ${t('h.clear')}</p>`}</aside>
      <div class="cc-c"><button class="corebox" id="hCore" aria-expanded="${inspect}" aria-label="${t('h.insp')}"><canvas class="core" data-core></canvas><span class="corelab"><span id="hStat">${esc(state()[1])}</span></span></button>
        <div id="hInsp" ${inspect ? '' : 'hidden'} class="insp"><p class="tiny mut">${t('h.coreP')}</p>${L.length ? `<ul>${L.slice(0, 40).map(x => `<li class="${cls(x.s)}"><i></i>${esc(A.compName(x.l.cid))} · ${esc(x.p.name)} <span class="tiny mut">${t('x.st.' + x.s.k)}${x.s.ok ? ', ' + PS.dt(x.s.ok) : ''}</span></li>`).join('')}</ul>` : `<p class="small">${t('x.noSrc')}</p>`}</div>
        ${!ws.products.length ? `<div class="hstart"><p>${t('dash.emptyP')}</p><div class="row"><button class="btn p ed" data-goto="competitors">${t('comp.add')}</button><button class="btn ed" data-goto="products">${t('prod.add')}</button></div></div>` : ''}
        <div id="hFlow" aria-live="polite">${flowHtml()}</div></div>
      <aside class="hp cc-r"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h2>${t('h.live')}</h2><select id="hAct" aria-label="${t('x.filter')}"><option value="all">${t('all')}</option>${ws.competitors.map(c => `<option ${act === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><ul class="act" id="hList">${actHtml()}</ul></aside>
      <div class="cc-b">${chips()}${cmdBar()}</div></section>
    <details class="hp more" id="hMkt"><summary>${t('x.idxH')}</summary><div class="row" style="margin:10px 0">${U.rangePick('dash', U.st.dash)}</div><p class="small mut">${t('x.idxP')}</p><div class="plot" id="dashChart"></div></details>
    <details class="hp more" id="hChg"><summary>${t('x.feedH')} <span class="tag">${mv.length}</span></summary>${U.feed(mv, 30)}</details>`; };

  /* ---------- assistant ---------- */
  const chatHtml = () => A.chat.length ? A.chat.map(m => `<div class="msg ${m.k}">${esc(m.text)}</div>`).join('') : `<div class="msg a">${esc(t(A.can('ai') && !PS.geminiKey() ? 'gm.noKeyChat' : 'ai.hello'))}</div>`;
  const showChat = () => { const b = document.getElementById('msgs'); if (b && A.tab === 'ai'){ b.innerHTML = chatHtml(); b.scrollTop = b.scrollHeight; } };
  V.ai = () => `<div class="aip"><div class="aip-l"><div class="corebox sm"><canvas class="core" data-core></canvas><span class="corelab"><span id="hStat">${esc(state()[1])}</span></span></div><div id="hFlow" aria-live="polite"></div></div>
    <div class="hp aip-r"><h1>${t('h.ai')}</h1>${!A.can('ai') ? `<div class="notice">${t('h.aiLock')} ${A.planWith('ai') ? `<button class="btn sm" data-upgrade="${A.planWith('ai').id}">${t('lock.btn', { plan: t('plan.' + A.planWith('ai').id) })}</button>` : ''}</div>` : !PS.geminiKey() ? A.gmSetup() : ''}
      <div class="msgs" id="msgs">${chatHtml()}</div><p class="tiny mut disc">${t('x.ai.disc')}</p>${chips()}${cmdBar()}</div></div>`;

  /* ---------- market map: the program's own modules and the tracked competitors ---------- */
  V.map = () => { const ws = A.ws, L = links(), ok = L.filter(x => cls(x.s) === 'ok').length, bad = L.filter(x => cls(x.s) === 'warn').length, un = ws.notifications.filter(n => !n.read).length, D = decisions().length, key = A.can('ai') && PS.geminiKey();
    const M = [['products', 'box', t('h.m.mon'), t('h.m.monS', { a: ok, b: L.length }), bad ? 'warn' : ok ? 'ok' : 'idle'], ['compare', 'scale', t('tab.compare'), t('x.chgN', { n: A.moves(Date.now() - 7 * DAY).length }) + ' · ' + t('x.r.7d'), 'ok'], ['decide', 'bulb', t('h.decide'), A.can('smart') ? t('h.n.dec', { n: D }) : t('h.m.lock'), !A.can('smart') ? 'idle' : D ? 'warn' : 'ok'],
      ['alerts', 'bell', t('tab.alerts'), t('h.n.un', { n: un }), un ? 'warn' : 'ok'], ['reports', 'doc', t('tab.reports'), A.can('reports') ? t('h.m.rep', { n: (ws.reports || []).length }) : t('h.m.lock'), A.can('reports') ? 'ok' : 'idle'], ['ai', 'bot', t('h.ai'), t(key ? 'h.m.on' : 'h.m.off'), key ? 'ok' : 'idle'], ['stores', 'store', t('tab.stores'), t('h.m.st', { n: (ws.stores || []).length }), (ws.stores || []).length ? 'ok' : 'idle'], ['team', 'users', t('tab.team'), t('x.role.' + (A.acc.role || 'owner')), 'ok']];
    const comps = ws.competitors.slice(0, 16), at = (i, n, rx, ry, o = 0) => { const a = -Math.PI / 2 + (i + o) / n * Math.PI * 2; return [50 + Math.cos(a) * rx, 50 + Math.sin(a) * ry]; }, line = (x, y, c, a = 50, b = 50) => `<line x1="${a}" y1="${b}" x2="${x}" y2="${y}" class="${c}" vector-effect="non-scaling-stroke"/>`;
    const m = M.map((q, i) => ({ q, xy: at(i, M.length, 23, 26) })), c = comps.map((q, i) => { const l = L.filter(x => x.l.cid === q.id), st = l.some(x => cls(x.s) === 'warn') ? 'warn' : l.some(x => cls(x.s) === 'ok') ? 'ok' : 'idle'; return { q, l, st, xy: at(i, Math.max(comps.length, 3), 43, 43, .5) }; }), mon = m[0].xy;
    return `<h1>${t('h.map')}</h1><p class="mut" style="max-width:60em">${t('h.map.p')}</p><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${m.map(x => line(...x.xy, x.q[4])).join('')}${c.map(x => line(...x.xy, 'far ' + x.st, 50 + (x.xy[0] - 50) * .3, 50 + (x.xy[1] - 50) * .3)).join('')}</svg>
      <div class="mapcore corebox"><canvas class="core" data-core></canvas></div>
      ${m.map(x => `<button class="node mod ${x.q[4]}" style="--x:${x.xy[0].toFixed(2)}%;--y:${x.xy[1].toFixed(2)}%" data-goto="${x.q[0]}">${ic(x.q[1])}<strong>${esc(x.q[2])}</strong><span>${esc(x.q[3])}</span></button>`).join('')}
      ${c.map(x => `<button class="node cmp1 ${x.st}" style="--x:${x.xy[0].toFixed(2)}%;--y:${x.xy[1].toFixed(2)}%" data-mapc="${x.q.id}"><i></i><strong>${esc(x.q.name)}</strong><span>${t('comp.tracked', { n: x.l.length })}</span></button>`).join('')}</div>
      ${!comps.length ? `<p class="mut">${t('comp.none')} <button class="btn sm p ed" data-goto="competitors">${t('comp.add')}</button></p>` : ws.competitors.length > 16 ? `<button class="btn sm" data-goto="competitors">${t('x.all')} (${ws.competitors.length})</button>` : ''}
      <p class="legend2"><span class="ok"><i></i>${t('h.l.ok')}</span><span class="warn"><i></i>${t('h.l.warn')}</span><span class="idle"><i></i>${t('h.l.idle')}</span></p>`; };

  /* ---------- events ---------- */
  const bind0 = A.bind; let prev = '', rec = null;
  A.bind = el => { document.body.dataset.tab = A.tab; if (!H.on()) return bind0(el);
    if (prev !== A.tab) el.querySelector('#main')?.classList.add('enter'); prev = A.tab;
    if (PS.ls.get('mini')) el.querySelector('.shell').classList.add('mini');
    const on = (q, ev, fn) => el.querySelectorAll(q).forEach(b => b.addEventListener(ev, e => fn(b, e))), side = el.querySelector('.side');
    if (side){ side.insertAdjacentHTML('afterbegin', `<button type="button" class="fold" id="hFold" aria-label="${t('h.fold')}" title="${t('h.fold')}">⟨⟨</button>`); side.querySelectorAll('[data-tab]').forEach(b => { b.title = H.label(b.dataset.tab); });
      on('#hFold', 'click', () => PS.ls.set('mini', el.querySelector('.shell').classList.toggle('mini'))); }
    bind0(el);
    el.querySelectorAll('[data-core]').forEach(c => H.core(c, coreData()));
    showFlow(); showChat();
    on('#hSys', 'click', () => { A.tab = 'map'; A.draw(); });
    on('#hCore', 'click', b => { inspect = !inspect; b.setAttribute('aria-expanded', inspect); el.querySelector('#hInsp').hidden = !inspect; });
    on('#hAct', 'change', b => { act = b.value; const l = el.querySelector('#hList'); l.innerHTML = actHtml(); A.rebind(l); });
    on('[data-cmd]', 'click', b => command(b.dataset.cmd));
    on('#hCmd', 'submit', (f, e) => { e.preventDefault(); const q = f.q.value; if (running() || A.busy) return PS.toast(t('h.busy')); f.q.value = ''; command(q); });
    on('[data-mapc]', 'click', b => U.openComp(b.dataset.mapc));
    on('#hMic', 'click', b => { if (rec){ rec.stop(); return; }
      rec = new SR(); rec.lang = PS.locale().replace(/-u-.*/, ''); rec.interimResults = true; const inp = el.querySelector('#hCmd input'); b.classList.add('rec');
      rec.onresult = e => { inp.value = [...e.results].map(r => r[0].transcript).join(' '); }; rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') PS.toast(t('h.micErr')); };
      rec.onend = () => { rec = null; b.classList.remove('rec'); inp.focus(); };   // the text can be checked before it is sent
      try{ rec.start(); }catch{ rec = null; b.classList.remove('rec'); PS.toast(t('h.micErr')); } });
    const dec = id => decisions().find(x => x.p.id === id);
    on('[data-yes]', 'click', async b => { const x = dec(b.dataset.yes); if (!x || !(await PS.confirm(t('sp.approve'), t('sp.confirm', { p: x.p.name, a: PS.money(x.p.me), b: PS.money(x.r.price) })))) return; if (await A.setMyPrice(x.p, x.r.price)) PS.toast(t('sp.done')); A.draw(); });
    on('[data-no]', 'click', async b => { const x = dec(b.dataset.no); if (!x) return; A.ws.rejected = { ...(A.ws.rejected || {}), [x.p.id]: x.r.price }; if (await A.save()) PS.toast(t('h.d.gone')); A.draw(); });
    on('#dReset', 'click', async () => { A.ws.rejected = {}; await A.save(); A.draw(); });
  };
}
