/* PriceScope core: storage, helpers, theme, language, routing */
window.PS = window.PS || {};
{
  const LSP = 'pricescope:';
  const ls = {
    get(k){ try{ return JSON.parse(localStorage.getItem(LSP+k)); }catch{ return null; } },
    set(k,v){ try{ localStorage.setItem(LSP+k, JSON.stringify(v)); }catch{} },
    del(k){ try{ localStorage.removeItem(LSP+k); }catch{} }
  };
  PS.ls = ls;

  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  /* ---------- defaults ---------- */
  /* v2: three plans, each with its own monthly and yearly price, feature flags and a free trial */
  PS.FEATURES = ['smart','reports','ai','api','startup','stores'];
  PS.DEFAULT_PRICING = {
    v: 2,
    currency: '$',
    trialDays: 3,
    plans: [
      { id:'basic',  monthly:10, yearly:99.99, products:50,    competitors:3,   freq:'daily',  features:{ smart:false, reports:false, ai:false, api:false, startup:false, stores:true }, extras:[] },
      { id:'growth', monthly:20, yearly:219.99, products:500,   competitors:10,  freq:'hourly', features:{ smart:true,  reports:true,  ai:false, api:false, startup:true, stores:true }, extras:[], recommended:true },
      { id:'pro',    monthly:30, yearly:299.99, products:10000, competitors:999, freq:'15min',  features:{ smart:true,  reports:true,  ai:true,  api:true, startup:true, stores:true }, extras:[] }
    ],
    rev: 5,
    // discount for newly founded companies: Pro monthly at a lower price, with proof of founding date
    startup: { enabled: true, plan: 'pro', monthly: 22.99, maxMonths: 24 },
    // launch offer (only the listed plans): the first {limit} customers pay {pct}% less for their first {months} monthly payments
    launch: { enabled: true, pct: 10, months: 3, limit: 100, plans: ['growth', 'pro'] },
    // customers from one country (Türkiye by default) pay {pct}% less on every payment
    country: { enabled: true, code: 'TR', pct: 2 }
  };
  /* fills in fields added in later versions; rev 3 moves the old 100 / 300 yearly prices to 99.99 / 299.99 */
  PS.normPricing = p => {
    if (!p || !Array.isArray(p.plans) || !p.plans.length) return clone(PS.DEFAULT_PRICING);
    p = clone(p);
    if ((p.rev || 0) < 3){
      const fix = (id, from, to) => { const x = p.plans.find(q => q.id === id); if (x && +x.yearly === from) x.yearly = to; };
      fix('basic', 100, 99.99); fix('pro', 300, 299.99); p.rev = 3;
    }
    if (p.rev < 4){ if (+p.trialDays === 7) p.trialDays = 3; p.rev = 4; }   // rev 4: the free trial is 3 days
    if (p.rev < 5){ if (p.launch && +p.launch.pct === 15) p.launch.pct = 10; p.rev = 5; }   // rev 5: launch offer 10%, Growth and Pro only
    p.startup = { ...PS.DEFAULT_PRICING.startup, ...(p.startup || {}) };
    p.launch = { ...PS.DEFAULT_PRICING.launch, ...(p.launch || {}) };
    p.country = { ...PS.DEFAULT_PRICING.country, ...(p.country || {}) };
    // features added later: company advice for every plan except the lowest one, store connections for all
    p.plans.forEach(q => { q.features = { ...(q.features || {}) };
      if (q.features.startup === undefined) q.features.startup = q.id !== 'basic';
      if (q.features.stores === undefined) q.features.stores = true;
      if (!Array.isArray(q.extras)) q.extras = []; });
    return p;
  };
  /* is a founding date (YYYY-MM-DD) recent enough for the startup discount? */
  PS.startupOk = (founded, pr) => {
    const d = new Date(founded + 'T00:00:00'); if (isNaN(d)) return false;
    const now = new Date(), lim = new Date(now); lim.setMonth(lim.getMonth() - (+pr.startup.maxMonths || 24));
    return d <= now && d >= lim;
  };
  PS.getPricing = () => PS.api.getPricing();
  /* launch offer: who can still get it, and what a payment at time ts costs */
  PS.countryOn = (pr, c) => !!(pr.country && pr.country.enabled !== false && +pr.country.pct > 0 && c && String(c).toUpperCase() === String(pr.country.code || 'TR').toUpperCase());
  PS.countryPrice = (pr, amount) => Math.round(amount * (100 - (+pr.country.pct || 0))) / 100;
  /* the visitor's likely country, for the checkout's default */
  PS.guessCountry = () => {
    try{ if (/Istanbul/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return 'TR'; }catch{}
    const m = /-([A-Z]{2})\b/i.exec(navigator.language || ''); return m ? m[1].toUpperCase() : (PS.lang === 'tr' ? 'TR' : ''); };
  /* Paddle checkout window (merchant of record). The card is entered on Paddle's page; nothing of it reaches PriceScope. */
  let paddleCb = null, paddleReady = null;
  PS.paddleCheckout = r => new Promise((resolve, reject) => {
    const open = () => {
      let done = false;
      paddleCb = ev => {
        if (ev?.name === 'checkout.completed'){ done = true; setTimeout(() => { try{ window.Paddle.Checkout.close(); }catch{} resolve({ completed: true }); }, 1200); }
        else if (ev?.name === 'checkout.closed' && !done) resolve({ completed: false });
      };
      try{
        window.Paddle.Checkout.open({ items: [{ priceId: r.priceId, quantity: 1 }], customer: { email: r.email }, customData: r.customData,
          ...(r.discountId ? { discountId: r.discountId } : {}), settings: { displayMode: 'overlay', locale: PS.lang, allowLogout: false, theme: document.documentElement.dataset.psTheme === 'dark' ? 'dark' : 'light' } });
      }catch(e){ reject(Object.assign(e, { code: 'paddle_load' })); }
    };
    paddleReady = paddleReady || new Promise((ok, bad) => {
      const s = document.createElement('script'); s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
      s.onload = () => { try{ if (r.env !== 'production') window.Paddle.Environment.set('sandbox'); window.Paddle.Initialize({ token: r.token, eventCallback: ev => paddleCb && paddleCb(ev) }); ok(); }catch(e){ bad(e); } };
      s.onerror = () => { paddleReady = null; bad(new Error('paddle load')); };
      document.head.append(s);
    });
    paddleReady.then(open, e => reject(Object.assign(e || new Error('paddle'), { code: 'paddle_load' })));
  });
  /* monthly payment in the admin's Shopify store (Admin → Payment account) */
  PS.shopifyOn = pay => !!(pay?.shopify?.enabled && Object.keys(pay.shopify.products || {}).length);
  PS.curSym = c => ({ USD: '$', EUR: '€', GBP: '£', TRY: 'TL' })[c] || c;
  /* PriceScope's own discounts don't exist in the Shopify store: never promise them there */
  PS.shopPricing = (pr, pay) => { if (PS.shopifyOn(pay)) for (const k of PS.codeOk(pay.shopify.code) ? ['startup', 'country'] : ['startup', 'launch', 'country']) pr[k] = { ...(pr[k] || {}), enabled: false }; return pr; };
  PS.shopItem = (pay, plan, cycle) => PS.shopifyOn(pay) ? pay.shopify.products[plan + '_' + cycle] || null : null;
  PS.paddleActive = pay => !!(pay && !PS.shopifyOn(pay) && pay.paddle && pay.paddle.enabled && pay.paddle.token && pay.paddle.prices);
  PS.launchOn = pr => !!(pr.launch && pr.launch.enabled !== false && +pr.launch.pct > 0 && +pr.launch.months > 0);
  PS.launchFor = (pr, planId) => PS.launchOn(pr) && (pr.launch.plans || []).includes(planId);
  PS.launchPlans = pr => (pr.launch.plans || []).map(x => PS.t('plan.' + x)).join(' + ');
  /* Shopify applies a discount code by itself when the link goes through /discount/CODE?redirect=… */
  PS.codeOk = c => /^[A-Za-z0-9_-]{2,40}$/.test(c || '');
  PS.codeUrl = (url, code) => { if (!PS.codeOk(code)) return url; const u = new URL(url); return u.origin + '/discount/' + code + '?redirect=' + encodeURIComponent(u.pathname + u.search); };
  PS.launchPrice = (pr, amount) => Math.round(amount * (100 - (+pr.launch.pct || 0))) / 100;
  PS.chargeFor = (a, ts = Date.now()) => a.launch && a.cycle === 'monthly' && ts < a.launch.until
    ? Math.round(a.amount * (100 - a.launch.pct)) / 100 : a.amount;
  /* who customers pay, and how (admin panel: Payment account) */
  PS.DEFAULT_PAYMENT = { payee: '', card: true, transfer: false, holder: '', iban: '', bank: '', note: '' };
  PS.payRef = a => 'PS-' + String(a?.id || '').replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase();
  /* "remember me": keep the sign-in on this device (default on) */
  PS.remember = () => ls.get('remember') !== false;
  PS.setRemember = v => ls.set('remember', !!v);
  /* offer the browser's password manager to save the sign-in, so it fills it in next time (only with "remember me") */
  PS.saveCred = (id, password, rem) => { if (!rem || !id || !password) return;
    try{ if (window.PasswordCredential && navigator.credentials?.store) navigator.credentials.store(new PasswordCredential({ id, password, name: id })).catch(() => {}); }catch{} };
  PS.DEFAULT_CONTACT = { email: '', phone: '', whatsapp: '', address: '', hours: '', instagram: '', linkedin: '', x: '' };
  /* yearly price of a plan, and its saving in % against 12 monthly payments */
  PS.yearPrice = p => p.yearly ?? p.monthly * 12;
  PS.savePct = p => p.monthly ? Math.round((1 - PS.yearPrice(p) / (p.monthly * 12)) * 100) : 0;
  PS.maxSave = pr => Math.max(0, ...pr.plans.map(PS.savePct));
  /* products from a store's public catalogue (Shopify /products.json, WooCommerce Store API) */
  PS.parseStore = (platform, origin, j) => {
    const out = [];
    if (platform === 'shopify') for (const p of (j && j.products) || []){ const v = (p.variants || [])[0] || {};
      out.push({ name: String(p.title || ''), sku: String(v.sku || ''), price: +v.price || 0, url: origin + '/products/' + p.handle }); }
    if (platform === 'woocommerce') for (const p of Array.isArray(j) ? j : []){ const m = +(p.prices?.currency_minor_unit ?? 2);
      out.push({ name: String(p.name || '').replace(/<[^>]*>/g, ''), sku: String(p.sku || ''), price: (+p.prices?.price || 0) / Math.pow(10, m), url: String(p.permalink || '') }); }
    return out.filter(x => x.name && isFinite(x.price) && x.price > 0).map(x => ({ ...x, price: Math.round(x.price * 100) / 100, url: /^https?:\/\//i.test(x.url) ? x.url : '' }));
  };
  PS.storePath = platform => platform === 'shopify' ? '/products.json?limit=250' : '/wp-json/wc/store/v1/products?per_page=100';
  /* store types asked at checkout and in the startup advisor */
  PS.SECTORS = Array.from({ length: 26 }, (_, i) => 's' + (i + 1));
  /* people per plan, owner included (the database enforces the same numbers) */
  PS.teamLimit = p => +p?.members || ({ basic: 1, growth: 3 }[p?.id] || 10);
  PS.has = (plan, f) => !!(plan && plan.features && plan.features[f]);

  /* ---------- helpers ---------- */
  PS.uid = (p='') => p + Math.random().toString(36).slice(2,9) + Date.now().toString(36).slice(-4);
  PS.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  PS.locale = () => ({tr:'tr-TR',en:'en-GB',de:'de-DE',fr:'fr-FR',es:'es-ES',it:'it-IT',ru:'ru-RU',ar:'ar-u-nu-latn'}[PS.lang] || 'tr-TR');
  PS.num = (n, d=0) => n == null || isNaN(n) ? '–' : new Intl.NumberFormat(PS.locale(), {minimumFractionDigits:d, maximumFractionDigits:d}).format(n);
  PS.money = (n, cur) => {
    if (n == null || isNaN(n)) return '–';
    const c = cur || PS.currency || '$', v = PS.num(n, n % 1 ? 2 : 0);
    return ['$','€','£'].includes(c) ? (n < 0 ? '−' + c + PS.num(-n, n % 1 ? 2 : 0) : c + v) : v + ' ' + c;
  };
  PS.pct = (n, d=1) => (n > 0 ? '+' : '') + PS.num(n, d) + '%';
  /* PS.tz: the organisation's time zone (Settings); empty = this device's own */
  const tzo = () => PS.tz ? { timeZone: PS.tz } : {};
  PS.date = ts => new Date(ts).toLocaleDateString(PS.locale(), {day:'numeric', month:'short', year:'numeric', ...tzo()});
  PS.dt = (ts, year) => new Date(ts).toLocaleString(PS.locale(), {day:'numeric', month:'short', ...(year ? {year:'numeric'} : {}), hour:'2-digit', minute:'2-digit', ...tzo()});
  PS.hash = async s => {
    try{
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ps-salt:' + s));
      return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join('');
    }catch{
      let h = 5381; for (const c of 'ps-salt:'+s) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return 'x' + (h >>> 0).toString(16);
    }
  };
  PS.toast = msg => {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
    document.body.appendChild(d); setTimeout(() => d.remove(), 2800);
  };
  /* modal: returns Promise resolving to form data or null */
  PS.modal = (html, onMount) => new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = '<div class="card" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(m);
    const close = v => { m.remove(); res(v); };
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-cancel]')) close(null); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') close(null); });
    const f = m.querySelector('form');
    if (f) f.addEventListener('submit', e => { e.preventDefault(); close(Object.fromEntries(new FormData(f))); });
    m.querySelectorAll('[data-ok]').forEach(b => b.addEventListener('click', () => close(true)));
    onMount && onMount(m, close);
    setTimeout(() => (m.querySelector('input,select,textarea,button.p') || m.querySelector('button'))?.focus(), 30);
  });
  PS.confirm = (title, text) => PS.modal(
    `<h3>${PS.esc(title)}</h3><p>${PS.esc(text)}</p><div class="row"><button class="btn p" data-ok>${PS.t('ok')}</button><button class="btn" data-cancel>${PS.t('cancel')}</button></div>`);

  /* ---------- theme ---------- */
  PS.applyTheme = () => {
    const th = ls.get('theme');
    if (th) document.documentElement.dataset.psTheme = th;
    // set inline too, so a host page that forces a colour scheme can't keep the old one
    document.documentElement.style.colorScheme = th || 'light dark';
    { const adm = /^#admin/.test(location.hash), d = document.documentElement.classList; d.toggle('hud', PS.isDark() && !adm); d.toggle('admdark', PS.isDark() && adm); }   // dark mode = command-centre look (hud.css, hud.js)
  };
  PS.isDark = () => {
    const th = document.documentElement.dataset.psTheme;
    if (th === 'dark') return true; if (th === 'light') return false;
    return matchMedia('(prefers-color-scheme: dark)').matches;
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!ls.get('theme')){ PS.applyTheme(); PS.render(); } });
  PS.toggleTheme = () => {
    const next = PS.isDark() ? 'light' : 'dark';
    ls.set('theme', next); PS.applyTheme();
    PS.render();
  };

  PS.applyTheme();

  /* ---------- language (8 languages with flags) ---------- */
  const F = (inner, vb = '0 0 30 20') => `<svg class="flag" viewBox="${vb}" preserveAspectRatio="none" aria-hidden="true">${inner}</svg>`;
  const stripesH = cs => F(cs.map((c, i) => `<rect y="${i * 20 / cs.length}" width="30" height="${20 / cs.length + .1}" fill="${c}"/>`).join(''));
  const stripesV = cs => F(cs.map((c, i) => `<rect x="${i * 10}" width="10.1" height="20" fill="${c}"/>`).join(''));
  PS.FLAGS = {
    tr: F('<rect width="30" height="20" fill="#E30A17"/><circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.25" cy="10" r="4" fill="#E30A17"/><polygon fill="#fff" points="14.60,10.00 16.35,9.38 16.40,7.53 17.52,9.00 19.30,8.47 18.25,10.00 19.30,11.53 17.52,11.00 16.40,12.47 16.35,10.62"/>'),
    en: F('<rect width="60" height="30" fill="#012169"/><path d="M0,0 60,30M60,0 0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 60,30M60,0 0,30" stroke="#C8102E" stroke-width="2"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#C8102E" stroke-width="6"/>', '0 0 60 30'),
    de: stripesH(['#000', '#DD0000', '#FFCE00']),
    fr: stripesV(['#0055A4', '#fff', '#EF4135']),
    es: F('<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>'),
    it: stripesV(['#009246', '#fff', '#CE2B37']),
    ru: stripesH(['#fff', '#0039A6', '#D52B1E']),
    ar: F('<rect width="30" height="20" fill="#fff"/><rect width="30" height="6.67" fill="#00732F"/><rect y="13.33" width="30" height="6.67" fill="#000"/><rect width="8" height="20" fill="#FF0000"/>')
  };
  PS.LANGS = [['tr','Türkçe'],['en','English'],['de','Deutsch'],['fr','Français'],['es','Español'],['it','Italiano'],['ru','Русский'],['ar','العربية']];
  {
    const saved = ls.get('lang');
    const nav = (navigator.language || 'tr').slice(0,2);
    const codes = PS.LANGS.map(l => l[0]);
    PS.lang = codes.includes(saved) ? saved : (codes.includes(nav) ? nav : 'tr');
  }
  PS.t = (k, vars) => {
    const D = PS.I18N || {};
    let s = (D[PS.lang] && D[PS.lang][k]) ?? (D.en && D.en[k]) ?? (D.tr && D.tr[k]) ?? k;
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, v) => vars[v] ?? '');
    // Russian: 1 день, 3 дня, 7 дней
    if (vars && PS.lang === 'ru') s = s.replace(/(\d+) дней/g, (m, d) => d % 100 > 10 && d % 100 < 15 ? m : d % 10 === 1 ? d + ' день' : d % 10 > 1 && d % 10 < 5 ? d + ' дня' : m);
    return s;
  };
  PS.applyLang = () => { document.documentElement.lang = PS.lang; document.documentElement.dir = PS.lang === 'ar' ? 'rtl' : 'ltr'; };
  PS.setLang = l => { PS.lang = l; ls.set('lang', l); PS.applyLang(); PS.render(); };
  PS.applyLang();

  /* ---------- icons ---------- */
  const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  PS.icon = {
    logo: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="14" cy="14" r="10" fill="none" stroke="var(--teal)" stroke-width="3.2"/><path d="M21.5 21.5 29 29" stroke="var(--teal)" stroke-width="3.6" stroke-linecap="round"/><path d="M8.5 17l3.5-4 3 2.5 4-5" fill="none" stroke="var(--claret)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: I('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    dash: I('<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>'),
    box: I('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
    store: I('<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/>'),
    scale: I('<path d="M12 3v18M5 21h14M6 7h12"/><path d="M6 7l-3 7a3 3 0 0 0 6 0zM18 7l-3 7a3 3 0 0 0 6 0z"/>'),
    bulb: I('<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>'),
    bell: I('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
    doc: I('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>'),
    gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    bot: I('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/><path d="M2 14v2M22 14v2"/>'),
    out: I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
    users: I('<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1M16 4a4 4 0 0 1 0 8M22 21v-1a6 6 0 0 0-4-5.6"/>'),
    tag: I('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
    card: I('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>'),
    download: I('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>').replace('<svg','<svg width="18" height="18"'),
    lock: I('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    rocket: I('<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2"/><path d="M9 12a12 12 0 0 1 11-9 12 12 0 0 1-9 11l-2-2z"/><path d="M9 12H5l2-4h5M12 15v4l4-2v-5"/>'),
    refresh: I('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>')
  };

  /* ---------- top bar tools (language menu with flags + theme) ---------- */
  PS.tools = () => {
    const cur = PS.LANGS.find(l => l[0] === PS.lang);
    return `<div class="tools">
    <div class="langdd"><button type="button" id="langBtn" aria-haspopup="listbox" aria-expanded="false" aria-label="${PS.t('language')}: ${cur[1]}">${PS.FLAGS[cur[0]]}<span>${cur[0].toUpperCase()}</span><span aria-hidden="true">▾</span></button>
      <ul class="hide" id="langList" role="listbox" aria-label="${PS.t('language')}">${PS.LANGS.map(([c, n]) => `<li><button type="button" role="option" data-lang="${c}" aria-current="${c === PS.lang}" lang="${c}">${PS.FLAGS[c]}<span>${n}</span></button></li>`).join('')}</ul></div>
    <button class="ico" id="themeBtn" aria-label="${PS.t('theme')}" title="${PS.t('theme')}">${PS.isDark() ? PS.icon.sun : PS.icon.moon}</button>
  </div>`;
  };
  document.addEventListener('click', e => { if (!e.target.closest?.('.langdd')) document.querySelectorAll('#langList').forEach(l => { l.classList.add('hide'); l.previousElementSibling?.setAttribute('aria-expanded', 'false'); }); });
  PS.bindTools = root => {
    const btn = root.querySelector('#langBtn'), list = root.querySelector('#langList');
    if (btn && list){
      const close = () => { list.classList.add('hide'); btn.setAttribute('aria-expanded', 'false'); };
      btn.addEventListener('click', e => { e.stopPropagation(); const open = list.classList.toggle('hide') === false; btn.setAttribute('aria-expanded', String(open)); if (open) list.querySelector('[aria-current=true]')?.focus(); });
      list.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { close(); PS.setLang(b.dataset.lang); }));
      list.addEventListener('keydown', e => { if (e.key === 'Escape'){ close(); btn.focus(); } });
    }
    root.querySelector('#themeBtn')?.addEventListener('click', PS.toggleTheme);
  };

  /* ---------- side menu as a horizontal strip (narrow screens): left / right arrows ---------- */
  PS.sideArrows = root => {
    const side = root.querySelector('.side'); if (!side || side.parentElement.classList.contains('sidewrap')) return;
    const wrap = document.createElement('div'); wrap.className = 'sidewrap';
    side.replaceWith(wrap); wrap.appendChild(side);
    const mk = (dir, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sarr ' + dir; b.setAttribute('aria-label', label); b.textContent = dir === 'l' ? '‹' : '›'; return b; };
    const L = mk('l', PS.t('nav.prev')), Rb = mk('r', PS.t('nav.next'));
    wrap.prepend(L); wrap.append(Rb);
    const rtl = () => getComputedStyle(side).direction === 'rtl';
    const upd = () => {
      const horiz = getComputedStyle(side).flexDirection === 'row' && side.scrollWidth > side.clientWidth + 2;
      const x = Math.abs(side.scrollLeft), max = side.scrollWidth - side.clientWidth;
      wrap.classList.toggle('h', horiz);
      L.disabled = !horiz || x <= 2; Rb.disabled = !horiz || x >= max - 2;
    };
    const step = d => side.scrollBy({ left: d * Math.max(160, side.clientWidth * 0.7) * (rtl() ? -1 : 1), behavior: 'smooth' });
    L.addEventListener('click', () => step(-1)); Rb.addEventListener('click', () => step(1));
    side.addEventListener('scroll', upd, { passive: true });
    new ResizeObserver(upd).observe(side);
    side.querySelector('button.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    upd();
  };

  /* ---------- router ---------- */
  PS.views = {};
  PS.route = () => (location.hash || '#home').slice(1).split('=')[0] || 'home';
  PS.go = name => { if (location.hash !== '#'+name) location.hash = name; else PS.render(); };
  PS.render = async (top) => {
    const r = PS.route();
    const v = PS.views[r] || PS.views.home;
    PS.applyLang(); PS.applyTheme();   // the admin page keeps its own look
    document.body.classList.toggle('adm', r === 'admin');
    await v();
    if (top) window.scrollTo?.(0, 0);
  };

  /* eye button on every password field: show / hide what was typed */
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 4M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.7-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  PS.eyes = (root = document) => root.querySelectorAll('input[type=password]:not([data-eye])').forEach(inp => {
    inp.dataset.eye = '1';
    const w = document.createElement('span'); w.className = 'pwwrap'; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pweye'; b.innerHTML = EYE;
    const lab = () => { const on = inp.type === 'text'; b.setAttribute('aria-label', PS.t(on ? 'pw.hide' : 'pw.show')); b.title = b.getAttribute('aria-label'); b.setAttribute('aria-pressed', on); };
    lab(); w.appendChild(b);
    b.addEventListener('click', () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = show ? EYE_OFF : EYE; lab(); inp.focus(); });
  });
  new MutationObserver(() => PS.eyes()).observe(document.documentElement, { childList: true, subtree: true });
}
