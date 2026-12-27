/* PriceScope public website: home, checkout, login */
{
  const t = PS.t, esc = PS.esc;
  const root = () => document.getElementById('root');
  let cycle = PS.ls.get('cycle') || 'monthly';
  let pickedPlan = 'growth';

  const header = () => `<header class="top"><div class="wrap">
    <button class="logo" id="goHome">${PS.icon.logo}<span>PriceScope</span></button>
    <nav class="nav" aria-label="main">
      <button class="lk" data-sec="features">${t('nav.features')}</button>
      <button class="lk" data-sec="smart">${t('nav.smart')}</button>
      <button class="lk" data-sec="pricing">${t('nav.pricing')}</button>
      <button class="lk" data-sec="global">${t('nav.global')}</button>
      ${PS.tools()}
      <button class="btn sm" id="loginBtn">${PS.api.signedIn() ? t('nav.openApp') : t('nav.login')}</button>
      <button class="btn p sm" data-sec="pricing">${t('nav.start')}</button>
    </nav></div></header>`;

  const storeBadge = (name, ico) => `<div class="store" role="img" aria-label="${esc(name)} – ${t('foot.soon')}">${ico}<span><small>${t('foot.soon')}</small><strong>${esc(name)}</strong></span></div>`;
  const icoPlay = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 9-14 9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
  const icoWin = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5l7.5-1v7H3zM12 4.3 21 3v8.5h-9zM3 12.5h7.5v7L3 18.5zM12 12.5h9V21l-9-1.3z" fill="currentColor"/></svg>`;
  const icoMac = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M1 19h22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  const icoPhone = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 18h2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  const contactBlock = c => {
    const rows = [];
    if (c.email) rows.push(`<div><span class="k">${t('ct.email')}</span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></div>`);
    if (c.phone) rows.push(`<div><span class="k">${t('ct.phone')}</span><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a></div>`);
    if (c.whatsapp) rows.push(`<div><span class="k">WhatsApp</span><a href="https://wa.me/${esc(c.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener">${esc(c.whatsapp)}</a></div>`);
    if (c.address) rows.push(`<div><span class="k">${t('ct.address')}</span>${esc(c.address)}</div>`);
    if (c.hours) rows.push(`<div><span class="k">${t('ct.hours')}</span>${esc(c.hours)}</div>`);
    const soc = [['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['x', 'X']].filter(([k]) => /^https:\/\//.test(c[k] || ''));
    if (soc.length) rows.push(`<div class="row" style="gap:14px">${soc.map(([k, n]) => `<a href="${esc(c[k])}" target="_blank" rel="noopener">${n}</a>`).join('')}</div>`);
    return rows.join('');
  };
  const footer = (c = PS.contact || PS.DEFAULT_CONTACT) => `<footer class="foot"><div class="wrap grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:28px;align-items:start">
    <div><div class="logo" style="color:#fff">${PS.icon.logo}<span>PriceScope</span></div><p class="small" style="margin-top:8px;max-width:30em">${t('foot.about')}</p>
      <button class="btn sm" data-install style="margin-top:4px">${PS.icon.download} ${t('inst.btnPc')}</button></div>
    <div><div class="small" style="font-weight:700;margin-bottom:8px">${t('ct.h')}</div><div class="contact">${contactBlock(c)}</div></div>
    <div class="small flinks"><div><button class="lk" data-sec="pricing">${t('nav.pricing')}</button></div><div><button class="lk" data-sec="gallery">${t('nav.gallery')}</button></div><div><button class="lk" id="fLogin">${t('nav.login')}</button></div>
      <div><a href="privacy.html">${t('foot.privacy')}</a></div><div><a href="terms.html">${t('foot.terms')}</a></div></div>
    <div><div class="small" style="font-weight:700;margin-bottom:8px">${t('foot.mobile')}</div><div class="row" style="gap:10px">${storeBadge('Google Play', icoPlay)}${storeBadge('App Store', icoPhone)}${storeBadge('Windows', icoWin)}${storeBadge('Mac', icoMac)}</div></div>
  </div><div class="wrap tiny" style="margin-top:24px;opacity:.8">© ${new Date().getFullYear()} PriceScope${PS.api.live ? '' : ' · ' + t('foot.demo')}</div></footer>`;
  PS.loadContact = async () => { try{ PS.contact = await PS.api.getContact(); }catch{ PS.contact = PS.DEFAULT_CONTACT; } return PS.contact; };

  /* install the program: Windows gets a real installer (.exe), other systems install the web app */
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isWin = () => /Windows NT/i.test(navigator.userAgent);
  const isMac = () => /Macintosh/i.test(navigator.userAgent) && !isIOS();
  PS.installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // the address the desktop program opens (written into the downloaded file)
  PS.appUrl = () => {
    const c = PS.api.cfg || {};
    if (c.appUrl) return c.appUrl;
    const inFrame = (() => { try{ return window.top !== window; }catch{ return true; } })();
    if (inFrame && c.previewUrl) return c.previewUrl;
    return location.origin + location.pathname.replace(/index\.html$/, '');
  };
  const EXE = 'download/PriceScope-Setup.exe';
  PS.downloadExe = async () => {
    try{
      const r = await fetch(EXE, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);
      const blob = new Blob([await r.blob(), '\nPSURL:' + PS.appUrl() + '\n'], { type: 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'PriceScope-Setup.exe';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 120000);
      return true;
    }catch(e){ console.warn(e); return false; }
  };
  const pwaPrompt = async () => {
    const ev = PS.deferredPrompt; if (!ev) return false; PS.deferredPrompt = null;
    try{ await ev.prompt(); const r = await ev.userChoice; if (r?.outcome === 'accepted') PS.toast(t('inst.done')); }catch{}
    return true;
  };
  const stepsModal = () => PS.modal(`<h3>${t('inst.h')}</h3>
      ${isIOS() ? `<p>${t('inst.ios')}</p><ol class="steps-ol small"><li>${t('inst.ios1')}</li><li>${t('inst.ios2')}</li><li>${t('inst.ios3')}</li></ol>`
        : isMac() ? `<p>${t('inst.p2')}</p><ol class="steps-ol small"><li>${t('inst.mac1')}</li><li>${t('inst.mac2')}</li><li>${t('inst.d3')}</li></ol>`
        : `<p>${t('inst.p2')}</p><ol class="steps-ol small"><li>${t('inst.d1')}</li><li>${t('inst.d2')}</li><li>${t('inst.d3')}</li></ol>`}
      <p class="small mut">${t('inst.mobile')}</p>
      ${exeOk ? `<p class="small"><a href="${EXE}" download="PriceScope-Setup.exe">${t('inst.winLink')}</a></p>` : ''}
      <button class="btn p" data-cancel>${t('ok')}</button>`);
  // is the Windows installer hosted next to the site? (not in previews that can't serve .exe files)
  let exeOk = false;
  fetch(EXE, { method: 'HEAD', cache: 'no-cache' }).then(r => { exeOk = r.ok; }).catch(() => {});
  /* computer: Windows -> download the installer; others -> install the web app */
  PS.install = async () => {
    if (PS.installed()) return PS.toast(t('inst.already'));
    if (await pwaPrompt()) return; // one click: the browser installs PriceScope as a desktop app right away
    if (!isWin()){ stepsModal(); return; }
    const ok = await PS.downloadExe();
    if (!ok){   // installer not hosted here: say so and offer the browser install instead
      await PS.modal(`<h3>${t('inst.winH')}</h3><p>${t('inst.winMissing')}</p><button class="btn p" data-cancel>${t('ok')}</button>`);
      if (!(await pwaPrompt())) stepsModal();
      return;
    }
    PS.modal(`<h3>${t('inst.winH')}</h3>
      <p>${t('inst.winStarted')}</p>
      <ol class="steps-ol small"><li>${t('inst.win1')}</li><li>${t('inst.win2')}</li><li>${t('inst.win3')}</li></ol>
      <p class="small"><a class="btn sm" href="${EXE}" download="PriceScope-Setup.exe" id="exeLink">${PS.icon.download} ${t('inst.winAgain')}</a></p>
      <p class="tiny mut">${t('inst.winNote')}</p>
      <button class="btn p" data-cancel>${t('ok')}</button>`, box => {
        box.querySelector('#exeLink')?.addEventListener('click', e => { e.preventDefault(); PS.downloadExe(); });
      });
  };
  /* phone: install the web app (the native store apps are coming soon) */
  PS.installPhone = async () => { if (PS.installed()) return PS.toast(t('inst.already')); if (!(await pwaPrompt())) stepsModal(); };

  const bindCommon = el => {
    PS.bindTools(el);
    el.querySelector('#goHome')?.addEventListener('click', PS.logoClick);
    el.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.sec;
      if (PS.route() !== 'home'){ PS.pendingSec = id; PS.go('home'); return; }
      document.getElementById(id)?.scrollIntoView({behavior:'smooth'});
    }));
    el.querySelector('#loginBtn')?.addEventListener('click', () => PS.go(PS.api.signedIn() ? 'app' : 'login'));
    el.querySelector('#fLogin')?.addEventListener('click', () => PS.go('login'));
    el.querySelector('#fAdmin')?.addEventListener('click', () => PS.go('admin'));
    el.querySelectorAll('[data-startup]').forEach(b => b.addEventListener('click', () => { PS.startupMode = true; PS.pickedPlan = true; PS.go('checkout'); }));
    el.querySelectorAll('[data-install]').forEach(b => b.addEventListener('click', PS.install));
    el.querySelectorAll('[data-install-phone]').forEach(b => b.addEventListener('click', PS.installPhone));
  };

  PS.accActive = a => !!a && (a.status === 'active' || (a.status === 'trial' && (!a.trialEnds || a.trialEnds > Date.now())));
  PS.logoClick = async () => {
    if (PS.api.signedIn()){ const me = await PS.api.me().catch(() => null); if (PS.accActive(me)) return PS.go('app'); }
    window.scrollTo?.({ top: 0 });
    PS.route() === 'home' ? PS.render(true) : PS.go('home');
  };

  /* feature rows for a plan card: [text, included] */
  const planFeatures = p => [
    [t('pf.products', {n: PS.num(p.products)}), true],
    [p.competitors >= 999 ? t('pf.compUnl') : t('pf.comp', {n: p.competitors}), true],
    [t('x.pf.team', {n: PS.teamLimit(p)}), true],
    [t('pf.freq.'+p.freq), true],
    [t('pf.compare'), true],
    [t('pf.alerts'), true],
    [t('pf.history'), true],
    [t('pf.smart'), PS.has(p,'smart')],
    [t('pf.reports'), PS.has(p,'reports')],
    [t('pf.ai'), PS.has(p,'ai')],
    [t('pf.aiRep'), PS.has(p,'ai')],
    [t('pf.api'), PS.has(p,'api')],
    [t('pf.startup'), PS.has(p,'startup')],
    [t('pf.stores'), PS.has(p,'stores')],
    ...(p.extras || []).filter(Boolean).map(x => [x, true])
  ];

  const was = (v, pr) => { const add = +(pr.compareAdd ?? 5); return add > 0 ? `<div class="was"><s>${PS.money(Math.round((v + add) * 100) / 100, pr.currency)}</s><span class="sr"> ${t('plan.was')}</span></div>` : ''; };
  const priceBlock = (p, pr) => {
    if (cycle === 'yearly'){
      const y = PS.yearPrice(p);
      return `${was(y, pr)}<div class="price">${PS.money(y, pr.currency)}<span class="small mut" style="font-weight:600"> ${t('plan.perYear')}</span></div>
        <div class="small">${t('plan.yearEq', {m: PS.money(Math.round(y / 12 * 100) / 100, pr.currency)})} · <s class="mut">${PS.money(p.monthly * 12, pr.currency)}</s> ${PS.savePct(p) ? `<span class="tag">−${PS.savePct(p)}%</span>` : ''}</div>`;
    }
    return `${was(p.monthly, pr)}<div class="price">${PS.money(p.monthly, pr.currency)}<span class="small mut" style="font-weight:600"> ${t('plan.perMonth')}</span></div>
      <div class="small mut">${t('plan.orYear', {y: PS.money(PS.yearPrice(p), pr.currency)})}</div>`;
  };

  /* with a Shopify product saved for this plan, "Join" opens that product page directly */
  /* where the chosen plan is paid, and what it costs there */
  const offerOf = (p, cyc, pr) => { const it = PS.shopItem(PS.payCfg, p.id, cyc) || PS.shopItem(PS.payCfg, p.id, 'monthly'); if (!it) return { url: '', price: PS.money(p.monthly, pr.currency), now: '' }; const on = loFor(pr, p.id, cyc), m = v => PS.money(v, PS.curSym(it.cur)), u = it.url + (it.variant ? '?variant=' + it.variant : ''); return { url: on ? PS.codeUrl(u, PS.launchCode()) : u, price: m(it.price), now: m(on ? PS.launchPrice(pr, it.price) : it.price), lo: on ? t('lo.card', { m: pr.launch.months, a: m(PS.launchPrice(pr, it.price)) }) : '' }; };
  const joinBtn = p => PS.shopItem(PS.payCfg, p.id, cycle) ? `<button type="button" class="btn p" data-join="${p.id}">${t('s.join')}</button>` : '';
  const pricingCards = pr => pr.plans.map(p => `<div class="card plan ${p.recommended?'hot':''}">
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('plan.'+p.id)}</h3>${p.recommended?`<span class="tag" style="background:var(--teal);color:var(--onp)">${t('plan.recommended')}</span>`:''}</div>
    <p class="mut small" style="margin:0">${t('plan.'+p.id+'.d')}</p>
    ${priceBlock(p, pr)}
    ${loFor(pr, p.id, cycle) ? `<div class="small up" style="font-weight:700;color:var(--teal)">${t('lo.card', {m: pr.launch.months, a: PS.money(PS.launchPrice(pr, p.monthly), pr.currency)})}</div>` : ''}
    <ul class="small feats">${planFeatures(p).map(([f, ok]) => `<li class="${ok?'':'no'}"><span aria-hidden="true">${ok?'✓':'✕'}</span> ${esc(f)}${ok?'':` <span class="sr">(${t('plan.notIncl')})</span>`}</li>`).join('')}</ul>
    ${joinBtn(p)}
    <button class="btn ${p.recommended && !PS.shopItem(PS.payCfg, p.id, cycle) ?'p':''}" data-buy="${p.id}">${t('plan.trialBtn', {n: pr.trialDays})}</button>
    <div class="tiny mut" style="text-align:center">${t('plan.trialNote', {n: pr.trialDays})}</div>
  </div>`).join('');

  /* "new company" discount: Pro monthly at a lower price for recently founded companies */
  /* launch offer: places left for the first customers */
  PS.launchSpots = 0;
  PS.loadLaunch = async () => { try{ PS.launchSpots = await PS.api.launchLeft(); }catch{ PS.launchSpots = 0; } };
  PS.launchCode = () => PS.shopifyOn(PS.payCfg) && PS.codeOk(PS.payCfg.shopify.code) ? PS.payCfg.shopify.code : '';   // applied by Shopify
  const launchOk = pr => PS.launchOn(pr) && PS.launchSpots > 0 && (!PS.shopifyOn(PS.payCfg) || !!PS.launchCode());
  const loFor = (pr, plan, cyc) => cyc === 'monthly' && launchOk(pr) && PS.launchFor(pr, plan);
  /* everyone sees the same number: it is read again every minute while the page is open */
  PS.watchSpots = pr => { clearInterval(PS.spotTimer); if (!launchOk(pr)) return;
    PS.spotTimer = setInterval(async () => { const box = document.querySelector('.lospots'); if (!box) return clearInterval(PS.spotTimer); if (document.hidden) return;
      const old = PS.launchSpots; let n; try{ n = await PS.api.launchLeft(); }catch{ return; } if (n === old) return; PS.launchSpots = n; if (n <= 0) return PS.render();
      box.textContent = t('lo.left', {n}); const bar = document.querySelector('.lobanner .bar i'); if (bar) bar.style.width = Math.max(4, (1 - n / Math.max(1, pr.launch.limit)) * 100).toFixed(0) + '%'; }, PS.spotEvery || 60000); };
  const launchBanner = pr => launchOk(pr) ? `<div class="card lobanner row" style="margin-top:18px;justify-content:space-between">
      <div style="flex:1;min-width:260px"><span class="tag">🎉 ${t('lo.tag')} · ${esc(PS.launchPlans(pr))}</span><h3 style="margin:8px 0 4px">${t('lo.h', {n: pr.launch.limit, p: pr.launch.pct, m: pr.launch.months})}</h3>
        <p class="small mut" style="margin:0">${t('lo.p', {m: pr.launch.months, pl: PS.launchPlans(pr)})}</p></div>
      <div style="text-align:end"><div class="lospots">${t('lo.left', {n: PS.launchSpots})}</div>
        <div class="bar" style="width:180px;margin:6px 0 0 auto"><i style="width:${Math.max(4, (1 - PS.launchSpots / Math.max(1, pr.launch.limit)) * 100).toFixed(0)}%;background:var(--teal)"></i></div></div></div>` : '';
  const startupBanner = pr => { const p = pr.plans.find(x => x.id === pr.startup.plan) || pr.plans[pr.plans.length - 1];
    return `<div class="card stbanner row" style="margin-top:18px;justify-content:space-between">
      <div style="flex:1;min-width:260px"><span class="tag">🚀 ${t('su.tag')}</span><h3 style="margin:8px 0 4px">${t('su.discH', {p: t('plan.' + p.id)})}</h3>
        <p class="small mut" style="margin:0">${t('su.discP', {n: pr.startup.maxMonths})}</p></div>
      <div style="text-align:end"><div class="was"><s>${PS.money(p.monthly, pr.currency)}</s></div><div class="price" style="font-size:34px;font-weight:800">${PS.money(pr.startup.monthly, pr.currency)}<span class="small mut" style="font-weight:400"> ${t('plan.perMonth')}</span></div>
        <button class="btn p" data-startup style="margin-top:8px">${t('su.discBtn')}</button></div></div>`; };

  /* values used in the FAQ answers (always the current admin prices) */
  const faqVars = pr => {
    const P = id => pr.plans.find(p => p.id === id) || pr.plans[0], m = v => PS.money(v, pr.currency);
    return { n: pr.trialDays, b: m(PS.yearPrice(P('basic'))), b12: m(P('basic').monthly * 12), g: m(PS.yearPrice(P('growth'))), g12: m(P('growth').monthly * 12),
      p: m(Math.round(PS.yearPrice(P('pro')) / 12 * 100) / 100), pm: m(P('pro').monthly), s: PS.lang === 'tr' ? '%' + PS.maxSave(pr) : PS.maxSave(pr) + (PS.lang === 'fr' ? ' %' : '%') };
  };

  /* contact form: messages go to the admin panel ("Requests") */
  PS.requestForm = (pre = {}) => `<form class="card reqf" novalidate>${pre.title ? `<h3>${esc(pre.title)}</h3><p class="small mut">${esc(pre.sub || '')}</p>` : ''}
      <div class="grid g2" style="gap:0 14px">
        <div><label for="rqName">${t('co.name')}</label><input id="rqName" name="name" required maxlength="120" autocomplete="name" value="${esc(pre.name || '')}"></div>
        <div><label for="rqEmail">${t('co.email')}</label><input id="rqEmail" name="email" type="email" required maxlength="200" autocomplete="email" value="${esc(pre.email || '')}"></div>
      </div>
      <label for="rqSub">${t('req.subject')}</label><input id="rqSub" name="subject" maxlength="200">
      <label for="rqMsg">${t('req.msg')}</label><textarea id="rqMsg" name="message" rows="5" required maxlength="4000"></textarea>
      <button class="btn p" type="submit" style="margin-top:12px">${t('req.send')}</button>
      <div class="err" role="alert"></div></form>`;
  PS.bindRequestForm = el => el.querySelectorAll('.reqf').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()])), err = f.querySelector('.err'); err.textContent = '';
    if (!d.name || !d.message) return err.textContent = t('err.fill');
    if (!/^\S+@\S+\.\S+$/.test(d.email)) return err.textContent = t('err.email');
    const b = f.querySelector('button[type=submit]'); b.disabled = true;
    try{ await PS.api.sendRequest(d); f.querySelector('#rqMsg').value = ''; f.querySelector('#rqSub').value = ''; PS.toast(t('req.sent')); }
    catch(x){ err.textContent = errText(x.code); }
    b.disabled = false;
  }));

  /* ---------------- HOME ---------------- */
  PS.views.home = async () => {
    if (PS.api.signedIn() && !PS.pendingSec){ const me = await PS.api.me().catch(() => null); if (PS.accActive(me)) return PS.go('app'); }
    const [pr] = await Promise.all([PS.getPricing(), PS.loadContact(), PS.loadLaunch(), PS.api.getPayment().then(p => { PS.payCfg = p; }).catch(() => {})]);
    PS.shopPricing(pr, PS.payCfg); PS.watchSpots(pr);
    PS.currency = pr.currency;
    const demoRows = [[t('home.you'),1500,'me'],[t('home.rival',{x:'A'}),1640,''],[t('home.rival',{x:'B'}),1890,''],[t('home.rival',{x:'C'}),1420,'low'],[t('home.rival',{x:'D'}),1760,'']];
    const max = Math.max(...demoRows.map(r => r[1])), minV = Math.min(...demoRows.map(r => r[1])) * 0.97;
    const feats = ['f1','f2','f3','f4','f5','f6','f7'];
    const sectors = ['s1','s2','s3','s4','s5','s6'];
    const GALLERY = ['cosmetics','shoes','fashion','warehouse','products','team','phone'];
    root().innerHTML = header() + `
    <main>
    <section class="hero"><div class="wrap">
      <div>
        <h1>${t('home.h1')}</h1>
        <p class="lead">${t('home.lead')}</p>
        <div class="row"><button class="btn p" data-sec="pricing">${t('home.cta', {n: pr.trialDays})}</button><button class="btn" data-sec="features">${t('home.more')}</button></div>
        <p class="tiny mut" style="margin-top:12px">${t('home.note3', {n: pr.trialDays})}</p>
      </div>
      <div class="pic">${PS.isDark() ? `<canvas class="core" data-core aria-hidden="true"></canvas>` : `<img src="img/hero.jpg" alt="${t('img.hero')}">`}</div>
    </div></section>

    <section class="band"><div class="wrap split">
      <div>
        <h2>${t('home.probH')}</h2>
        <p>${t('home.probP')}</p>
        <p class="mut">${t('home.probP2')}</p>
      </div>
      <div class="card">
        <div class="row" style="justify-content:space-between"><strong>${t('home.sample')}</strong><span class="tiny mut">${t('home.sampleNote')}</span></div>
        <div class="cmp" style="margin-top:14px">${demoRows.map(([n,v,c]) => `<div class="r ${c}"><span>${esc(n)}</span><div class="bar"><i style="width:${(18 + (v - minV) / (max - minV) * 82).toFixed(1)}%"></i></div><strong class="n" style="text-align:end">${PS.money(v,'$')}</strong></div>`).join('')}</div>
        <p class="small" style="margin:14px 0 0">${t('home.sampleRes')}</p>
      </div>
    </div></section>

    <section class="band p" id="features"><div class="wrap">
      <div class="sec-h"><h2>${t('home.featH')}</h2><p class="mut">${t('home.featP')}</p></div>
      <div class="split" style="align-items:start">
        <div class="grid g2" style="gap:14px">${feats.map(f => `<div class="card"><h3>${t('feat.'+f)}</h3><p class="small mut" style="margin:0">${t('feat.'+f+'.d')}</p></div>`).join('')}</div>
        <div class="photo"><img src="img/products.jpg" alt="${t('img.products')}"></div>
      </div>
    </div></section>

    <section class="band t" id="smart"><div class="wrap split">
      <div>
        <h2>${t('home.smartH')}</h2>
        <p>${t('home.smartP')}</p>
        <p class="mut small">${t('home.smartNote')}</p>
      </div>
      <div class="card" aria-label="${t('sp.example')}">
        <div class="tiny mut" style="margin-bottom:8px">${t('sp.example')}</div>
        <div class="sum"><span>${t('sp.cost')}</span><strong>${PS.money(80, '$')}</strong></div>
        <div class="sum"><span>${t('sp.margin')}</span><strong>25%</strong></div>
        <div class="sum"><span>${t('sp.comps')}</span><strong>${PS.money(100, '$')} – ${PS.money(115, '$')}</strong></div>
        <div class="tiny mut" style="margin-top:14px">${t('sp.suggested')}</div>
        <div class="big" style="color:#e9d6b8">${PS.money(110, '$')}</div>
        <p class="small mut" style="margin:8px 0 0">${t('sp.exampleP')}</p>
      </div>
    </div></section>

    <section class="band"><div class="wrap split">
      <div class="photo"><img src="img/team.jpg" alt="${t('img.team')}"></div>
      <div>
        <h2>${t('home.aiH')}</h2>
        <p>${t('home.aiP')}</p>
        <div class="card small" style="margin-top:14px">
          <div class="msg u" style="margin-inline-start:auto;margin-bottom:8px">${t('home.aiQ')}</div>
          <div class="msg a">${t('home.aiA')}</div>
        </div>
      </div>
    </div></section>

    <section class="band p"><div class="wrap">
      <div class="sec-h"><h2>${t('home.whoH')}</h2></div>
      <div class="grid g3" style="gap:12px">${sectors.map(s => `<div class="card"><strong>${t('sector.'+s)}</strong></div>`).join('')}</div>
      <div class="sec-h" style="margin-top:44px"><h2>${t('home.howH')}</h2></div>
      <div class="steps">${['h1','h2','h3','h4'].map(h => `<div><strong>${t('how.'+h)}</strong><p class="small mut">${t('how.'+h+'.d')}</p></div>`).join('')}</div>
    </div></section>

    <section class="band" id="gallery"><div class="wrap">
      <div class="row" style="justify-content:space-between;align-items:flex-end;margin-bottom:20px">
        <div class="sec-h" style="margin:0"><h2>${t('gal.h')}</h2><p class="mut" style="margin:0">${t('gal.p')}</p></div>
        <div class="row" style="gap:8px"><button class="ico" id="galPrev" aria-label="${t('gal.prev')}">‹</button><button class="ico" id="galNext" aria-label="${t('gal.next')}">›</button></div>
      </div>
      <div class="gal" id="gal" tabindex="0" aria-label="${t('gal.h')}">${GALLERY.map(g => `<figure><img src="img/${g}.jpg" alt="${t('gal.'+g)}" loading="lazy"><figcaption>${t('gal.'+g)}</figcaption></figure>`).join('')}</div>
    </div></section>

    <section class="band p" id="pricing"><div class="wrap">
      <div class="row" style="justify-content:space-between;align-items:flex-end;margin-bottom:24px">
        <div class="sec-h" style="margin:0"><h2>${t('home.priceH')}</h2><p class="mut" style="margin:0">${t('home.priceP')}</p></div>
        <div class="cycle" role="group" aria-label="${t('cycle')}">
          <button data-cyc="monthly" class="${cycle==='monthly'?'on':''}">${t('cycle.monthly')}</button>
          <button data-cyc="yearly" class="${cycle==='yearly'?'on':''}">${t('cycle.yearlySave', {n: PS.maxSave(pr)})}</button>
        </div>
      </div>
      <div class="notice" style="margin:0 0 18px;font-weight:600">${t('home.trialBanner', {n: pr.trialDays})}</div>
      <div class="grid g3" id="planGrid">${pricingCards(pr)}</div>
      ${launchBanner(pr)}${pr.startup.enabled ? startupBanner(pr) : ''}
    </div></section>

    <section class="band" id="startup"><div class="wrap">
      <div class="sec-h"><span class="tag">🚀 ${t('su.tag')}</span><h2 style="margin-top:10px">${t('su.h')}</h2><p class="mut">${t('su.p')}</p></div>
      <div class="grid g3">${['t1','t2','t3','t4','t5','t6'].map((k, i) => `<div class="card feat"><div class="num">${i + 1}</div><div><strong>${t('su.' + k)}</strong><p class="small mut" style="margin:4px 0 0">${t('su.' + k + '.d')}</p></div></div>`).join('')}</div>
      <div class="card row" style="margin-top:20px;justify-content:space-between">
        <div style="flex:1;min-width:260px"><strong>${t('su.appH')}</strong><p class="small mut" style="margin:4px 0 0">${t('su.appP')}</p></div>
        ${pr.startup.enabled ? `<button class="btn p" data-startup>${t('su.cta', {a: PS.money(pr.startup.monthly, pr.currency)})}</button>` : ''}
      </div>
    </div></section>

    <section class="band t" id="global"><div class="wrap split">
      <div>
        <h2>${t('home.globalH')}</h2>
        <p>${t('home.globalP')}</p>
        <div class="steps" style="margin:18px 0">${['g2','g3','g4'].map(g => `<div><strong>${t('glob.'+g)}</strong><p class="small mut" style="margin:0">${t('glob.'+g+'.d')}</p></div>`).join('')}</div>
        <p class="small mut">${t('home.legal')}</p>
      </div>
      <div class="mapimg"><img src="img/global.jpg" alt="${t('img.global')}"></div>
    </div></section>

    <section class="band"><div class="wrap">
      <h2>${t('home.faqH')}</h2>
      <p class="mut" style="margin-top:-6px">${t('faq.p')}</p>
      <div class="faq">${Array.from({length: 12}, (_, i) => 'q' + (i + 1)).map(q => `<details class="card"><summary>${t('faq.'+q)}</summary><div class="mut">${t('faq.'+q+'.a', faqVars(pr)).split('\n').map(x => `<p>${x}</p>`).join('')}</div></details>`).join('')}</div>
    </div></section>

    <section class="band p" id="contact"><div class="wrap split" style="align-items:start">
      <div><h2>${t('req.h')}</h2><p class="mut">${t('req.p')}</p></div>
      ${PS.requestForm()}
    </div></section>
    </main>` + footer();

    const el = root();
    bindCommon(el); el.querySelectorAll('[data-core]').forEach(c => PS.hud.core(c));
    PS.bindRequestForm(el);
    el.querySelectorAll('[data-cyc]').forEach(b => b.addEventListener('click', () => { cycle = b.dataset.cyc; PS.ls.set('cycle', cycle); PS.render(); }));
    el.querySelectorAll('[data-join]').forEach(b => b.addEventListener('click', () => { pickedPlan = b.dataset.join; PS.ls.set('pendingPlan', { ...(PS.ls.get('pendingPlan') || {}), plan: pickedPlan, cycle }); PS.go('member'); }));
    el.querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => { pickedPlan = b.dataset.buy; PS.pickedPlan = true; PS.startupMode = false; PS.go('checkout'); }));
    const gal = el.querySelector('#gal');
    const step = d => gal.scrollBy({left: d * gal.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    el.querySelector('#galPrev').addEventListener('click', () => step(document.dir === 'rtl' ? 1 : -1));
    el.querySelector('#galNext').addEventListener('click', () => step(document.dir === 'rtl' ? -1 : 1));
    gal.addEventListener('keydown', e => { if (e.key === 'ArrowLeft'){ e.preventDefault(); step(-1); } if (e.key === 'ArrowRight'){ e.preventDefault(); step(1); } });

    if (PS.pendingSec){ const s = PS.pendingSec; PS.pendingSec = null; setTimeout(() => document.getElementById(s)?.scrollIntoView(), 50); }
  };

  /* -------- pricing suggestion engine (shared with app) -------- */
  /* Smart Pricing: never below the price that keeps the target margin. match = cheapest competitor at/above the floor, exactly;
     under = 1% below it (at least 1 cent); premium = median competitor; no usable competitor = floor rounded up to a tidy number */
  const niceStep = p => p < 20 ? 0.5 : p < 100 ? 1 : p < 1000 ? 5 : p < 10000 ? 10 : 50;
  PS.roundNice = p => Math.ceil(p / niceStep(p) - 1e-9) * niceStep(p);
  const upC = x => Math.ceil(x * 100 - 1e-6) / 100, downC = x => Math.floor(x * 100 + 1e-6) / 100;
  PS.suggest = (cost, margin, comps, strategy='match') => {
    if (!(cost > 0) || !(margin >= 0) || margin >= 95) return null;
    const floor = cost / (1 - margin/100), floorC = upC(floor);
    const sorted = comps.filter(x => x > 0).sort((a,b) => a-b);
    let price, why;
    if (!sorted.length){ price = PS.roundNice(floor); why = 'nocomp'; }
    else {
      const ok = sorted.filter(x => x >= floor);
      if (!ok.length){ price = PS.roundNice(floor); why = 'below'; }
      else if (strategy === 'premium'){ const med = sorted[Math.floor(sorted.length/2)]; price = Math.max(med, floorC); why = 'premium'; }
      else if (strategy === 'under'){ let u = downC(ok[0] * 0.99); if (u >= ok[0]) u = downC(ok[0] - 0.01); price = Math.max(u, floorC); why = 'under'; }
      else { price = ok[0]; why = ok[0] === sorted[0] ? 'lowest' : 'match'; }
    }
    price = Math.round(price * 100) / 100;
    return { price, floor, margin: (price - cost) / price * 100, why };
  };

  /* ---------------- CHECKOUT (buy = sign up + start the free trial) ---------------- */
  const errText = code => t({ exists: 'err.exists', login: 'err.login', suspended: 'err.suspended', pass: 'err.pass', confirm: 'err.confirm',
    payments_not_configured: 'err.payNotReady', already_subscribed: 'err.already', capacity_full: 'err.capacity', too_many: 'err.tooMany', startup_invalid: 'co.stErrDate', transfer_off: 'err.transferOff', notadmin: 'err.notAdmin', paddle_load: 'pd.load', paddle: 'pd.load', email: 'err.email', fill: 'err.fill', network: 'err.network', code_invalid: 'x.e.code_invalid', code_monthly: 'x.e.code_monthly', live_only: 'x.e.live_only', shopify_cycle: 's.noYear', shopify_manage: 's.manage', invite_invalid: 'x.e.invite_invalid', invite_other_email: 'x.e.invite_other_email', has_subscription: 'x.e.has_subscription', already_member: 'x.e.already_member', subscription_required: 'x.e.subscription_required' }[code] || 'err.try');

  const COUNTRIES = ['TR','AZ','DE','NL','GB','US','FR','ES','IT','AT','BE','CH','SE','RU','AE','SA','QA','KZ','UZ','CA','AU','OTHER'];
  const cName = c => c === 'OTHER' ? t('pay.other') : (() => { try{ return new Intl.DisplayNames([PS.locale()], { type: 'region' }).of(c); }catch{ return c; } })();
  /* with Shopify the price is the one of the product in the store, and the store's own discounts apply */
  const shopSummary = (pr, p, cyc, usedTrial) => { const it = PS.shopItem(PS.payCfg, p.id, cyc), m = v => PS.money(v, ({ USD: '$', EUR: '€', GBP: '£', TRY: 'TL' })[it.cur] || it.cur), trial = !usedTrial && pr.trialDays > 0;
    return `<div class="sum"><span>${t('plan.' + p.id)}</span><strong>${m(it.price)} ${t(cyc === 'yearly' ? 'plan.perYear' : 'plan.perMonth')}</strong></div>${trial ? `<div class="sum down"><span>${t('co.trialLine', { n: pr.trialDays })}</span><span>${m(0)}</span></div>` : ''}${loFor(pr, p.id, cyc) ? `<div class="small" style="font-weight:700;color:var(--teal)">${t('lo.card', {m: pr.launch.months, a: m(PS.launchPrice(pr, it.price))})}</div>` : ''}
      <div class="sum" style="font-weight:800;font-size:20px;border-top:1px solid var(--line);margin-top:6px;padding-top:10px"><span>${t('co.today')}</span><span>${m(trial ? 0 : it.price)}</span></div><p class="tiny mut" style="margin:6px 0 0">${t(trial ? 's.sumTrial' : 's.sumNow', { d: PS.date(Date.now() + pr.trialDays * 864e5) })}</p>`; };
  const orderSummary = (pr, planId, cyc, usedTrial, st, country) => {
    const p = pr.plans.find(x => x.id === planId) || pr.plans[0];
    if (PS.shopifyOn(PS.payCfg) && curMethod(PS.payCfg) !== 'transfer'){ if (PS.shopItem(PS.payCfg, p.id, cyc)) return shopSummary(pr, p, cyc, usedTrial); return `<p class="small">${t('s.noYear')}</p>`; }
    const full = p.monthly * 12, y0 = PS.yearPrice(p);
    const stOn = st && cyc === 'monthly' && p.id === (pr.startup.plan || 'pro') && pr.startup.enabled;
    const mo0 = stOn ? +pr.startup.monthly : p.monthly;
    // with Paddle only one discount applies (startup > launch > country), and only those set up in Paddle
    const pdl = PS.paddleActive(PS.payCfg), pdd = (pdl && PS.payCfg.paddle.discounts) || {};
    const lo0 = !stOn && loFor(pr, p.id, cyc) && (!pdl || !!pdd.launch);
    const trOn = PS.countryOn(pr, country) && (!pdl || (!stOn && !lo0 && !!pdd.country)), mo = trOn ? PS.countryPrice(pr, mo0) : mo0, y = trOn ? PS.countryPrice(pr, y0) : y0;
    const trLine = base => trOn ? `<div class="sum down"><span>${t('ct.sum', {p: pr.country.pct, c: cName(pr.country.code)})}</span><span>−${PS.money(Math.round((base - PS.countryPrice(pr, base)) * 100) / 100, pr.currency)}</span></div>` : '';
    const loOn = lo0, lo = loOn ? PS.launchPrice(pr, mo) : mo;
    const charge = cyc === 'yearly' ? y : lo;
    const trial = !usedTrial && pr.trialDays > 0;
    const first = PS.date(Date.now() + (trial ? pr.trialDays * 864e5 : 0));
    return (cyc === 'yearly'
      ? `<div class="sum"><span>${t('plan.'+p.id)} · 12 × ${PS.money(p.monthly, pr.currency)}</span><span>${PS.money(full, pr.currency)}</span></div>
         ${full > y0 ? `<div class="sum down"><span>${t('co.disc', {n: PS.savePct(p)})}</span><span>−${PS.money(Math.round((full - y0) * 100) / 100, pr.currency)}</span></div>` : ''}
         ${trLine(y0)}
         <div class="sum"><span>${trial ? t('co.afterTrial') : t('co.price')}</span><strong>${PS.money(y, pr.currency)} ${t('plan.perYear')}</strong></div>`
      : `<div class="sum"><span>${t('plan.'+p.id)}</span><span>${PS.money(p.monthly, pr.currency)} ${t('plan.perMonth')}</span></div>
         ${stOn ? `<div class="sum down"><span>🚀 ${t('su.tag')}</span><span>−${PS.money(Math.round((p.monthly - mo0) * 100) / 100, pr.currency)}</span></div>` : ''}
         ${trLine(mo0)}
         <div class="sum"><span>${trial ? t('co.afterTrial') : t('co.price')}</span><strong>${PS.money(mo, pr.currency)} ${t('plan.perMonth')}</strong></div>
         ${loOn ? `<div class="sum down"><span>🎉 ${t('lo.sum', {p: pr.launch.pct, m: pr.launch.months})}</span><strong>${PS.money(lo, pr.currency)} ${t('plan.perMonth')}</strong></div>` : ''}`)
      + (trial ? `<div class="sum down"><span>${t('co.trialLine', {n: pr.trialDays})}</span><span>${PS.money(0, pr.currency)}</span></div>` : '')
      + `<div class="sum" style="font-weight:800;font-size:20px;border-top:1px solid var(--line);margin-top:6px;padding-top:10px"><span>${t('co.today')}</span><span>${PS.money(trial ? 0 : charge, pr.currency)}</span></div>
         ${trial ? `<div class="tiny mut">${t('co.firstCharge', {d: first, a: PS.money(charge, pr.currency)})}</div>` : ''}
         ${loOn ? `<div class="tiny mut" style="margin-top:4px">${t('lo.after', {m: pr.launch.months, a: PS.money(mo, pr.currency)})}</div>` : ''}
         ${cyc === 'monthly' && !stOn && mo * 12 > y ? `<div class="tiny mut" style="margin-top:4px">${t('co.saveHint', {n: PS.money(Math.round((mo * 12 - y) * 100) / 100, pr.currency)})}</div>` : ''}`;
  };
  const methodPick = (pay, cur) => (pay.transfer && pay.iban && pay.card !== false) ? `<fieldset class="pm"><legend class="small" style="font-weight:700">${t('pay.method')}</legend>
      <label class="row" style="gap:8px;font-weight:400"><input type="radio" name="method" value="card" ${cur !== 'transfer' ? 'checked' : ''} style="width:18px;min-height:18px"> ${t('pay.mCard')}</label>
      <label class="row" style="gap:8px;font-weight:400"><input type="radio" name="method" value="transfer" ${cur === 'transfer' ? 'checked' : ''} style="width:18px;min-height:18px"> ${t('pay.mTransfer')}</label></fieldset>` : '';
  const curMethod = pay => (pay.transfer && pay.iban && (pay.card === false || PS.ls.get('payMethod') === 'transfer')) ? 'transfer' : 'card';
  PS.transferBox = (pay, a, amount, cur) => `<div class="card tbox"><h3 style="margin-top:0">🏦 ${t('pay.tH')}</h3>
      <dl class="kv">
        ${pay.holder ? `<dt>${t('adm.po.holder')}</dt><dd>${esc(pay.holder)}</dd>` : ''}
        ${pay.bank ? `<dt>${t('adm.po.bankName')}</dt><dd>${esc(pay.bank)}</dd>` : ''}
        <dt>IBAN</dt><dd><code>${esc(pay.iban)}</code> <button type="button" class="btn sm" data-copy="${esc(pay.iban.replace(/\s/g, ''))}">${t('pay.copy')}</button></dd>
        ${amount != null ? `<dt>${t('pay.tAmount')}</dt><dd><strong>${PS.money(amount, cur)}</strong></dd>` : ''}
        <dt>${t('pay.tRef')}</dt><dd><code>${esc(PS.payRef(a))}</code> <button type="button" class="btn sm" data-copy="${esc(PS.payRef(a))}">${t('pay.copy')}</button></dd>
      </dl>
      <p class="tiny mut" style="margin:8px 0 0">${t('pay.tInfo')}${pay.note ? ' ' + esc(pay.note) : ''}</p></div>`;
  const bindCopy = el => el.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => { try{ await navigator.clipboard.writeText(b.dataset.copy); PS.toast(t('pay.copied')); }catch{ PS.toast(b.dataset.copy); } }));

  const steps = n => `<ol class="costeps" aria-label="${t('pay.stepsL')}">${['pay.s1', 'pay.s2', 'pay.s3'].map((k, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}" ${i + 1 === n ? 'aria-current="step"' : ''}><span>${i + 1 < n ? '✓' : i + 1}</span>${t(k)}</li>`).join('')}</ol>`;

  PS.views.checkout = async () => {
    const [pr, pay] = await Promise.all([PS.getPricing(), PS.api.getPayment().catch(() => ({ ...PS.DEFAULT_PAYMENT })), PS.loadContact(), PS.loadLaunch()]);
    PS.currency = pr.currency; PS.payCfg = pay; PS.shopPricing(pr, pay);
    const me = PS.api.signedIn() ? await PS.api.me().catch(() => null) : null;
    if (me && ['trial', 'active'].includes(me.status) && !(me.status === 'trial' && me.trialEnds && me.trialEnds < Date.now())) return PS.go('app');
    const cont = !!me; // already has an account: only the payment step is left
    if (cont && me.status === 'pending' && me.payMethod === 'transfer') return PS.go('transfer');
    const stApp = cont ? !!(me.startup && ['pending', 'approved'].includes(me.startup.status)) : false;
    const stNew = !cont && !!PS.startupMode && pr.startup.enabled;   // applying for the startup discount now
    if (stNew || stApp){ pickedPlan = pr.startup.plan || 'pro'; cycle = 'monthly'; }
    const today = new Date().toISOString().slice(0, 10);
    const minDay = (() => { const d = new Date(); d.setMonth(d.getMonth() - (+pr.startup.maxMonths || 24)); return d.toISOString().slice(0, 10); })();
    const pending = PS.ls.get('pendingPlan');
    if (cont && !PS.pickedPlan) { pickedPlan = me.plan || pending?.plan || pickedPlan; cycle = me.cycle || cycle; }
    const usedTrial = cont && !!me.trialEnds;
    if (!pr.plans.find(p => p.id === pickedPlan)) pickedPlan = pr.plans[0]?.id;
    if (PS.shop.monthlyOnly()) cycle = 'monthly';
    const live = PS.api.live;
    root().innerHTML = header() + `<main class="narrow" style="max-width:900px">
      ${live ? '' : steps(1)}
      <h1 style="font-size:36px">${cont ? t('co.contH') : t('co.h')}</h1>
      ${cont ? `<p class="mut">${t('co.contP', {e: esc(me.email)})}</p>` : ''}
      ${live ? '' : `<div class="notice">${t('co.test')}</div>`}
      <form id="coForm" class="split" style="align-items:start" novalidate>
        <div>
          ${stNew ? `<div class="notice">🚀 <strong>${t('su.tag')}</strong> · ${t('co.stNote', {p: t('plan.' + pickedPlan), a: PS.money(pr.startup.monthly, pr.currency)})}</div>` : ''}
          <label for="coPlan">${t('co.plan')}</label>
          <select id="coPlan" name="plan" ${stNew ? 'disabled' : ''}>${pr.plans.map(p => `<option value="${p.id}" ${p.id===pickedPlan?'selected':''}>${t('plan.'+p.id)} — ${PS.money(p.monthly, pr.currency)} ${t('plan.perMonth')}</option>`).join('')}</select>
          <label>${t('cycle')}</label>
          <div class="cycle" role="group"><button type="button" data-cyc="monthly" class="${cycle==='monthly'?'on':''}">${t('cycle.monthly')}</button>${stNew || PS.shop.monthlyOnly() ? '' : `<button type="button" data-cyc="yearly" class="${cycle==='yearly'?'on':''}">${t('cycle.yearlySave', {n: PS.maxSave(pr)})}</button>`}</div>
          ${stNew ? `<input type="hidden" name="plan" value="${esc(pickedPlan)}">
          <fieldset class="card stbox"><legend>🚀 ${t('co.stH')}</legend>
            <p class="tiny mut" style="margin:0">${t('co.stP', {n: pr.startup.maxMonths})}</p>
            <label for="coFounded">${t('co.stFounded')}</label><input id="coFounded" name="founded" type="date" min="${minDay}" max="${today}" required>
            <label for="coReg">${t('co.stReg')}</label><input id="coReg" name="regNo" maxlength="40" required autocomplete="off">
            <label for="coProof">${t('co.stProof')} <span class="mut" style="font-weight:400">(${t('co.optional')})</span></label><input id="coProof" name="proofUrl" type="url" placeholder="https://" maxlength="300">
            <label class="row" style="font-weight:400;gap:8px;align-items:flex-start"><input type="checkbox" name="stDecl" id="coDecl" style="width:20px;min-height:20px;flex:none"> <span>${t('co.stDecl')}</span></label>
            <button type="button" class="btn sm" id="coNoSt">${t('co.stCancel')}</button>
          </fieldset>` : ''}
          <label for="coCountry">${t('co.country')}</label><select id="coCountry" name="country" autocomplete="country">${(() => { const g = me?.country || PS.ls.get('country') || PS.guessCountry(), sel = COUNTRIES.includes(g) ? g : 'OTHER'; return COUNTRIES.map(c => `<option value="${c}" ${c === sel ? 'selected' : ''}>${cName(c)}</option>`).join(''); })()}</select>
          ${PS.countryOn(pr, pr.country?.code) ? `<p class="tiny mut" style="margin:2px 0 0">${t('ct.note', {p: pr.country.pct, c: cName(pr.country.code)})}</p>` : ''}
          ${cont ? '' : `
          <label for="coName">${t('co.name')}</label><input id="coName" name="name" required autocomplete="name">
          <label for="coCompany">${t('co.company')}</label><input id="coCompany" name="company" required maxlength="80" autocomplete="organization">
          <label for="coSite">${t('co.site')} <span class="mut" style="font-weight:400">(${t('co.optional')})</span></label><input id="coSite" name="site" type="text" inputmode="url" maxlength="200" placeholder="www.magazam.com" autocomplete="url">
          <label for="coSector">${t('co.sector')}</label>
          <select id="coSector" name="sector">${PS.SECTORS.map(s => `<option value="${s}">${t('sector.'+s)}</option>`).join('')}</select>
          <label for="coEmail">${t('co.email')}</label><input id="coEmail" name="email" type="email" required autocomplete="email">
          <label for="coPass">${t('co.pass')}</label><input id="coPass" name="password" type="password" minlength="8" required autocomplete="new-password">
          <label class="row" style="font-weight:400;gap:8px"><input type="checkbox" id="coRem" name="remember" ${PS.remember() ? 'checked' : ''} style="width:20px;min-height:20px;flex:none"> <span>${t('li.remember')}</span></label>
          <label class="row" style="font-weight:400;gap:8px;align-items:flex-start"><input type="checkbox" id="coTerms" name="terms" required style="width:20px;min-height:20px;flex:none"> <span>${t('co.accept', {terms: `<a href="terms.html" target="_blank">${t('foot.terms')}</a>`, privacy: `<a href="privacy.html" target="_blank">${t('foot.privacy')}</a>`})}</span></label>`}
        </div>
        <div class="card" style="position:sticky;top:80px">
          <h3>${t('co.summary')}</h3>
          <div id="coSum"></div>
          ${stNew || stApp || PS.shopifyOn(pay) ? '' : `<label for="coCode">${t('x.code')} <span class="mut" style="font-weight:400">(${t('co.optional')})</span></label><div class="row" style="flex-wrap:nowrap;gap:8px"><input id="coCode" name="code" maxlength="30" autocomplete="off" style="text-transform:uppercase"><button class="btn sm" type="button" id="coApply">${t('bill.apply')}</button></div><div class="tiny" id="coCodeMsg" role="status"></div>`}
          ${methodPick(pay, curMethod(pay))}
          <div class="notice ${live ? '' : 'w'} small">${PS.shopifyOn(pay) ? t('s.coNote') : !live ? t('co.payTest') : PS.paddleActive(pay) ? t('co.payLive') : t('s.coTrial')}</div>
          <button class="btn p" style="width:100%" type="submit" id="coPay">${live ? (usedTrial ? t('co.payNow') : t('co.pay')) : t('co.toPay')} →</button>
          <div class="err" id="coErr" role="alert"></div>
          <p class="tiny mut" style="margin:6px 0 0">${t('co.terms')}</p>
        </div>
      </form>
      ${cont ? `<p class="small" style="margin-top:20px"><button class="btn sm" id="coOut">${t('app.logout')}</button></p>` : `<p class="small" style="margin-top:20px">${t('co.have')} <button class="btn sm" id="toLogin">${t('nav.login')}</button></p>`}
    </main>` + footer();
    const el = root();
    bindCommon(el);
    const sum = () => { el.querySelector('#coSum').innerHTML = orderSummary(pr, el.querySelector('#coPlan').value, cycle, usedTrial, stNew || stApp, el.querySelector('#coCountry')?.value); };
    el.querySelector('#coCountry')?.addEventListener('change', e => { PS.ls.set('country', e.target.value); sum(); });
    el.querySelector('#coNoSt')?.addEventListener('click', () => { PS.startupMode = false; pickedPlan = pr.startup.plan || 'pro'; PS.render(); });
    el.querySelectorAll('input[name=method]').forEach(r => r.addEventListener('change', () => PS.ls.set('payMethod', r.value)));
    el.querySelectorAll('[data-cyc]').forEach(b => b.addEventListener('click', () => {
      cycle = b.dataset.cyc; PS.ls.set('cycle', cycle);
      el.querySelectorAll('[data-cyc]').forEach(x => x.classList.toggle('on', x === b)); sum();
    }));
    el.querySelector('#coPlan').addEventListener('change', e => { pickedPlan = e.target.value; sum(); });
    el.querySelector('#toLogin')?.addEventListener('click', () => PS.go('login'));
    el.querySelector('#coOut')?.addEventListener('click', async () => { await PS.api.logout(); PS.render(); });
    sum();
    /* discount code: checked by the server now, and again when the subscription is made */
    const checkCode = async () => {
      const inp = el.querySelector('#coCode'), msg = el.querySelector('#coCodeMsg'), v = inp?.value.trim(); if (!v){ if (msg) msg.textContent = ''; return true; }
      if (cycle !== 'monthly'){ msg.textContent = t('x.e.code_monthly'); msg.className = 'tiny up'; return false; }
      const c = await PS.api.checkCode(v).catch(() => null);
      msg.textContent = c ? t('x.codeOk', { p: PS.num(c.pct, c.pct % 1 ? 1 : 0), m: c.months }) : t('x.e.code_invalid'); msg.className = 'tiny ' + (c ? 'down' : 'up'); return !!c; };
    el.querySelector('#coApply')?.addEventListener('click', checkCode);
    el.querySelector('#coForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (stNew) f.plan = pickedPlan;
      const method = f.method === 'transfer' ? 'transfer' : curMethod(pay);
      PS.ls.set('payMethod', method);
      const err = el.querySelector('#coErr'); err.textContent = '';
      if (stNew){
        if (!PS.startupOk(f.founded, pr)) return err.textContent = t('co.stErrDate', {n: pr.startup.maxMonths});
        if ((f.regNo || '').trim().length < 3) return err.textContent = t('co.stErrReg');
        if (f.proofUrl && !/^https:\/\//.test(f.proofUrl)) return err.textContent = t('co.stErrUrl');
        if (!f.stDecl) return err.textContent = t('co.stErrDecl');
      }
      if (!cont){
        if (!f.name.trim()) return err.textContent = t('err.fill');
        if (!(f.company || '').trim()) return err.textContent = t('err.company');
        // the website link is optional: a usable address is kept, anything else is simply left out (never blocks the sign-up)
        { let u = String(f.site || '').trim(); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
          try{ const x = new URL(u); f.site = /^https?:$/.test(x.protocol) && /\.[a-z]{2,}$/i.test(x.hostname) ? x.href : ''; }catch{ f.site = ''; } }
        if (!/^\S+@\S+\.\S+$/.test(f.email)) return err.textContent = t('err.email');
        if ((f.password||'').length < 8) return err.textContent = t('err.pass8');
        if (!f.terms) return err.textContent = t('err.terms');
      }
      if (!cont && PS.api.capacityOk && !(await PS.api.capacityOk().catch(() => true))) return err.textContent = t('err.capacity');
      if (!(await checkCode())) return el.querySelector('#coCode').focus();
      const btn = el.querySelector('#coPay'); btn.disabled = true; btn.textContent = t('co.processing');
      const reset = () => { btn.disabled = false; btn.textContent = (live ? (usedTrial ? t('co.payNow') : t('co.pay')) : t('co.toPay')) + ' →'; };
      try{
        if (!cont){
          PS.setRemember(f.remember === 'on'); f.remember === 'on' ? PS.ls.set('lastEmail', String(f.email || '').trim()) : PS.ls.del('lastEmail');
          const r = await PS.api.signup({ ...f, plan: f.plan, cycle, startup: stNew ? { founded: f.founded, regNo: f.regNo.trim(), proofUrl: f.proofUrl || '' } : null });
          PS.startupMode = false;
          if (r.confirm){
            el.querySelector('main').innerHTML = `<div class="card lockpage"><h1 style="font-size:30px">${t('co.mailH')}</h1><p>${t('co.mailP', {e: esc(f.email)})}</p><button class="btn p" id="toLogin2">${t('nav.login')}</button></div>`;
            el.querySelector('#toLogin2').addEventListener('click', () => PS.go('login'));
            return;
          }
        }
        PS.ls.set('country', f.country || ''); PS.ls.set('pendingPlan', { plan: f.plan, cycle, country: f.country || '', code: (f.code || '').trim() });
        if (!live) return PS.go('pay'); // test mode: our own payment page (no real charge)
        const r = await PS.api.startTrial(f.plan, cycle, { method, country: f.country || '', code: (f.code || '').trim() });
        if (r.redirect) return; // going to Stripe's secure payment page
        if (r.paddle){ if (r.completed){ PS.toast(t('co.done')); return PS.go('welcome'); } reset(); return err.textContent = t('pd.closed'); }
        if (r.transfer && r.pending) return PS.go('transfer');
        PS.toast(t('co.done'));
        PS.go('welcome');
      }catch(x){ if (!x.code) console.error(x); err.textContent = errText(x.code); reset(); }
    });
  };

  /* ---------------- MEMBERSHIP: 1. e-mail + password are saved, 2. the chosen plan is paid on Shopify ---------------- */
  PS.views.member = async () => {
    const [pr] = await Promise.all([PS.getPricing(), PS.api.getPayment().then(p => { PS.payCfg = p; }).catch(() => {}), PS.loadContact(), PS.loadLaunch()]);
    PS.currency = pr.currency; PS.shopPricing(pr, PS.payCfg); if (!PS.shopifyOn(PS.payCfg)) return PS.go('checkout');
    const me = PS.api.signedIn() ? await PS.api.me().catch(() => null) : null;
    if (me && (me.status === 'active' || me.comp)) return PS.go('app');
    const pend = PS.ls.get('pendingPlan') || {}, ok = x => pr.plans.some(p => p.id === x);
    let plan = [pend.plan, me?.plan, pickedPlan].find(ok) || pr.plans[0].id; const cyc = pend.cycle === 'yearly' && !PS.shop.monthlyOnly() ? 'yearly' : 'monthly';
    const P = () => pr.plans.find(p => p.id === plan), price = () => { const o = offerOf(P(), cyc, pr); return `<div class="sum"><span>${t('plan.' + plan)}</span><strong>${o.price} ${t(cyc === 'yearly' ? 'plan.perYear' : 'plan.perMonth')}</strong></div>${o.lo ? `<div class="small" style="font-weight:700;color:var(--teal)">${o.lo}</div>` : ''}`; };
    root().innerHTML = header() + `<main class="narrow"><h1>${t(me ? 'mb.h2' : 'mb.h')}</h1>${me ? '' : `<p class="mut">${t('mb.p')}</p>`}
      <form class="card" id="mbForm" novalidate>
        ${me ? `<p style="margin-top:0"><strong style="color:var(--good,var(--teal))">✓</strong> ${t('mb.saved', { e: `<strong dir="ltr">${esc(me.email)}</strong>` })}</p>` : ''}
        <label for="mbPlan">${t('co.plan')}</label><select id="mbPlan" name="plan">${pr.plans.map(p => `<option value="${p.id}" ${p.id === plan ? 'selected' : ''}>${t('plan.' + p.id)}</option>`).join('')}</select>
        <div id="mbSum" style="margin:14px 0"></div>
        ${me ? '<div id="mbPay"></div>' : `
        <label for="mbEmail">${t('co.email')}</label><input id="mbEmail" name="email" type="email" required autocomplete="email" maxlength="200">
        <label for="mbPass">${t('co.pass')}</label><input id="mbPass" name="password" type="password" minlength="8" required autocomplete="new-password">
        <label class="row" style="font-weight:400;gap:8px;align-items:flex-start;margin-top:14px"><input type="checkbox" name="terms" style="width:20px;min-height:20px;flex:none"> <span>${t('co.accept', {terms: `<a href="terms.html" target="_blank">${t('foot.terms')}</a>`, privacy: `<a href="privacy.html" target="_blank">${t('foot.privacy')}</a>`})}</span></label>
        <div class="err" id="mbErr" role="alert"></div><button class="btn p" type="submit" style="width:100%">${t('mb.go')} →</button>`}
      </form>
      <p class="small row" style="margin-top:18px">${me ? `<button class="btn sm" id="mbOut">${t('app.logout')}</button>` : `${t('co.have')} <button class="btn sm" id="mbLogin">${t('nav.login')}</button>`}${pr.trialDays > 0 && !me?.trialEnds ? ` <button class="btn sm" id="mbTrial">${t('mb.trial', { n: pr.trialDays })}</button>` : ''}</p></main>` + footer();
    const el = root(); bindCommon(el);
    const draw = () => { PS.ls.set('pendingPlan', { ...pend, plan, cycle: cyc }); el.querySelector('#mbSum').innerHTML = price(); const box = el.querySelector('#mbPay'); if (!box) return; const o = offerOf(P(), cyc, pr);
      box.innerHTML = o.url ? `<a class="btn p" style="width:100%" id="mbGo" href="${esc(o.url)}" target="_blank" rel="noopener">${t('mb.pay')} · ${o.now} ↗</a><p class="small" style="margin-top:12px"><strong>${t('mb.same')}</strong></p>${PS.api.live ? `<p class="small mut">${t('mb.wait')}</p>` : ''}` : `<div class="notice">${t('mb.soon')}</div>`;
      };
    // paid with another address: the order number links it
    if (me){ el.querySelector('#mbForm').insertAdjacentHTML('afterend', `<div style="margin-top:16px">${PS.shop.box({ ...me, plan, cycle: cyc }, pr, true)}</div>`); PS.shop.bind(el, me); }
    el.querySelector('#mbPlan').addEventListener('change', e => { plan = e.target.value; draw(); }); draw();
    el.querySelector('#mbLogin')?.addEventListener('click', () => PS.go('login'));
    el.querySelector('#mbOut')?.addEventListener('click', async () => { await PS.api.logout(); PS.render(); });
    el.querySelector('#mbTrial')?.addEventListener('click', () => { PS.pickedPlan = pickedPlan = plan; cycle = cyc; PS.go('checkout'); });
    // the account opens by itself once Shopify has reported the payment
    if (me && PS.api.live){ clearInterval(PS.memberTimer); PS.memberTimer = setInterval(async () => { if (!document.getElementById('mbPay')) return clearInterval(PS.memberTimer); if (document.hidden) return;
      const a = await PS.api.me().catch(() => null); if (a?.status === 'active'){ clearInterval(PS.memberTimer); PS.ls.del('pendingPlan'); PS.go('welcome'); } }, 6000); }
    el.querySelector('#mbForm').addEventListener('submit', async e => { e.preventDefault(); if (me) return;
      const f = Object.fromEntries(new FormData(e.target)), err = el.querySelector('#mbErr'), b = e.target.querySelector('button[type=submit]'), mail = f.email.trim(); err.textContent = '';
      if (!/^\S+@\S+\.\S+$/.test(mail)) return err.textContent = t('err.email');
      if (f.password.length < 8) return err.textContent = t('err.pass8');
      if (!f.terms) return err.textContent = t('err.terms');
      b.disabled = true; const nm = mail.split('@')[0];
      try{ try{ await PS.api.signup({ email: mail, password: f.password, name: nm, company: nm, site: '', sector: 's1', plan, cycle: cyc, startup: null }); }
        catch(x){ if (x.code !== 'exists') throw x; await PS.api.login(mail, f.password).catch(() => { throw x; }); }   // came back later: same address and password
        PS.ls.set('lastEmail', mail); PS.ls.set('pendingPlan', { plan, cycle: cyc }); PS.render(); }
      catch(x){ if (!x.code) console.error(x); err.textContent = errText(x.code); b.disabled = false; } });
  };

  /* ---------------- PAYMENT PAGE (test mode: no payment provider connected, nothing is charged or stored) ---------------- */
  const luhn = n => { let s = 0, d = false; for (let i = n.length - 1; i >= 0; i--){ let x = +n[i]; if (d){ x *= 2; if (x > 9) x -= 9; } s += x; d = !d; } return n.length >= 13 && s % 10 === 0; };
  const brand = n => /^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'American Express' : /^9792/.test(n) ? 'Troy' : '';
  PS.views.pay = async () => {
    if (PS.api.live) return PS.go('checkout'); // live: Stripe's own payment page is used
    const [pr, pay] = await Promise.all([PS.getPricing(), PS.api.getPayment(), PS.loadContact(), PS.loadLaunch()]);
    const me = PS.api.signedIn() ? await PS.api.me().catch(() => null) : null;
    if (!me) return PS.go('checkout');
    if (['trial', 'active'].includes(me.status) && !(me.status === 'trial' && me.trialEnds < Date.now())) return PS.go('app');
    PS.currency = pr.currency;
    const pend = PS.ls.get('pendingPlan') || {};
    const planId = pr.plans.find(p => p.id === pend.plan) ? pend.plan : (me.plan || pr.plans[0].id);
    const cyc = pend.cycle || me.cycle || 'monthly';
    const usedTrial = !!me.trialEnds;
    const trial = !usedTrial && pr.trialDays > 0;
    const stOn = !!(me.startup && ['pending', 'approved'].includes(me.startup.status));
    const P = pr.plans.find(p => p.id === planId) || pr.plans[0], due = PS.accountPrice(pr, { ...me, country: pend.country ?? me.country, code: pend.code }, P, cyc);
    const method = curMethod(pay);
    if (PS.shopifyOn(pay) && method !== 'transfer'){ PS.payCfg = pay;
      root().innerHTML = header() + `<main class="narrow" style="max-width:900px">${steps(2)}<h1 style="font-size:36px">${t('pay.h')}</h1><div class="notice w small">${t('pay.testNote')}</div><div class="card"><h3>${t('co.summary')}</h3>${orderSummary(pr, planId, cyc, usedTrial, stOn)}<p class="small">${t('s.coNote')}</p>${methodPick(pay, 'card')}<div class="row" style="margin-top:12px"><button class="btn p" id="pyS">${trial ? t('pay.btnTrial') : t('s.pay')}</button><button class="btn" id="pyBack">← ${t('pay.change')}</button></div><div class="err" id="pyErr" role="alert"></div></div></main>` + footer();
      const el = root(); bindCommon(el); el.querySelector('#pyBack').addEventListener('click', () => PS.go('checkout')); el.querySelectorAll('input[name=method]').forEach(r => r.addEventListener('change', () => { PS.ls.set('payMethod', r.value); PS.render(); }));
      el.querySelector('#pyS').addEventListener('click', async () => { try{ await PS.api.startTrial(planId, cyc, { method: 'shopify', country: pend.country ?? me.country }); PS.ls.del('pendingPlan'); PS.go('welcome'); }catch(x){ el.querySelector('#pyErr').textContent = errText(x.code); } });
      return;
    }
    const payee = pay.payee ? t('pay.payeeName', {n: esc(pay.payee)}) : t('pay.payee');
    if (method === 'transfer'){
      root().innerHTML = header() + `<main class="narrow" style="max-width:900px">${steps(2)}<h1 style="font-size:36px">${t('pay.h')}</h1>
        <div class="split" style="align-items:start">${PS.transferBox(pay, me, due, pr.currency)}
          <div class="card" style="position:sticky;top:80px"><h3>${t('co.summary')}</h3><div>${orderSummary(pr, planId, cyc, usedTrial, stOn, pend.country ?? me.country)}</div>
            ${methodPick(pay, 'transfer')}
            <button class="btn p" style="width:100%;margin-top:12px" id="pyT">${trial ? t('pay.tBtnTrial') : t('pay.tBtn')}</button>
            <div class="err" id="pyErr" role="alert"></div><p class="tiny mut" style="margin:8px 0 0">${payee}</p>
            <button class="btn sm" type="button" id="pyBack" style="margin-top:8px">← ${t('pay.change')}</button></div></div></main>` + footer();
      const el = root(); bindCommon(el); bindCopy(el);
      el.querySelectorAll('input[name=method]').forEach(r => r.addEventListener('change', () => { PS.ls.set('payMethod', r.value); PS.render(); }));
      el.querySelector('#pyBack').addEventListener('click', () => PS.go('checkout'));
      el.querySelector('#pyT').addEventListener('click', async e => {
        const b = e.currentTarget; b.disabled = true;
        try{ const r = await PS.api.startTrial(planId, cyc, { method: 'transfer', country: pend.country ?? me.country, code: pend.code }); PS.ls.del('pendingPlan'); PS.go(r.pending ? 'transfer' : 'welcome'); }
        catch(x){ el.querySelector('#pyErr').textContent = errText(x.code); b.disabled = false; }
      });
      return;
    }
    root().innerHTML = header() + `<main class="narrow" style="max-width:900px">
      ${steps(2)}
      <h1 style="font-size:36px">${t('pay.h')}</h1>
      <div class="notice w small">${t('pay.testNote')}</div>
      <form id="payForm" class="split" style="align-items:start" novalidate autocomplete="off">
        <div class="card">
          <div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('pay.card')}</h3><span class="tiny mut">🔒 ${t('pay.secure')}</span></div>
          <label for="pyName">${t('pay.name')}</label><input id="pyName" name="n" autocomplete="cc-name" required>
          <label for="pyNum">${t('pay.number')} <span class="tiny mut" id="pyBrand" aria-live="polite"></span></label>
          <input id="pyNum" name="c" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" maxlength="23" required>
          <div class="grid g2" style="gap:12px">
            <div><label for="pyExp">${t('pay.exp')}</label><input id="pyExp" name="e" inputmode="numeric" autocomplete="cc-exp" placeholder="${t('pay.expPh')}" maxlength="5" required></div>
            <div><label for="pyCvc">${t('pay.cvc')}</label><input id="pyCvc" name="v" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4" required></div>
          </div>
          <label for="pyCountry">${t('pay.country')}</label>
          <select id="pyCountry" name="k">${['TR','DE','GB','US','FR','ES','IT','NL','AE','SA','RU','AZ','OTHER'].map(c => `<option value="${c}" ${c === (pend.country ?? me.country) ? 'selected' : ''}>${c === 'OTHER' ? t('pay.other') : (() => { try{ return new Intl.DisplayNames([PS.locale()], {type: 'region'}).of(c); }catch{ return c; } })()}</option>`).join('')}</select>
          <p class="tiny mut" style="margin:12px 0 0">${trial ? t('pay.trialInfo', {n: pr.trialDays}) : t('pay.chargeInfo')}</p>
        </div>
        <div class="card" style="position:sticky;top:80px">
          <h3>${t('co.summary')}</h3>
          <div>${orderSummary(pr, planId, cyc, usedTrial, stOn, pend.country ?? me.country)}</div>
          ${methodPick(pay, 'card')}
          <button class="btn p" style="width:100%;margin-top:12px" type="submit" id="pyBtn">${trial ? t('pay.btnTrial') : t('pay.btn')}</button>
          <div class="err" id="pyErr" role="alert"></div>
          <p class="tiny mut" style="margin:8px 0 0">${payee}</p>
          <button class="btn sm" type="button" id="pyBack" style="margin-top:8px">← ${t('pay.change')}</button>
        </div>
      </form>
    </main>` + footer();
    const el = root();
    bindCommon(el);
    const num = el.querySelector('#pyNum'), exp = el.querySelector('#pyExp'), cvc = el.querySelector('#pyCvc');
    num.addEventListener('input', () => { const d = num.value.replace(/\D/g, '').slice(0, 19); num.value = d.replace(/(\d{4})(?=\d)/g, '$1 '); el.querySelector('#pyBrand').textContent = brand(d); });
    exp.addEventListener('input', () => { const d = exp.value.replace(/\D/g, '').slice(0, 4); exp.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; });
    cvc.addEventListener('input', () => { cvc.value = cvc.value.replace(/\D/g, '').slice(0, 4); });
    el.querySelector('#pyBack').addEventListener('click', () => PS.go('checkout'));
    el.querySelectorAll('input[name=method]').forEach(r => r.addEventListener('change', () => { PS.ls.set('payMethod', r.value); PS.render(); }));
    el.querySelector('#payForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, err = el.querySelector('#pyErr'); err.textContent = '';
      const d = num.value.replace(/\D/g, ''), [mm, yy] = exp.value.split('/').map(Number);
      const expEnd = new Date(2000 + (yy || 0), mm || 0, 1).getTime();
      if (!f.n.value.trim()) return err.textContent = t('pay.errName');
      if (!luhn(d)) return err.textContent = t('pay.errNum');
      if (!(mm >= 1 && mm <= 12) || expEnd <= Date.now()) return err.textContent = t('pay.errExp');
      if (!/^\d{3,4}$/.test(cvc.value)) return err.textContent = t('pay.errCvc');
      f.reset(); // card details are never kept, saved or sent anywhere
      const btn = el.querySelector('#pyBtn'); btn.disabled = true; btn.textContent = t('co.processing');
      try{
        await new Promise(r => setTimeout(r, 900));
        await PS.api.startTrial(planId, cyc, { method: 'card', country: pend.country ?? me.country, code: pend.code });
        PS.ls.del('pendingPlan');
        PS.toast(t(trial ? 'co.done' : 'pay.done'));
        PS.go('welcome');
      }catch(x){ console.error(x); err.textContent = errText(x.code); btn.disabled = false; btn.textContent = trial ? t('pay.btnTrial') : t('pay.btn'); }
    });
  };

  /* ---------------- BANK TRANSFER: waiting for the admin to confirm the money ---------------- */
  PS.views.transfer = async () => {
    const [pr, pay] = await Promise.all([PS.getPricing(), PS.api.getPayment(), PS.loadContact(), PS.loadLaunch()]);
    const me = PS.api.signedIn() ? await PS.api.me().catch(() => null) : null;
    if (!me) return PS.go('login');
    if (PS.accActive(me)) return PS.go('app');
    const P = pr.plans.find(p => p.id === me.plan) || pr.plans[0];
    root().innerHTML = header() + `<main class="narrow" style="max-width:760px">
      <h1 style="font-size:34px">${t('pay.tWaitH')}</h1><p class="mut">${t('pay.tWaitP')}</p>
      ${pay.iban ? PS.transferBox(pay, me, PS.accountPrice(pr, me, P, me.cycle), pr.currency) : ''}
      <p class="small" style="margin-top:18px"><button class="btn sm" id="tOut">${t('app.logout')}</button></p></main>` + footer();
    const el = root(); bindCommon(el); bindCopy(el);
    el.querySelector('#tOut').addEventListener('click', async () => { await PS.api.logout(); PS.go('home'); });
  };

  /* ---------------- LOGIN ---------------- */
  const afterLogin = a => PS.go(a && a.status === 'pending' && a.payMethod === 'transfer' ? 'transfer' : a?.status === 'pending' ? 'member' : !a || ['pending', 'cancelled', 'past_due'].includes(a.status) || (a.status === 'trial' && a.trialEnds < Date.now()) ? 'checkout' : 'app');
  PS.views.login = async () => {
    if (PS.api.signedIn()){ const me = await PS.api.me().catch(() => null); if (PS.accActive(me)) return PS.go('app'); }
    await PS.loadContact();
    root().innerHTML = header() + `<main class="narrow">
      <div class="card">
        <h1 style="font-size:32px">${t('li.h')}</h1>
        <p class="mut">${t('li.p2')}</p>
        <form id="liForm" novalidate>
          <label for="liEmail">${t('co.email')}</label><input id="liEmail" name="email" type="text" inputmode="email" autocomplete="username" required value="${esc(PS.ls.get('lastEmail') || '')}">
          <label for="liPass">${t('co.pass')}</label><input id="liPass" name="password" type="password" autocomplete="current-password" required>
          <label class="row" style="font-weight:400;gap:8px;margin-top:12px"><input type="checkbox" id="liRem" name="remember" ${PS.remember() ? 'checked' : ''} style="width:20px;min-height:20px;flex:none"> <span>${t('li.remember')}</span></label>
          <p class="tiny mut" style="margin:2px 0 0 28px">${t('li.rememberP')}</p>
          <div class="err" id="liErr" role="alert"></div>
          <button class="btn p" style="width:100%;margin-top:8px" type="submit">${t('nav.login')}</button>
          <p class="small mut" style="margin:12px 0 0">${(m => m ? t('li.soon', { e: `<a href="mailto:${esc(m)}">${esc(m)}</a>` }) : t('li.soon').split('. ')[0] + '.')((PS.contact || PS.DEFAULT_CONTACT).email)}</p>
        </form>
        <p class="small" style="margin:18px 0 0">${t('li.no')} <button class="btn sm" data-sec="pricing">${t('nav.start')}</button></p>
      </div></main>` + footer();
    const el = root();
    bindCommon(el);
    el.querySelector('#liForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const err = el.querySelector('#liErr'); err.textContent = '';
      const rem = f.remember === 'on'; PS.setRemember(rem);
      rem ? PS.ls.set('lastEmail', String(f.email || '').trim()) : PS.ls.del('lastEmail');
      const id = String(f.email || '').trim();
      if (id && !id.includes('@')){ // admin user name → admin panel
        try{ await PS.api.adminLogin(id, f.password); rem ? PS.ls.set('lastEmail', id) : PS.ls.del('lastEmail'); PS.saveCred(id, f.password, rem); return PS.go('admin'); }
        catch(x){ return err.textContent = errText(x.code === 'notadmin' ? 'notadmin' : 'login'); } }
      try{ const a = await PS.api.login(f.email, f.password); PS.saveCred(String(f.email).trim(), f.password, rem); afterLogin(a); }
      catch(x){ err.textContent = errText(x.code); }
    });
  };

  /* ---------------- NEW PASSWORD: opened from the "reset password" e-mail ---------------- */
  PS.views.reset = async () => {
    await PS.loadContact();
    if (!PS.recovery || !PS.api.signedIn()) return PS.go('login');
    root().innerHTML = header() + `<main class="narrow"><form class="card" id="rsForm" novalidate><h1 style="font-size:30px">${t('x.newPw')}</h1>
      <label for="rsP">${t('adm.newPw')}</label><input id="rsP" name="pw" type="password" minlength="8" autocomplete="new-password" required>
      <div class="err" role="alert"></div><button class="btn p" type="submit">${t('save')}</button></form></main>` + footer();
    const el = root(); bindCommon(el);
    el.querySelector('#rsForm').addEventListener('submit', async e => { e.preventDefault(); const er = el.querySelector('.err'); er.textContent = '';
      if (e.target.pw.value.length < 8) return er.textContent = t('err.pass8');
      try{ await PS.api.resetPassword(e.target.pw.value); PS.toast(t('saved')); afterLogin(await PS.api.me()); }catch(x){ er.textContent = errText(x.code); } });
  };

  /* ---------------- JOIN: an invitation link to an organisation (#join=TOKEN) ---------------- */
  PS.views.join = async () => {
    const tok = decodeURIComponent((location.hash.split('=')[1] || '').trim());
    await PS.loadContact();
    const [i, me] = await Promise.all([PS.api.inviteInfo(tok).catch(() => null), PS.api.signedIn() ? PS.api.me().catch(() => null) : null]);
    root().innerHTML = header() + `<main class="narrow"><div class="card">${!i ? `<h1 style="font-size:30px">${t('x.j.h')}</h1><p>${t('x.e.invite_invalid')}</p>` : `<h1 style="font-size:30px">${t('x.j.h')}</h1>
      <p>${t('x.j.p', { c: `<strong>${esc(i.company)}</strong>`, r: `<strong>${t('x.role.' + i.role)}</strong>` })}</p><p class="small mut">${esc(i.email)}</p>
      ${me ? (me.myEmail === i.email ? `<button class="btn p" id="jOk">${t('x.j.ok')}</button>` : `<div class="notice w">${t('x.e.invite_other_email')}</div><button class="btn" id="jOut">${t('app.logout')}</button>`)
        : `<form id="jForm" novalidate><label for="jN">${t('co.name')} <span class="mut" style="font-weight:400">(${t('x.j.newOnly')})</span></label><input id="jN" name="name" maxlength="120" autocomplete="name"><label for="jP">${t('co.pass')}</label><input id="jP" name="password" type="password" minlength="8" autocomplete="new-password" required>
          <p class="tiny mut">${t('x.j.terms', { terms: `<a href="terms.html" target="_blank">${t('foot.terms')}</a>`, privacy: `<a href="privacy.html" target="_blank">${t('foot.privacy')}</a>` })}</p>
          <div class="row"><button class="btn p" type="submit" data-k="new">${t('x.j.new')}</button><button class="btn" type="submit" data-k="old">${t('x.j.old')}</button></div></form>`}<div class="err" id="jErr" role="alert"></div>`}</div></main>` + footer();
    const el = root(), er = el.querySelector('#jErr'); bindCommon(el);
    const accept = async () => { await PS.api.acceptInvite(tok); PS.ls.del('tab'); PS.toast(t('x.j.done')); PS.go('app'); };
    el.querySelector('#jOk')?.addEventListener('click', () => accept().catch(x => er.textContent = errText(x.code)));
    el.querySelector('#jOut')?.addEventListener('click', async () => { await PS.api.logout(); PS.render(); });
    el.querySelector('#jForm')?.addEventListener('submit', async e => { e.preventDefault(); er.textContent = '';
      const neu = e.submitter?.dataset.k !== 'old', f = Object.fromEntries(new FormData(e.target));
      if (neu && !f.name.trim()) return er.textContent = t('err.fill'); if (f.password.length < 8) return er.textContent = t('err.pass8');
      try{ neu ? await PS.api.signup({ email: i.email, password: f.password, name: f.name, company: i.company, sector: 's1', plan: 'basic', cycle: 'monthly' }) : await PS.api.login(i.email, f.password); await accept(); }
      catch(x){ er.textContent = errText(x.code); } });
  };

  /* ---------------- WELCOME: the "downloader" after purchase ---------------- */
  PS.views.welcome = async () => {
    await PS.loadContact();
    root().innerHTML = header() + `<main class="narrow"><p class="mut">${t('loading')}</p></main>`;
    let me = PS.api.signedIn() ? await PS.api.me().catch(() => null) : null;
    // after the Stripe page the account becomes active a few seconds later (webhook)
    for (let i = 0; me && me.status === 'pending' && i < 10; i++){ await new Promise(r => setTimeout(r, 2000)); me = await PS.api.me().catch(() => me); }
    if (!me) return PS.go('login');
    if (!['trial', 'active'].includes(me.status)) return PS.go('checkout');
    const pr = await PS.getPricing();
    const ios = isIOS();
    root().innerHTML = header() + `<main class="wrap" style="max-width:1000px;padding-block:40px">
      ${PS.api.live ? '' : steps(3)}
      <span class="ok-badge">✓ ${t('wel.badge')}</span>
      <h1 style="margin-top:14px">${t('wel.h', {c: esc(me.company)})}</h1>
      <p class="lead mut" style="font-size:18px">${me.status === 'trial' ? t('wel.trial', {p: t('plan.' + me.plan), d: PS.date(me.trialEnds), n: pr.trialDays}) : t('wel.active', {p: t('plan.' + me.plan)})}</p>
      <div class="dl">
        <div class="card"><div class="ic">${icoPhone}</div><h3>${t('wel.phoneH')}</h3>
          <p class="small mut">${ios ? t('wel.phoneIos') : t('wel.phoneP')}</p>
          ${ios ? `<ol class="steps-ol small"><li>${t('inst.ios1')}</li><li>${t('inst.ios2')}</li><li>${t('inst.ios3')}</li></ol>` : `<button class="btn p" data-install-phone>${PS.icon.download} ${t('wel.phoneBtn')}</button>`}</div>
        <div class="card"><div class="ic">${PS.icon.download}</div><h3>${t('wel.pcH')}</h3><p class="small mut">${t('wel.pcP')}</p>
          <button class="btn p" data-install>${PS.icon.download} ${t('inst.btnPc')}</button></div>
        <div class="card"><div class="ic">${PS.icon.dash}</div><h3>${t('wel.webH')}</h3><p class="small mut">${t('wel.webP')}</p>
          <button class="btn p" id="goApp">${t('wel.webBtn')} →</button></div>
      </div>
      <div class="card row" style="justify-content:space-between">
        <div style="flex:1;min-width:240px"><h3 style="margin:0 0 4px">${PS.icon.bell.replace('<svg', '<svg width="20" height="20" style="vertical-align:-3px"')} ${t('wel.alarmH')}</h3><p class="small mut" style="margin:0">${t('wel.alarmP')}</p></div>
        <button class="btn" id="wAlarm">${t('push.enable')}</button>
      </div>
      ${me.payMethod === 'transfer' ? `<p class="small" style="margin-top:20px">${t('pay.tWel', {d: PS.date(me.trialEnds || Date.now())})}</p>${PS.transferBox(await PS.api.getPayment(), me, me.amount, me.currency)}` : ''}
      <p class="tiny mut" style="margin-top:18px">${t('wel.stores')}</p>
    </main>` + footer();
    const el = root();
    bindCommon(el);
    el.querySelector('#goApp').addEventListener('click', () => PS.go('app'));
    bindCopy(el);
    el.querySelector('#wAlarm').addEventListener('click', () => PS.enablePush());
  };

  /* phone alarms: ask permission, register this device for push messages */
  PS.enablePush = async () => {
    if (!PS.api.pushReady()){
      PS.modal(`<h3>${t('push.h')}</h3><p>${PS.api.live ? t('push.unsupported') : t('push.preview')}</p>${isIOS() && !PS.installed() ? `<p class="small">${t('push.iosHint')}</p>` : ''}<button class="btn p" data-cancel>${t('ok')}</button>`);
      return false;
    }
    try{
      const perm = await Notification.requestPermission();
      if (perm !== 'granted'){ PS.toast(t('push.denied')); return false; }
      await PS.api.pushSubscribe();
      PS.toast(t('push.on'));
      return true;
    }catch(x){ console.error(x); PS.toast(t('push.err')); return false; }
  };
}
