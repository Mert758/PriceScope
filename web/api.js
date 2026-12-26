/* PriceScope data layer.
   live  : Supabase (accounts, workspaces, price history, alarms, payments) — used when config.js is filled in
   db    : shared preview database (Claude artifact)          — test mode
   local : this browser only                                    — test mode */
window.PS = window.PS || {};
{
  const cfg = window.PS_CONFIG || {};
  const LIVE = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase?.createClient);
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const fail = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };
  const DAY = 864e5;

  /* ================= test-mode store (shared preview db or browser storage) ================= */
  let db = null, storeMode = 'local';
  const ls = PS.ls;
  const store = {
    async get(key){ if (db){ const s = await db.doc('ps/'+key).get(); return s.exists ? clone(s.data()) : null; } return ls.get('db:'+key); },
    async set(key, val){ if (db){ await db.doc('ps/'+key).set(clone(val)); return; } ls.set('db:'+key, val); },
    async del(key){ if (db){ await db.doc('ps/'+key).delete(); return; } ls.del('db:'+key); }
  };
  /* simulated billing: when a free trial ends the saved card is charged automatically, then every month / year.
     Bank-transfer customers wait (status pending) until the admin confirms the money. */
  const settle = async list => {
    const now = Date.now(), pays = []; let changed = false;
    for (const a of list){
      if (a.comp || a.status === 'suspended') continue;
      const per = (a.cycle === 'yearly' ? 365 : 30) * DAY;
      if (a.status === 'trial' && a.trialEnds && now > a.trialEnds){
        changed = true;
        if (a.payMethod === 'transfer'){ a.status = 'pending'; continue; }
        a.status = 'active'; a.renews = a.trialEnds;
      }
      if (a.status === 'active' && a.renews && now >= a.renews){
        if (a.payMethod === 'transfer'){ a.status = 'pending'; changed = true; continue; }
        for (let i = 0; i < 36 && now >= a.renews; i++){
          pays.push({ acc: a.id, company: a.company, plan: a.plan, cycle: a.cycle, amount: PS.chargeFor(a, a.renews), currency: a.currency, ts: a.renews, kind: a.paidOnce ? 'renewal' : 'new' });
          a.paidOnce = true; a.renews += per; changed = true;
        }
      }
    }
    if (changed){
      await store.set('accounts', { list });
      if (pays.length){ const l = (await store.get('payments'))?.list || []; for (const p of pays) l.unshift({ id: PS.uid('p'), ...p }); l.sort((x, y) => y.ts - x.ts); await store.set('payments', { list: l.slice(0, 400) }); }
    }
    return list;
  };
  const accounts = async () => settle((await store.get('accounts'))?.list || []);
  const members = async () => (await store.get('members'))?.list || [], invites = async () => (await store.get('invites'))?.list || [];
  const saveAccounts = list => store.set('accounts', { list });
  const payments = async () => (await store.get('payments'))?.list || [];
  const addPayment = async p => { const l = await payments(); l.unshift({ id: PS.uid('p'), ts: Date.now(), ...p }); await store.set('payments', { list: l.slice(0, 400) }); };
  const activeCount = list => list.filter(a => ['trial', 'active'].includes(a.status) && !a.comp).length;
  /* price for an account: the startup discount (Pro monthly) applies while the application is pending or approved */
  PS.accountPrice = (pr, a, p, cycle) => {
    const st = pr.startup || {};
    const base = (st.enabled !== false && p.id === (st.plan || 'pro') && cycle === 'monthly' && a?.startup && ['pending', 'approved'].includes(a.startup.status) && +st.monthly > 0)
      ? +st.monthly : cycle === 'yearly' ? PS.yearPrice(p) : p.monthly;
    return PS.countryOn(pr, a?.country) ? PS.countryPrice(pr, base) : base;
  };
  const trackPeak = async list => {
    const st = (await store.get('admin_stats')) || { peak: 0, peakAt: null }, n = activeCount(list);
    if (n > (st.peak || 0)) await store.set('admin_stats', { peak: n, peakAt: Date.now() });
  };
  const SS = {   // per-browser-session storage (when "remember me" is off)
    get(){ try{ return JSON.parse(sessionStorage.getItem('pricescope:session')); }catch{ return PS._sess ?? null; } },
    set(v){ PS._sess = v; try{ sessionStorage.setItem('pricescope:session', JSON.stringify(v)); }catch{} },
    del(){ PS._sess = null; try{ sessionStorage.removeItem('pricescope:session'); }catch{} }
  };
  const session = {
    get: () => ls.get('session') || SS.get(),
    set: id => { if (PS.remember()){ ls.set('session', id); SS.del(); } else { SS.set(id); ls.del('session'); } },
    clear: () => { ls.del('session'); SS.del(); },
    // the admin stays signed in on this computer when "remember me" is on (like customers)
    admin: () => { try{ return sessionStorage.getItem('pricescope:admin') === '1' || localStorage.getItem('pricescope:admin') === '1'; }catch{ return PS._admin === true; } },
    setAdmin: v => { PS._admin = v; try{ sessionStorage.removeItem('pricescope:admin'); localStorage.removeItem('pricescope:admin');
      if (v) (PS.remember() ? localStorage : sessionStorage).setItem('pricescope:admin', '1'); }catch{} }
  };

  /* admin sign-in (test mode): typed into the normal login form. Only a hash of the password is kept; change both in Admin → Settings. */
  const ADMIN_DEFAULT = { user: 'Admin.123.!!', pass: 'cf5938342c224c70e643cfc55ed3a25a8449753b49415a3aefd92fcb2a27e657' };
  const adminCred = async () => { const a = await store.get('admin').catch(() => null);
    return a && a.pass && a.user && a.user !== 'admin' ? a : { ...ADMIN_DEFAULT }; };
  const local = {
    mode: () => storeMode,
    async init(){
      try{ if (window.claude?.use && !cfg.demo) db = await Promise.race([claude.use('db'), new Promise(r => setTimeout(() => r(null), 9000))]); }catch{ db = null; }
      storeMode = db ? 'db' : 'local';
    },
    signedIn: () => !!session.get(),
    async getPricing(){ const p = await store.get('pricing').catch(() => null); return PS.normPricing(p && p.v === 2 ? p : null); },
    savePricing: p => store.set('pricing', p),
    async launchLeft(){ const pr = await local.getPricing(); return Math.max(0, (+pr.launch.limit || 0) - (await accounts()).filter(a => a.launch).length); },
    async getContact(){ return { ...PS.DEFAULT_CONTACT, ...((await store.get('contact').catch(() => null)) || {}) }; },
    saveContact: c => store.set('contact', c),

    async signup(f){
      const list = await accounts();
      const email = f.email.trim().toLowerCase();
      if (list.find(a => a.email === email)) throw fail('exists');
      const acc = { id: PS.uid('a'), email, pass: await PS.hash(f.password), company: (f.company || '').trim() || f.name.trim(), name: f.name.trim(), site: (f.site || '').trim(), sector: f.sector,
        plan: f.plan, cycle: f.cycle, amount: 0, currency: '$', status: 'pending', created: Date.now(), trialEnds: null, renews: null };
      if (((await store.get('closed').catch(() => null))?.h || []).includes(await PS.hash('closed:' + email))) acc.trialEnds = 1;   // had a trial before closing the old account
      if (f.startup){
        const pr = await local.getPricing();
        if (!PS.startupOk(f.startup.founded, pr) || String(f.startup.regNo || '').trim().length < 3) throw fail('startup_invalid');
        acc.startup = { founded: f.startup.founded, regNo: String(f.startup.regNo).trim().slice(0, 40), proofUrl: /^https:\/\//.test(f.startup.proofUrl || '') ? f.startup.proofUrl.slice(0, 300) : '', status: 'pending', applied: Date.now() };
        acc.plan = pr.startup.plan || 'pro'; acc.cycle = 'monthly';
      }
      list.push(acc); await saveAccounts(list);
      await store.set('ws_' + acc.id, PS.newWorkspace(acc));
      session.set(acc.id);
      return { account: acc };
    },
    /* simulated payment page: starts the free trial (or, after a used trial, a simulated payment) */
    async startTrial(planId, cycle, opts = {}){
      const pr = await local.getPricing(), list = await accounts(), a = list.find(x => x.id === session.get());
      if (!a) throw fail('login');
      const max = +((await store.get('admin_limits'))?.maxCustomers || 0);
      if (max > 0 && !['trial', 'active'].includes(a.status) && activeCount(list) >= max) throw fail('capacity_full');
      const p = pr.plans.find(x => x.id === planId) || pr.plans[0];
      if (opts.country !== undefined) a.country = /^[A-Z]{2}$/.test(String(opts.country)) ? String(opts.country) : '';
      // a startup application only counts for the discounted plan (monthly); choosing another plan withdraws it
      if (a.startup && a.startup.status === 'pending' && !(p.id === (pr.startup.plan || 'pro') && cycle === 'monthly')) delete a.startup;
      const amount = PS.accountPrice(pr, a, p, cycle), now = Date.now();
      Object.assign(a, { plan: p.id, cycle, amount, currency: pr.currency, payMethod: ['transfer', 'shopify'].includes(opts.method) ? opts.method : 'card' });
      // launch offer for the first customers (monthly plans, not together with the startup price)
      if (!a.launch && opts.method !== 'shopify' && PS.launchFor(pr, p.id) && cycle === 'monthly' && !(a.startup && a.startup.status !== 'rejected')
          && list.filter(x => x.launch).length < (+pr.launch.limit || 0)){
        const start = !a.trialEnds && pr.trialDays > 0 ? now + pr.trialDays * DAY : now;
        a.launch = { pct: +pr.launch.pct, months: +pr.launch.months, until: start + pr.launch.months * 30 * DAY - DAY };
      }
      if (opts.code){
        const c = await local.checkCode(opts.code);
        if (!c) throw fail('code_invalid'); if (cycle !== 'monthly' || (a.startup && a.startup.status !== 'rejected')) throw fail('code_monthly');
        const start = !a.trialEnds && pr.trialDays > 0 ? now + pr.trialDays * DAY : now;
        a.launch = { pct: +c.pct, months: +c.months, until: start + c.months * 30 * DAY - DAY, code: c.code };
        const l = await local.listCodes(); l.find(x => x.code === c.code).uses = (l.find(x => x.code === c.code).uses || 0) + 1; await store.set('codes', { list: l });
      }
      if (opts.method === 'transfer'){   // bank transfer: the admin confirms the money and activates the account
        const pay = await local.getPayment();
        if (!pay.transfer || !pay.iban) throw fail('transfer_off');
        const reqs = (await store.get('requests'))?.list || [];
        reqs.unshift({ id: PS.uid('r'), ts: now, status: 'open', acc: a.id, name: a.name || a.company, email: a.email,
          subject: `Havale / bank transfer: ${p.id} ${cycle} ${PS.money(amount, pr.currency)}`, message: `Ref: ${PS.payRef(a)}` });
        await store.set('requests', { list: reqs.slice(0, 500) });
        if (a.trialEnds || !(pr.trialDays > 0)){ await saveAccounts(list); return { ok: true, transfer: true, pending: true }; }
      }
      if (!a.trialEnds && pr.trialDays > 0){
        Object.assign(a, { status: 'trial', trialEnds: now + pr.trialDays * DAY, renews: now + pr.trialDays * DAY });
        await addPayment({ acc: a.id, company: a.company, plan: p.id, cycle, amount: 0, currency: pr.currency, kind: 'trial' });
      } else {
        Object.assign(a, { status: 'active', renews: now + (cycle === 'yearly' ? 365 : 30) * DAY, paidOnce: true });
        await addPayment({ acc: a.id, company: a.company, plan: p.id, cycle, amount: PS.chargeFor(a, now), currency: pr.currency, kind: 'new' });
      }
      await saveAccounts(list); await trackPeak(list);
      return { ok: true };
    },
    async login(email, password){
      const a = (await accounts()).find(x => x.email === String(email || '').trim().toLowerCase());
      if (!a || !a.pass || a.pass !== await PS.hash(password || '')) throw fail('login');
      if (a.status === 'suspended') throw fail('suspended');
      session.set(a.id); return a;
    },
    async logout(){ session.clear(); },
    async me(){
      const id = session.get(); if (!id) return null;
      const list = await accounts(), a = list.find(x => x.id === id);
      if (!a){ session.clear(); return null; }
      const m = (await members()).find(x => x.user === id), org = m && list.find(x => x.id === m.acc);
      return org ? { ...org, role: m.role, myEmail: a.email } : { ...a, role: 'owner', myEmail: a.email };
    },
    /* team (test mode: only in this browser; the live site checks every rule on the server) */
    async team(acc){ return { members: (await members()).filter(x => x.acc === acc.id).map(x => ({ id: x.user, email: x.email, name: x.name, role: x.role, ts: x.ts })),
      invites: (await invites()).filter(x => x.acc === acc.id && x.exp > Date.now()).map(({ id, email, role, exp }) => ({ id, email, role, exp })), limit: PS.teamLimit((await local.getPricing()).plans.find(p => p.id === acc.plan)) }; },
    async teamInvite(acc, email, role){
      const tm = await local.team(acc); email = email.trim().toLowerCase();
      if (email === acc.email || tm.members.some(m => m.email === email)) throw fail('already_member');
      const rest = (await invites()).filter(x => !(x.acc === acc.id && x.email === email));
      if (1 + tm.members.length + rest.filter(x => x.acc === acc.id && x.exp > Date.now()).length >= tm.limit) throw fail('team_limit');
      const tok = PS.uid('t') + PS.uid(); rest.push({ id: PS.uid('i'), acc: acc.id, email, role, tok, exp: Date.now() + 7 * DAY });
      await store.set('invites', { list: rest }); return tok; },
    async teamCancel(id){ await store.set('invites', { list: (await invites()).filter(x => x.id !== id) }); },
    async teamRole(id, role){ const l = await members(); const m = l.find(x => x.user === id); if (m) m.role = role; await store.set('members', { list: l }); },
    async teamRemove(id){ await store.set('members', { list: (await members()).filter(x => x.user !== id) }); },
    async inviteInfo(tok){ const i = (await invites()).find(x => x.tok === tok && x.exp > Date.now()), a = i && (await accounts()).find(x => x.id === i.acc); return a ? { company: a.company, email: i.email, role: i.role } : null; },
    async acceptInvite(tok){
      const l = await invites(), i = l.find(x => x.tok === tok && x.exp > Date.now()), a = (await accounts()).find(x => x.id === session.get());
      if (!i) throw fail('invite_invalid'); if (!a) throw fail('login'); if (a.email !== i.email) throw fail('invite_other_email');
      if (['trial', 'active', 'past_due'].includes(a.status)) throw fail('has_subscription');
      const m = await members(); if (m.some(x => x.user === a.id)) throw fail('already_member');
      m.push({ user: a.id, acc: i.acc, email: a.email, name: a.name, role: i.role, ts: Date.now() });
      await store.set('members', { list: m }); await store.set('invites', { list: l.filter(x => x !== i) }); },
    audit: async () => [],
    apiKeys: async () => [], apiKeyCreate: async () => { throw fail('live_only'); }, apiKeyDelete: async () => {},
    getFx: async () => null,             // exchange rates are fetched by the live server only
    channels: async () => ({ email: false, push: false }),
    loadHistory: async () => null,
    async resetRequest(){ throw fail('live_only'); }, async resetPassword(){ throw fail('live_only'); },
    getNews: async () => (await store.get('news').catch(() => null)) || {}, saveNews: v => store.set('news', v),
    listCodes: async () => (await store.get('codes'))?.list || [],
    async saveCode(c){ const l = (await store.get('codes'))?.list || [], i = l.findIndex(x => x.code === c.code); i < 0 ? l.unshift({ uses: 0, ...c }) : Object.assign(l[i], c); await store.set('codes', { list: l }); },
    async delCode(code){ await store.set('codes', { list: ((await store.get('codes'))?.list || []).filter(x => x.code !== code) }); },
    async checkCode(code){ const c = (await local.listCodes()).find(x => x.code === String(code).trim().toUpperCase()); return c && c.active && (!c.expires || c.expires > Date.now()) && (!c.max || (c.uses || 0) < c.max) ? { code: c.code, pct: c.pct, months: c.months } : null; },
    health: async () => null,
    async loadWs(acc){ return (await store.get('ws_' + acc.id)) || PS.newWorkspace(acc); },
    async saveWs(acc, ws){ await store.set('ws_' + acc.id, ws); },
    async updateProfile(patch){ const list = await accounts(), a = list.find(x => x.id === session.get()); Object.assign(a, patch); await saveAccounts(list); return a; },
    async changePlan(planId, cycle){
      const pr = await local.getPricing(), list = await accounts(), a = list.find(x => x.id === session.get());
      const p = pr.plans.find(x => x.id === planId); if (!p || !a) return;
      // like the live server: only a running subscription can change plan (a cancelled or unpaid one buys again at checkout)
      if (!['trial', 'active'].includes(a.status)) throw fail('subscription_required');
      if (a.comp) throw fail('comp_account');
      const amount = PS.accountPrice(pr, a, p, cycle);
      Object.assign(a, { plan: planId, cycle, amount, currency: pr.currency });
      if (a.launch && !a.launch.code && !(pr.launch.plans || []).includes(planId)) a.launch = null;   // the offer covers Growth and Pro only
      if (a.status === 'active' && a.payMethod !== 'transfer'){ // card: the new price is charged now (test mode); transfer: at the next payment
        a.renews = Date.now() + (cycle === 'yearly' ? 365 : 30) * DAY;
        await addPayment({ acc: a.id, company: a.company, plan: planId, cycle, amount: PS.chargeFor(a), currency: pr.currency, kind: 'change' });
      }
      await saveAccounts(list);
    },
    async cancel(){ await local.updateProfile({ status: 'cancelled' }); },
    /* the customer closes the account: everything is deleted, only payment records stay */
    async closeAccount(email){ const list = await accounts(), a = list.find(x => x.id === session.get()); if (!a) throw fail('login'); if (a.comp) throw fail('self_delete');
      if (String(email).trim().toLowerCase() !== a.email) throw fail('email_mismatch');
      const old = (await store.get('closed')) || {}; await store.set('closed', { h: [...new Set([...(old.h || []), await PS.hash('closed:' + a.email)])].slice(-5000) });   // so the free trial can't be repeated
      await saveAccounts(list.filter(x => x !== a)); try{ await store.del('ws_' + a.id); }catch{} session.clear(); },
    async capacityOk(){ const max = +((await store.get('admin_limits'))?.maxCustomers || 0); return !(max > 0 && activeCount(await accounts()) >= max); },
    async storeProducts(platform, origin){ // test mode: read the store's public catalogue straight from the browser
      const r = await fetch(origin + PS.storePath(platform), { headers: { accept: 'application/json' } });
      if (!r.ok) throw fail('store'); return PS.parseStore(platform, origin, await r.json()); },
    checkNow: null,            // the program simulates price moves in test mode
    agent: null,               // the program uses Claude in the preview, or offline answers
    pushReady: () => false,
    onChange(){},

    /* admin */
    isAdmin: () => session.admin(),
    async adminLogin(u, p){
      const a = await adminCred();
      const ok = String(u || '').trim().toLowerCase() === a.user.toLowerCase() && (await PS.hash(p || '')) === a.pass;
      if (!ok) throw fail('login');
      session.setAdmin(true);
    },
    async adminLogout(){ session.setAdmin(false); },
    async adminPassword(_u, pw){ const a = await adminCred(); await store.set('admin', { ...a, pass: await PS.hash(pw) }); },
    async adminUser(){ return (await adminCred()).user; },
    async setAdminUser(u){ const a = await adminCred(); await store.set('admin', { ...a, user: String(u).trim() }); },
    listAccounts: accounts,
    listPayments: payments,
    async adminUpdate(id, patch){
      const list = await accounts(), a = list.find(x => x.id === id); if (!a) return;
      const pr = await local.getPricing();
      if (patch.startup && a.startup){ a.startup.status = patch.startup; a.startup.decided = Date.now(); const p = pr.plans.find(x => x.id === a.plan); if (p) a.amount = PS.accountPrice(pr, a, p, a.cycle); }
      if (patch.plan){ const p = pr.plans.find(x => x.id === patch.plan); a.plan = p.id; a.amount = PS.accountPrice(pr, a, p, a.cycle); a.currency = pr.currency;
        if (a.status === 'active' && a.payMethod !== 'transfer') await addPayment({ acc: a.id, company: a.company, plan: p.id, cycle: a.cycle, amount: PS.chargeFor(a), currency: pr.currency, kind: 'admin' }); }
      if (patch.status === 'active' && ['pending', 'trial'].includes(a.status) && a.payMethod === 'transfer') // bank transfer received
      { const now = Date.now(); await addPayment({ acc: a.id, company: a.company, plan: a.plan, cycle: a.cycle, amount: PS.chargeFor(a, now), currency: a.currency || pr.currency, kind: 'transfer' });
        a.renews = now + (a.cycle === 'yearly' ? 365 : 30) * DAY; a.paidOnce = true; }
      if (patch.status) a.status = patch.status;
      await saveAccounts(list); await trackPeak(list);
    },
    async adminDelete(id){ await saveAccounts((await accounts()).filter(x => x.id !== id)); try{ await store.del('ws_' + id); }catch{} },
    /* Shopify in test mode: links are only stored; the store isn't read and nothing is sold */
    async shopifySetup(o){
      const pr = await local.getPricing(), products = {};
      for (const p of pr.plans) for (const c of ['monthly', 'yearly']){ const u = String(o.products[p.id + '_' + c] || '').trim(); if (!u){ if (c === 'monthly') throw fail('shopify_product', p.id); continue; }
        if (!/^(https:\/\/)?[^\s/]+\.[^\s/]+\/(.*\/)?products\/[^/\s]+/i.test(u)) throw Object.assign(fail('shopify_product'), { detail: p.id }); products[p.id + '_' + c] = { url: /^https:/.test(u) ? u : 'https://' + u, variant: '', price: c === 'yearly' ? PS.yearPrice(p) : p.monthly, cur: pr.currency, title: '', plan: 'test' }; }
      await store.set('payment', { ...(await local.getPayment()), card: true, shopify: { enabled: o.enabled !== false, products, code: PS.codeOk(o.code) ? o.code : '' } }); return { ok: true, products };
    },
    async shopifyOff(){ const p = await local.getPayment(); await store.set('payment', { ...p, shopify: { ...(p.shopify || {}), enabled: false } }); },
    shopifyBuy: async () => ({ simulated: true }),
    async shopifyClaim(){ throw fail('claim_none'); },
    async getAdmin(key){ return (await store.get('admin_' + key)) || {}; },
    /* the admin's own free account (Pro, never expires); opens the program with it */
    async adminFreeAccount(){
      if (!session.admin()) throw fail('notadmin');
      const list = await accounts(); let a = list.find(x => x.comp);
      if (!a){
        a = { id: 'owner' + PS.uid(), email: 'admin@pricescope', pass: null, company: 'PriceScope', name: 'Admin', sector: 's1', plan: 'pro', cycle: 'monthly',
          amount: 0, currency: '$', status: 'active', comp: true, created: Date.now(), trialEnds: null, renews: null };
        list.push(a); await saveAccounts(list); await store.set('ws_' + a.id, PS.newWorkspace(a));
      }
      Object.assign(a, { plan: 'pro', status: 'active', amount: 0 }); await saveAccounts(list);
      session.set(a.id); return a;
    },
    async getPayment(){ return { ...PS.DEFAULT_PAYMENT, ...((await store.get('payment').catch(() => null)) || {}) }; },
    savePayment: v => store.set('payment', v),
    async saveAdmin(key, v){ await store.set('admin_' + key, v); },
    async sendRequest(r){
      const l = (await store.get('requests'))?.list || [];
      if (l.filter(x => x.email === r.email && x.ts > Date.now() - 3600e3).length >= 5) throw fail('too_many');
      l.unshift({ id: PS.uid('r'), ts: Date.now(), status: 'open', acc: session.get() || null, ...r });
      await store.set('requests', { list: l.slice(0, 500) });
    },
    async listRequests(){ return (await store.get('requests'))?.list || []; },
    async setRequest(id, status){ const l = (await store.get('requests'))?.list || []; const r = l.find(x => x.id === id); if (r) r.status = status; await store.set('requests', { list: l }); },
    async delRequest(id){ await store.set('requests', { list: ((await store.get('requests'))?.list || []).filter(x => x.id !== id) }); },
    async wipe(){ await store.set('requests', { list: [] }); await store.set('admin_stats', { peak: 0, peakAt: null }); for (const a of await accounts()){ try{ await store.del('ws_' + a.id); }catch{} } await saveAccounts([]); await store.set('payments', { list: [] }); session.clear(); }
  };

  /* ================= live: Supabase ================= */
  let sb = null, sess = null, adminFlag = null, known = null, chan = null;
  const ms = v => v ? new Date(v).getTime() : null;
  const mapAcc = r => r && ({ id: r.id, email: r.email, country: r.country || '', company: r.company, name: r.name, sector: r.sector, plan: r.plan, cycle: r.cycle,
    amount: +r.amount, currency: PS.curSym(r.currency), status: r.status, created: ms(r.created_at), trialEnds: ms(r.trial_ends), renews: ms(r.renews), stripe: !!r.stripe_subscription,
    startup: r.startup || null, comp: !!r.comp, payMethod: r.pay_method || 'card',
    launch: r.launch ? { pct: +r.launch.pct, months: +r.launch.months, until: ms(r.launch.until), code: r.launch.code || '' } : null });
  const fnErr = async (error) => {
    let body = null; try{ body = await error.context?.json?.(); }catch{}
    const e = fail(body?.error || 'server', body?.error || error.message); if (body?.detail) e.detail = String(body.detail).slice(0, 200); return e;
  };
  const invoke = async (name, body) => {
    const { data, error } = await sb.functions.invoke(name, { body: body || {} });
    if (error) throw await fnErr(error);
    return data;
  };
  const uid = () => sess?.user?.id;

  /* the API returns at most 1000 rows per request: read page by page. Errors stop everything, so a half-loaded
     workspace is never shown (or saved back) as if it were complete. */
  const pages = async (q, max = 6000) => {
    const out = [];
    while (out.length < max){
      const { data, error } = await q(out.length, out.length + 999); if (error) throw fail('load', error.message);
      out.push(...(data || [])); if ((data || []).length < 1000) break;
    }
    return out;
  };
  const rpc = async (name, args) => { const { data, error } = await sb.rpc(name, args); if (error) throw fail(/^\w+$/.test(error.message) ? error.message : 'server', error.message); return data; };
  const mapHist = r => ({ id: 'h' + r.id, t: ms(r.t), me: r.me == null ? null : +r.me, c: r.c || {}, m: r.m || {}, src: r.source, ...(r.seen ? { seen: r.seen } : {}), ...(r.fx ? { fx: r.fx } : {}) });
  const HIST = 'id,product_id,t,me,c,m,source,seen,fx';

  const live = {
    mode: () => 'live',
    async init(){
      // "remember me": the sign-in is kept in localStorage, otherwise only for this browser session
      const storage = {
        getItem: k => { try{ return localStorage.getItem(k) ?? sessionStorage.getItem(k); }catch{ return null; } },
        setItem: (k, v) => { try{ const keep = PS.remember(); (keep ? localStorage : sessionStorage).setItem(k, v); (keep ? sessionStorage : localStorage).removeItem(k); }catch{} },
        removeItem: k => { try{ localStorage.removeItem(k); sessionStorage.removeItem(k); }catch{} }
      };
      if (/[#&]error=/.test(location.hash)){ history.replaceState(null, '', location.pathname + '#login'); setTimeout(() => PS.toast(PS.t('x.linkOld')), 600); }   // an e-mail link that is too old
      PS.recovery = /type=recovery/.test(location.hash + location.search);   // came back from a "reset password" e-mail
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage } });
      sess = (await sb.auth.getSession()).data.session;
      sb.auth.onAuthStateChange((_e, s) => { sess = s; adminFlag = null; });
    },
    signedIn: () => !!sess,
    async getPricing(){
      const { data } = await sb.from('settings').select('value').eq('key', 'pricing').maybeSingle();
      return PS.normPricing(data?.value);
    },
    async savePricing(p){ const { error } = await sb.from('settings').upsert({ key: 'pricing', value: p, updated_at: new Date().toISOString() }); if (error) throw error; },
    async launchLeft(){ const { data, error } = await sb.rpc('launch_spots_left'); return error ? 0 : +data || 0; },
    async getContact(){
      const { data } = await sb.from('settings').select('value').eq('key', 'contact').maybeSingle();
      return { ...PS.DEFAULT_CONTACT, ...(data?.value || {}) };
    },
    async saveContact(c){ const { error } = await sb.from('settings').upsert({ key: 'contact', value: c, updated_at: new Date().toISOString() }); if (error) throw error; },

    async signup(f){
      // the account is created on our server at once (no confirmation e-mail, so e-mail sending limits can't block a purchase)
      const email = String(f.email || '').trim().toLowerCase();
      const r = await fetch(cfg.supabaseUrl + '/functions/v1/signup', { method: 'POST',
        headers: { 'content-type': 'application/json', apikey: cfg.supabaseAnonKey, authorization: 'Bearer ' + cfg.supabaseAnonKey },
        body: JSON.stringify({ email, password: f.password, name: (f.name || '').trim(), company: (f.company || '').trim() || (f.name || '').trim(),
          site: (f.site || '').trim(), sector: f.sector, plan: f.plan, cycle: f.cycle, ...(f.startup ? { startup: f.startup } : {}) }) }).catch(() => null);
      if (!r) throw fail('network');
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw fail(j.error || 'server', j.detail || j.error);
      PS.ls.set('pendingPlan', { plan: f.plan, cycle: f.cycle });
      const { data, error } = await sb.auth.signInWithPassword({ email, password: f.password });
      if (error || !data.session) throw fail('login', error?.message);
      sess = data.session;
      return { account: await live.me() };
    },
    async startTrial(planId, cycle, opts = {}){
      const r = await invoke('billing', { action: 'checkout', plan: planId, cycle, method: opts.method || 'card', country: opts.country || '', code: opts.code || '', origin: location.origin + location.pathname.replace(/index\.html$/, '') });
      if (r?.url){ location.href = r.url; return { redirect: true }; }
      if (r?.mode === 'shopify'){ if (r.trial) return { ok: true }; PS.ls.set('shopWait', Date.now()); location.href = r.url; return { redirect: true }; }
      if (r?.mode === 'transfer') return { ok: true, transfer: true, pending: !r.trial };
      if (r?.mode === 'paddle'){ const p = await PS.paddleCheckout(r); return { ok: true, paddle: true, completed: p.completed }; }
      return { ok: true };
    },
    async login(email, password){
      const { data, error } = await sb.auth.signInWithPassword({ email: String(email || '').trim(), password: password || '' });
      if (error) throw fail(/confirm/i.test(error.message) ? 'confirm' : 'login', error.message);
      sess = data.session;
      const a = await live.me();
      if (a?.status === 'suspended'){ await sb.auth.signOut(); throw fail('suspended'); }
      return a;
    },
    async logout(){ chan && sb.removeChannel(chan); chan = null; await sb.auth.signOut(); sess = null; },
    async me(){
      if (!uid()) return null;
      const { data: org } = await sb.rpc('org_account');   // invited to an organisation? then its account is the one to work in
      if (org?.id) return { ...mapAcc(org), role: org.role, myEmail: sess.user.email };
      const { data } = await sb.from('accounts').select('*').eq('id', uid()).maybeSingle();
      return data && { ...mapAcc(data), role: 'owner', myEmail: data.email };
    },

    async loadWs(acc){
      const [{ data: w, error }, rows, { data: ns, error: e2 }, st] = await Promise.all([
        sb.from('workspaces').select('data,last_check,rev').eq('account_id', acc.id).maybeSingle(),
        pages((a, b) => sb.from('price_history').select(HIST).eq('account_id', acc.id).order('t', { ascending: false }).order('id', { ascending: false }).range(a, b)),
        sb.from('notifications').select('id,ts,type,payload,read').eq('account_id', acc.id).order('ts', { ascending: false }).limit(200),
        pages((a, b) => sb.from('link_status').select('product_id,cid,status,error,source,price,cur,ident,checked_at,ok_at').eq('account_id', acc.id).order('product_id').order('cid').range(a, b), 20000)
      ]);
      if (error || e2) throw fail('load', (error || e2).message);
      let ws;
      if (!w){
        ws = PS.newWorkspace(acc); ws.status = {};
        known = { hist: new Set(), ntf: new Map(), pids: new Set(), rev: 1 };
        if (acc.role === 'owner' || !acc.role) await live.saveWs(acc, ws, true);
        return ws;
      }
      const byP = new Map();
      rows.slice().reverse().forEach(r => { const l = byP.get(r.product_id) || []; l.push(mapHist(r)); byP.set(r.product_id, l); });
      // very long histories: products whose newest record is older than the rows loaded above
      if (rows.length >= 6000) (await pages((a, b) => sb.rpc('latest_prices', { aid: acc.id }).order('product_id').range(a, b), 20000))
        .forEach(r => { if (!byP.has(r.product_id)) byP.set(r.product_id, [{ ...mapHist(r), id: 'latest-' + r.product_id }]); });
      ws = { ...PS.newWorkspace(acc), ...w.data, lastCheck: ms(w.last_check) };
      ws.products = (ws.products || []).map(p => {
        const hist = byP.get(p.id) || [];
        const lastC = hist.length ? hist[hist.length - 1].c : {};
        // rating / reviews / units sold read by the price checker win over values typed in by hand
        const lastM = [...hist].reverse().find(h => h.m && Object.keys(h.m).length)?.m || {};
        hist.forEach(h => { delete h.m; });
        return { ...p, hist, links: (p.links || []).map(l => ({ ...l, price: lastC[l.cid] ?? l.price ?? 0, ...(lastM[l.cid] || {}) })) };
      });
      ws.notifications = (ns || []).map(n => ({ ...(n.payload || {}), id: n.id, ts: ms(n.ts), type: n.type, read: n.read }));
      ws.status = Object.fromEntries(st.map(r => [r.product_id + '|' + r.cid, { status: r.status, error: r.error, source: r.source, price: r.price == null ? null : +r.price, cur: r.cur, ident: r.ident || {}, checked: ms(r.checked_at), ok: ms(r.ok_at) }]));
      known = { rev: w.rev, hist: new Set([...byP.values()].flat().map(h => h.id)), ntf: new Map(ws.notifications.map(n => [n.id, n.read])), pids: new Set(ws.products.map(p => p.id)) };
      return ws;
    },
    async saveWs(acc, ws, isNew){
      const data = clone({ ...ws, notifications: undefined, lastCheck: undefined, status: undefined, lang: PS.lang });
      data.products = (data.products || []).map(p => { const q = { ...p }; delete q.hist; delete q.full; return q; });
      const q = isNew ? sb.from('workspaces').insert({ account_id: acc.id, data }) : sb.from('workspaces').update({ data }).eq('account_id', acc.id).eq('rev', known.rev).select('rev');
      const { data: saved, error } = await q;
      if (error) throw fail(/plan_limit_products/.test(error.message) ? 'limit_products' : /plan_limit_competitors/.test(error.message) ? 'limit_comps' : 'save', error.message);
      // no row changed: a colleague saved in the meantime (or this user may only read)
      if (!isNew){ if (!saved?.length) throw fail('conflict'); known.rev = saved[0].rev; }
      // new history points (my price changes, manual competitor prices)
      const newPts = [];
      ws.products.forEach(p => (p.hist || []).forEach(h => { if (!h.id || !known.hist.has(h.id)) newPts.push({ p, h }); }));
      if (newPts.length){
        const { data: ins, error: e2 } = await sb.from('price_history')
          .insert(newPts.map(({ p, h }) => ({ account_id: acc.id, product_id: p.id, t: new Date(h.t).toISOString(), me: h.me, c: h.c || {} }))).select('id');
        if (e2) throw fail('save', e2.message);
        (ins || []).forEach((r, i) => { newPts[i].h.id = 'h' + r.id; known.hist.add('h' + r.id); });
      }
      // deleted products -> their history goes too
      const now = new Set(ws.products.map(p => p.id));
      const gone = [...known.pids].filter(id => !now.has(id));
      if (gone.length) await sb.from('price_history').delete().eq('account_id', acc.id).in('product_id', gone);
      known.pids = now;
      // notifications: new ones, read flags, removed ones
      const add = [], read = [];
      for (const n of ws.notifications || []){
        if (!known.ntf.has(n.id)){ const { id, ts, type, read: r, ...payload } = n; add.push({ id, account_id: acc.id, ts: new Date(ts).toISOString(), type, payload, read: !!r }); }
        else if (n.read && !known.ntf.get(n.id)) read.push(n.id);
      }
      if (add.length) await sb.from('notifications').insert(add);
      if (read.length) await sb.from('notifications').update({ read: true }).in('id', read);
      const ids = new Set((ws.notifications || []).map(n => n.id));
      const del = [...known.ntf.keys()].filter(id => !ids.has(id));
      if (del.length > 0 && del.length < 50) await sb.from('notifications').delete().in('id', del);
      known.ntf = new Map((ws.notifications || []).map(n => [n.id, !!n.read]));
    },
    /* complete history of one product (up to 20,000 records), for the long periods of its chart */
    async loadHistory(acc, pid){
      const rows = await pages((a, b) => sb.from('price_history').select(HIST).eq('account_id', acc.id).eq('product_id', pid).order('t').order('id').range(a, b), 20000);
      rows.forEach(r => known.hist.add('h' + r.id)); return rows.map(mapHist);
    },
    async team(acc){
      const [m, i, pr] = await Promise.all([sb.from('org_members').select('user_id,email,name,role,created_at').eq('account_id', acc.id).order('created_at'),
        ['owner', 'admin'].includes(acc.role) ? sb.from('org_invites').select('id,email,role,expires_at').eq('account_id', acc.id).is('accepted_at', null).gt('expires_at', new Date().toISOString()) : { data: [] }, live.getPricing()]);
      if (m.error || i.error) throw fail('load', (m.error || i.error).message);
      return { members: m.data.map(x => ({ id: x.user_id, email: x.email, name: x.name, role: x.role, ts: ms(x.created_at) })), invites: i.data.map(x => ({ id: x.id, email: x.email, role: x.role, exp: ms(x.expires_at) })), limit: PS.teamLimit(pr.plans.find(p => p.id === acc.plan)) };
    },
    teamInvite: (_acc, email, role) => rpc('org_invite', { em: email, r: role }),
    teamCancel: id => rpc('org_invite_cancel', { iid: id }),
    teamRole: (id, role) => rpc('org_set_role', { uid: id, r: role }),
    teamRemove: id => rpc('org_remove', { uid: id }),
    inviteInfo: tok => rpc('org_invite_info', { tok }),
    acceptInvite: tok => rpc('org_accept', { tok }),
    async audit(acc){ const { data, error } = await sb.from('audit_log').select('id,ts,actor,action,detail').eq('account_id', acc.id).order('ts', { ascending: false }).limit(100); if (error) throw fail('load', error.message); return data.map(r => ({ ...r, ts: ms(r.ts) })); },
    async apiKeys(acc){ const { data, error } = await sb.from('api_keys').select('id,name,prefix,created_at,last_used').eq('account_id', acc.id).order('created_at'); if (error) throw fail('load', error.message); return data.map(k => ({ id: k.id, name: k.name, prefix: k.prefix, created: ms(k.created_at), used: ms(k.last_used) })); },
    apiKeyCreate: label => rpc('api_key_create', { label }), apiKeyDelete: id => rpc('api_key_delete', { kid: id }),
    async getFx(){ const { data } = await sb.from('settings').select('value').eq('key', 'fx').maybeSingle(); return data?.value || null; },
    channels: () => invoke('check-prices', { mode: 'channels' }),
    async resetRequest(email){ const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw fail(error.status === 429 ? 'too_many' : 'server', error.message); },
    async resetPassword(pw){ const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw fail(/password/i.test(error.message) ? 'pass' : 'server', error.message); PS.recovery = false; },
    async getNews(){ const { data } = await sb.from('settings').select('value').eq('key', 'news').maybeSingle(); return data?.value || {}; },
    async saveNews(v){ const { error } = await sb.from('settings').upsert({ key: 'news', value: v, updated_at: new Date().toISOString() }); if (error) throw error; },
    async listCodes(){
      const [c, r] = await Promise.all([sb.from('discount_codes').select('*').order('created_at', { ascending: false }), sb.from('code_redemptions').select('code')]); if (c.error) throw fail('load', c.error.message);
      return c.data.map(x => ({ code: x.code, pct: +x.pct, months: x.months, max: x.max_uses, expires: ms(x.expires_at), active: x.active, uses: (r.data || []).filter(y => y.code === x.code).length })); },
    async saveCode(c){ const { error } = await sb.from('discount_codes').upsert({ code: c.code, pct: c.pct, months: c.months, max_uses: c.max || 0, expires_at: c.expires ? new Date(c.expires).toISOString() : null, active: c.active !== false }); if (error) throw fail('save', error.message); },
    async delCode(code){ const { error } = await sb.from('discount_codes').delete().eq('code', code); if (error) throw fail('save', error.message); },
    checkCode: code => rpc('check_code', { c: code }),
    async health(){
      const day = new Date(Date.now() - DAY).toISOString();
      const [runs, errs, n, bad, au] = await Promise.all([sb.from('monitor_runs').select('*').order('started_at', { ascending: false }).limit(20),
        sb.from('link_status').select('account_id,product_id,cid,status,error,checked_at').in('status', ['error', 'gone', 'mismatch']).order('checked_at', { ascending: false }).limit(50),
        sb.from('link_status').select('cid', { count: 'exact', head: true }), sb.from('link_status').select('cid', { count: 'exact', head: true }).in('status', ['error', 'gone', 'mismatch']),
        sb.from('audit_log').select('id,ts,actor,action,detail').or('account_id.is.null,action.eq.account.change').order('ts', { ascending: false }).limit(30)]);
      for (const x of [runs, errs, n, bad, au]) if (x.error) throw fail('load', x.error.message);
      return { runs: runs.data.map(r => ({ ...r, t: ms(r.started_at), end: ms(r.finished_at) })), errors: errs.data.map(e => ({ ...e, t: ms(e.checked_at) })), links: n.count || 0, bad: bad.count || 0,
        lastDay: runs.data.filter(r => r.started_at > day).length, audit: au.data.map(r => ({ ...r, ts: ms(r.ts) })) }; },
    async updateProfile(patch){
      const org = await live.me();
      if (org && org.role !== 'owner'){ if (patch.company != null) await rpc('org_update', { new_company: patch.company }); return live.me(); }
      const p = {}; ['company', 'name', 'sector'].forEach(k => patch[k] != null && (p[k] = patch[k]));
      const { error } = await sb.from('accounts').update(p).eq('id', uid()); if (error) throw error;
      return live.me();
    },
    async changePlan(planId, cycle){ await invoke('billing', { action: 'change', plan: planId, cycle }); },
    async cancel(){ return invoke('billing', { action: 'cancel' }); },
    async closeAccount(email){ await invoke('billing', { action: 'close_account', email }); try{ await sb.auth.signOut({ scope: 'local' }); }catch{} sess = null; },
    async capacityOk(){ const { data, error } = await sb.rpc('capacity_ok'); return error ? true : data !== false; },
    paddleSetup: o => invoke('billing', { action: 'paddle_setup', ...o }),
    shopifySetup: o => invoke('billing', { action: 'shopify_setup', ...o }),
    shopifyOff: () => invoke('billing', { action: 'shopify_off' }),
    shopifyBuy: (plan, cycle) => invoke('billing', { action: 'shopify_buy', plan, cycle }),
    shopifyClaim: (email, order) => invoke('billing', { action: 'shopify_claim', email, order }),
    paddleOff: () => invoke('billing', { action: 'paddle_off' }),
    async storeProducts(platform, origin){ const r = await invoke('store-import', { platform, url: origin }); return r?.items || []; },
    async portal(){ const r = await invoke('billing', { action: 'portal' }); if (r?.url) location.href = r.url; },
    checkNow: () => invoke('check-prices', { mode: 'manual' }),
    agent: null,     // the AI assistant runs in the browser with the company's own Gemini key (never on our servers)

    /* phone alarms (Web Push) */
    pushReady: () => !!(cfg.vapidPublicKey && 'serviceWorker' in navigator && 'PushManager' in window),
    async pushSubscribe(){
      const reg = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(cfg.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((cfg.vapidPublicKey.length + 3) % 4)), c => c.charCodeAt(0));
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const j = sub.toJSON();
      await sb.from('push_subscriptions').delete().eq('endpoint', j.endpoint);
      const { error } = await sb.from('push_subscriptions').insert({ account_id: (await live.me()).id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: navigator.userAgent.slice(0, 160) });
      if (error) throw error;
      return true;
    },
    async pushDevices(){ const { data } = await sb.from('push_subscriptions').select('id,device,created_at'); return data || []; },
    pushTest: lang => invoke('push-test', { lang }),
    onChange(acc, cb){
      chan && sb.removeChannel(chan);
      chan = sb.channel('ps-' + acc.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'account_id=eq.' + acc.id }, cb)
        .subscribe();
    },

    /* admin */
    isAdmin: () => adminFlag === true,
    async checkAdmin(){
      if (!uid()) return (adminFlag = false);
      const { data } = await sb.from('admins').select('user_id').eq('user_id', uid()).maybeSingle();
      return (adminFlag = !!data);
    },
    async adminLogin(email, p){
      email = String(email || '').trim();
      if (!email.includes('@')){ // admin user name: checked on the server, which never sends the e-mail back
        const r = await fetch(cfg.supabaseUrl + '/functions/v1/admin-login', { method: 'POST',
          headers: { 'content-type': 'application/json', apikey: cfg.supabaseAnonKey, authorization: 'Bearer ' + cfg.supabaseAnonKey },
          body: JSON.stringify({ user: email, password: p || '' }) }).catch(() => null);
        const j = r && r.ok ? await r.json().catch(() => null) : null;
        if (!j?.access_token) throw fail('login');
        const { data, error } = await sb.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
        if (error) throw fail('login');
        sess = data.session;
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password: p || '' });
        if (error) throw fail('login');
        sess = data.session;
      }
      if (!(await live.checkAdmin())){ await sb.auth.signOut(); sess = null; throw fail('notadmin'); }
    },
    async adminLogout(){ adminFlag = false; await live.logout(); },
    async adminPassword(_u, pw){ const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw error; },
    async adminUser(){ const { data } = await sb.from('admin_settings').select('value').eq('key', 'login').maybeSingle(); return data?.value?.user || 'Admin.123.!!'; },
    async setAdminUser(u){ const { error } = await sb.rpc('admin_set_login', { u: String(u).trim() }); if (error) throw fail('save', error.message); },
    async listAccounts(){
      const { data: tm } = await sb.from('org_members').select('user_id,account_id');   // invited team members are not customers of their own
      const skip = new Set((tm || []).map(x => x.user_id));
      const { data } = await sb.from('accounts').select('*').neq('id', uid()).order('created_at', { ascending: false }).limit(2000);
      return (data || []).filter(r => !skip.has(r.id)).map(r => ({ ...mapAcc(r), team: 1 + (tm || []).filter(x => x.account_id === r.id).length }));
    },
    async listPayments(){
      const { data } = await sb.from('payments').select('*').order('ts', { ascending: false }).limit(1000);
      return (data || []).map(p => ({ id: p.id, acc: p.account_id, company: p.company, plan: p.plan, cycle: p.cycle, amount: +p.amount, currency: PS.curSym(p.currency), kind: p.kind, ts: ms(p.ts) }));
    },
    async adminUpdate(id, patch){
      const cur = (await sb.from('accounts').select('cycle, status, startup').eq('id', id).maybeSingle()).data;
      // suspending / re-activating goes through billing so Stripe stops / resumes charging too
      if (patch.status === 'suspended' || (cur?.status === 'suspended' && ['trial', 'active'].includes(patch.status))){
        await invoke('billing', { action: 'admin_account', account_id: id, op: patch.status === 'suspended' ? 'suspend' : 'activate' }); return;
      }
      if (patch.plan){ await invoke('billing', { action: 'admin_account', account_id: id, op: 'plan', plan: patch.plan }); return; }
      if (patch.startup){ await invoke('billing', { action: 'startup_decision', account_id: id, approve: patch.startup === 'approved' }); return; }
      const { error } = await sb.rpc('admin_update_account', { target: id, patch }); if (error) throw error;
    },
    async adminDelete(id){ await invoke('billing', { action: 'admin_account', account_id: id, op: 'delete' }); },
    async adminFreeAccount(){ const { error } = await sb.rpc('admin_self_comp'); if (error) throw fail('notadmin', error.message); return live.me(); },
    async getPayment(){ const { data } = await sb.from('settings').select('value').eq('key', 'payment').maybeSingle(); return { ...PS.DEFAULT_PAYMENT, ...(data?.value || {}) }; },
    async savePayment(v){ const { error } = await sb.from('settings').upsert({ key: 'payment', value: v, updated_at: new Date().toISOString() }); if (error) throw error; },
    async getAdmin(key){ const { data } = await sb.from('admin_settings').select('value').eq('key', key).maybeSingle(); return data?.value || {}; },
    async saveAdmin(key, v){ const { error } = await sb.from('admin_settings').upsert({ key, value: v, updated_at: new Date().toISOString() }); if (error) throw error; },
    async sendRequest(r){
      const { error } = await sb.from('support_requests').insert({ name: r.name, email: r.email, subject: r.subject || '', message: r.message, account_id: uid() || null });
      if (error) throw fail(/too_many/.test(error.message) ? 'too_many' : 'save', error.message);
    },
    async listRequests(){
      const { data } = await sb.from('support_requests').select('*').order('created_at', { ascending: false }).limit(500);
      return (data || []).map(r => ({ id: r.id, ts: ms(r.created_at), status: r.status, acc: r.account_id, name: r.name, email: r.email, subject: r.subject, message: r.message }));
    },
    async setRequest(id, status){ const { error } = await sb.from('support_requests').update({ status }).eq('id', id); if (error) throw error; },
    async delRequest(id){ const { error } = await sb.from('support_requests').delete().eq('id', id); if (error) throw error; },
    wipe: null
  };

  PS.api = LIVE ? live : local;
  PS.api.live = LIVE;
  PS.api.cfg = cfg;
}
