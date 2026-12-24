/* Demo version only: an invented example company in this browser. Nothing is sent, charged or stored on a server. */
{
  const D = 864e5, H = 36e5, VER = 2, tr = () => PS.lang === 'tr';
  // some viewers have no browser storage: keep the demo in memory then
  try{ localStorage.setItem('ps-t', '1'); localStorage.removeItem('ps-t'); }catch{ const m = new Map(); Object.assign(PS.ls, { get: k => m.has(k) ? JSON.parse(m.get(k)) : null, set: (k, v) => m.set(k, JSON.stringify(v)), del: k => m.delete(k) }); }
  const T = { en: { d: 'Demo', p: 'Example data, invented shops. Nothing is sent or charged.', web: 'Website', app: 'Program', adm: 'Admin panel', re: 'Start over', off: 'Downloads and printing work on the real site, not in this demo.', ai: 'In this demo no AI is connected. Simple questions get a built-in answer, for example: “Where am I more expensive than competitors?”' },
    tr: { d: 'Demo', p: 'Örnek veriler, uydurma mağazalar. Hiçbir şey gönderilmez, ücret alınmaz.', web: 'Web sitesi', app: 'Program', adm: 'Yönetici paneli', re: 'Baştan başlat', off: 'İndirme ve yazdırma gerçek sitede çalışır, bu demoda kapalıdır.', ai: 'Bu demoda yapay zekâ bağlı değil. Basit sorulara hazır yanıt verilir, örneğin: “Hangi ürünlerde rakiplerden pahalıyım?”' } };
  const x = k => (tr() ? T.tr : T.en)[k];
  for (const l in PS.I18N) PS.I18N[l]['gm.noKeyChat'] = PS.I18N[l]['gm.needKey'] = (l === 'tr' ? T.tr : T.en).ai;

  const comps = [['Mavi Mağaza', 'mavi'], ['Yeşil Mağaza', 'yesil'], ['Turuncu Mağaza', 'turuncu'], ['Mor Mağaza', 'mor'], ['Gri Mağaza', 'gri'], ['Kırmızı Mağaza', 'kirmizi']].map(([name, s], i) => ({ id: 'c' + i, name, url: `https://${s}.example.com`, country: 'Türkiye', industry: 'Elektronik', cats: '', notes: '', logo: '' }));
  const items = [['Kablosuz Kulaklık X2', 'Ses', 2499, .52], ['Bluetooth Hoparlör Mini', 'Ses', 1290, .56], ['Akıllı Saat Fit 4', 'Giyilebilir', 3890, .6], ['65W Hızlı Şarj Aleti', 'Aksesuar', 749, .5], ['Mekanik Klavye K87', 'Bilgisayar', 2190, .58], ['Oyuncu Faresi G5', 'Bilgisayar', 990, .55], ['27" Monitör QHD', 'Bilgisayar', 8990, .7], ['Taşınabilir SSD 1 TB', 'Bilgisayar', 3290, .66]];
  // fixed pseudo-random numbers: the demo looks the same for everyone
  const rnd = s => { const v = Math.sin(s * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const seed = async () => {
    const now = Date.now(), hash = '-', nice = v => Math.round(v / 10) * 10 - 1;
    const products = items.map(([name, cat, me, c], i) => {
      const L = comps.filter((_, j) => (i * 2 + j) % 4 !== 3).map(q => q.id), cur = {}, hist = [];
      L.forEach((id, k) => { cur[id] = nice(me * (.93 + rnd(i * 9 + k) * .17)); });
      for (let d = 170; d >= 0; d -= 1){ let moved = d === 170; L.forEach((id, k) => { if (rnd(i * 1000 + d * 7 + k) > (d < 30 ? .93 : .975)){ cur[id] = nice(cur[id] * (.955 + rnd(i + d * 3 + k * 11) * .08)); moved = true; } }); if (moved) hist.push({ t: now - d * D - (i + 1) * 47 * 6e4 - 2 * H, me: d > 60 ? Math.round(me * 1.04 / 10) * 10 : me, c: { ...cur } }); }
      return { id: 'p' + i, name, sku: 'EL-' + (101 + i), brand: 'Örnek Marka', cat, col: i % 3 ? '' : (tr() ? 'Vitrin' : 'Featured'), me, cost: Math.round(me * c), margin: 25, barcode: '', url: '', img: '', desc: '', paused: false, alarm: i === 0 ? { type: 'undercut' } : null,
        links: L.map((cid, k) => ({ cid, url: `${comps.find(q => q.id === cid).url}/${100 + i}`, price: cur[cid], rating: Math.round((3.8 + rnd(i * 5 + k) * 1.1) * 10) / 10, reviews: Math.round(40 + rnd(i + k * 7) * 900) })), hist }; });
    const status = {}; products.forEach((p, i) => p.links.forEach((l, k) => { const e = i === 3 && k === 1 ? ['error', 'HTTP 503'] : i === 5 && k === 2 ? ['mismatch', 'different barcode on the page'] : i === 6 && k === 0 ? ['out', ''] : ['ok', '']; status[p.id + '|' + l.cid] = { status: e[0], error: e[1], source: 'jsonld', price: l.price, cur: 'TRY', ident: {}, checked: now - .4 * H, ok: e[0] === 'error' || e[0] === 'mismatch' ? now - 3 * D : now - .4 * H }; }));
    const mv = products.flatMap(p => PS.stats.moves(p).map(m => ({ ...m, p }))).sort((a, b) => b.t - a.t).slice(0, 7);
    const acc = (id, company, name, plan, status, days, amount, o = {}) => ({ id, email: id + '@example.com', pass: hash, company, name, site: '', sector: 's1', plan, cycle: 'monthly', amount, currency: '$', status, created: now - days * D, trialEnds: now - (days - 7) * D, renews: now + (30 - days % 30) * D, paidOnce: status === 'active', payMethod: 'card', ...o });
    const list = [acc('demo', 'Örnek Elektronik', 'Deniz', 'pro', 'active', 96, 30), acc('selin', 'Örnek Aksesuar', 'Selin', 'growth', 'active', 64, 20), acc('bora', 'Örnek Ev', 'Bora', 'basic', 'active', 41, 10), acc('lara', 'Örnek Moda', 'Lara', 'growth', 'trial', 4, 20, { trialEnds: now + 3 * D, renews: now + 3 * D })];
    const pays = []; list.filter(a => a.status === 'active').forEach(a => { for (let t = a.created + 7 * D, i = 0; t < now; t += 30 * D, i++) pays.push({ id: PS.uid('p'), acc: a.id, company: a.company, plan: a.plan, cycle: 'monthly', amount: a.amount, currency: '$', ts: t, kind: i ? 'renewal' : 'new' }); });
    const put = (k, v) => PS.ls.set('db:' + k, v);
    put('accounts', { list }); put('payments', { list: pays.sort((a, b) => b.ts - a.ts) }); put('members', { list: [{ user: 'u1', acc: 'demo', email: 'ece@example.com', name: 'Ece', role: 'analyst', ts: now - 40 * D }, { user: 'u2', acc: 'demo', email: 'kerem@example.com', name: 'Kerem', role: 'viewer', ts: now - 12 * D }] }); put('invites', { list: [] });
    put('codes', { list: [{ code: 'WELCOME20', pct: 20, months: 3, max: 50, uses: 12, active: true, expires: null }] });
    PS.ls.del('tutSeen:demo');
    put('payment', { ...PS.DEFAULT_PAYMENT, shopify: { enabled: true, products: Object.fromEntries([['basic', 10], ['growth', 20], ['pro', 30]].map(([k, v]) => [k + '_monthly', { url: 'https://magazam.example.com/products/pricescope-' + k, variant: '', price: v, cur: '$', title: 'PriceScope ' + k, plan: 'demo' }])) } });
    put('requests', { list: [{ id: 'r1', ts: now - 5 * H, status: 'open', acc: null, name: 'Selin', email: 'selin@example.com', subject: tr() ? 'Rakip ekleme' : 'Adding competitors', message: tr() ? 'Kaç rakip ekleyebilirim?' : 'How many competitors can I add?' }] });
    put('ws_demo', { v: 1, currency: 'TL', company: 'Örnek Elektronik', competitors: comps, products, status, rules: { anyChange: true, dropPct: 3, push: false, daily: true, aboveAvg: true, unavailable: true }, stores: [], reports: [], rejected: {}, autoPricing: false, tutorialDone: false, lastCheck: now - .4 * H,
      notifications: mv.map((m, i) => ({ id: 'n' + i, ts: m.t, type: 'change', comp: comps.find(c => c.id === m.cid).name, prod: m.p.name, pid: m.p.id, from: m.from, to: m.to, read: i > 2 })) });
    PS.ls.set('demoVer', VER);
  };
  const signIn = () => PS.ls.set('session', 'demo');
  const admin = v => { PS._admin = v; try{ v ? sessionStorage.setItem('pricescope:admin', '1') : sessionStorage.removeItem('pricescope:admin'); }catch{} };
  PS.demoStart = async fresh => {
    if (fresh || PS.ls.get('demoVer') !== VER){ await seed(); if (!PS.ls.get('theme')) PS.ls.set('theme', 'dark'); PS.ls.set('tab', 'dash'); PS.applyTheme(); }
    if (['home', 'app'].includes(PS.route())){ signIn(); admin(false); if (location.hash !== '#app') history.replaceState(null, '', '#app'); }
  };
  // a price check also renews the "last read" times of the sources that work
  const on = PS.onAgent; PS.onAgent = (k, d) => { if (k === 'checked') Object.values(PS.app.ws.status || {}).forEach(s => { s.checked = Date.now(); if (['ok', 'out'].includes(s.status)) s.ok = s.checked; }); on?.(k, d); };
  // switch between the three parts
  const bar = document.createElement('div'); bar.className = 'demobar'; document.body.prepend(bar);
  const go = async to => { if (to === 'web'){ await PS.api.logout(); admin(false); PS.go('home'); } else if (to === 'app'){ signIn(); admin(false); PS.go('app'); } else if (to === 're'){ PS.agentReset(); await PS.demoStart(true); signIn(); admin(false); PS.app.tab = 'dash'; PS.go('app'); } else { admin(true); PS.go('admin'); } window.scrollTo(0, 0); };
  const paint = () => { const r = PS.route(), cur = r === 'app' ? 'app' : r === 'admin' ? 'adm' : 'web'; bar.innerHTML = `<strong>${x('d')}</strong><span>${x('p')}</span><div>${['web', 'app', 'adm', 're'].map(k => `<button type="button" data-d="${k}" ${k === cur ? 'aria-current="page"' : ''}>${x(k)}</button>`).join('')}</div>`; };
  bar.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) go(b.dataset.d); });
  const r0 = PS.render; PS.render = async (...a) => { await r0(...a); paint(); };
  // the demo's frame can't download or print: say so instead of doing nothing
  document.addEventListener('click', e => { if (e.target.closest('#repPdf,#repCsv,#csvOut,#csvProd,[data-install],a[download]')){ e.preventDefault(); e.stopImmediatePropagation(); PS.toast(x('off')); } }, true);
}
