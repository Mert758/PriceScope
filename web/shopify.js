/* Payment through the admin's Shopify store: the admin's set-up card and the customer's payment box */
{
  const t = PS.t, esc = PS.esc, sym = PS.curSym;
  const eq = (a, b) => sym(a) === sym(b);
  const S = PS.shop = {};
  S.monthlyOnly = () => PS.shopifyOn(PS.payCfg) && !Object.keys(PS.payCfg.shopify.products).some(k => k.endsWith('_yearly'));
  S.planText = p => ['monthly', 'yearly'].map(c => { const it = PS.shopItem(PS.payCfg, p.id, c); return it && PS.money(it.price, sym(it.cur)) + ' ' + t(c === 'yearly' ? 'plan.perYear' : 'plan.perMonth'); }).filter(Boolean).join(' / ');
  /* ---------- customer ---------- */
  S.box = (acc, pr, noBuy) => { const pay = PS.payCfg; if (!PS.shopifyOn(pay) || acc.comp || (acc.role && !['owner', 'admin'].includes(acc.role)) || acc.payMethod === 'transfer') return '';
    const it = PS.shopItem(pay, acc.plan, acc.cycle) || PS.shopItem(pay, acc.plan, 'monthly'), cyc = PS.shopItem(pay, acc.plan, acc.cycle) ? acc.cycle : 'monthly', paid = acc.status === 'active' && acc.payMethod === 'shopify', wait = PS.ls.get('shopWait') > Date.now() - 864e5 && !paid;
    return `<div class="card shopbox" style="text-align:start"><h3>🛍 ${t('s.boxH')}</h3><p class="small mut">${t(paid ? 's.boxOn' : 's.boxP', { e: esc(acc.email), d: PS.date(acc.renews || Date.now()) })}</p>${wait ? `<div class="notice">${t('s.wait')}</div>` : ''}
      <div class="row" style="gap:8px">${paid ? `<button type="button" class="btn sm" data-shman>${t('s.manageBtn')}</button>` : it && !noBuy ? `<button type="button" class="btn p" data-shbuy="${cyc}">${t('s.pay')} · ${PS.money(it.price, sym(it.cur))}</button>` : ''}${paid ? '' : `<button type="button" class="btn" data-shchk>${t('s.check')}</button>`}</div>
      ${paid ? '' : `<details style="margin-top:14px"><summary class="small">${t('s.claimH')}</summary><form class="shclaim"><label>${t('s.claimMail')}<input name="email" type="email" required maxlength="200"></label><label>${t('s.claimNo')}<input name="order" required maxlength="40" placeholder="#1001"></label><div class="err" role="alert"></div><button class="btn sm p">${t('s.claimBtn')}</button></form></details>`}</div>`; };
  S.manage = () => { const it = Object.values(PS.payCfg?.shopify?.products || {})[0], u = it ? new URL(it.url).origin + '/account' : '#'; return PS.modal(`<h3>${t('s.manageBtn')}</h3><p>${t('s.manage')}</p><div class="row"><a class="btn p" href="${esc(u)}" target="_blank" rel="noopener">${t('s.openAcc')}</a><button class="btn" data-cancel>${t('close')}</button></div>`); };
  S.buy = async (acc, plan, cycle, change) => { const it = PS.shopItem(PS.payCfg, plan, cycle); if (!it) return PS.toast(t('s.noYear'));
    if (!(await PS.modal(`<h3>${t('s.goH')}</h3><p>${t('s.goP', { e: `<strong>${esc(acc.email)}</strong>` })}</p>${change ? `<div class="notice w">${t('s.goChange')}</div>` : ''}<div class="row"><button class="btn p" data-ok>${t('s.go')}</button><button class="btn" data-cancel>${t('cancel')}</button></div>`))) return;
    try{ const r = await PS.api.shopifyBuy(plan, cycle);
      if (r.simulated){ if (await PS.confirm(t('s.simH'), t('s.simP', { u: it.url }))){ await PS.api.startTrial(plan, cycle, { method: 'shopify' }); PS.toast(t('s.paid')); PS.render(); } return; }
      PS.ls.set('shopWait', Date.now()); location.href = r.url; }catch(x){ console.error(x); PS.toast(t('err.try')); } };
  S.bind = (el, acc) => {
    el.querySelectorAll('[data-shbuy]').forEach(b => b.addEventListener('click', () => S.buy(acc, acc.plan, b.dataset.shbuy)));
    el.querySelectorAll('[data-shman]').forEach(b => b.addEventListener('click', S.manage));
    el.querySelectorAll('[data-shchk]').forEach(b => b.addEventListener('click', async () => { b.disabled = true; const a = await PS.api.me().catch(() => null); if (a?.status === 'active'){ PS.ls.del('shopWait'); PS.toast(t('s.paid')); return PS.render(); } b.disabled = false; PS.toast(t('s.notYet')); }));
    el.querySelectorAll('.shclaim').forEach(f => f.addEventListener('submit', async e => { e.preventDefault(); const er = f.querySelector('.err'); er.textContent = '';
      try{ await PS.api.shopifyClaim(f.email.value.trim(), f.order.value.trim()); PS.ls.del('shopWait'); PS.toast(t('s.paid')); PS.render(); }catch(x){ er.textContent = t(x.code === 'too_many' ? 'err.tooMany' : 's.claimNone'); } }));
  };
  /* ---------- admin ---------- */
  S.adminCard = (pr, D) => { const sp = D.payment.shopify || {}, P = sp.products || {}, on = PS.shopifyOn(D.payment), hook = (PS.api.cfg?.supabaseUrl || 'https://…') + '/functions/v1/shopify-webhook';
    const row = p => { const f = c => { const k = p.id + '_' + c, it = P[k], want = c === 'yearly' ? PS.yearPrice(p) : p.monthly; return `<div><label for="sp_${k}">${t('plan.' + p.id)} · ${t('cycle.' + c)}${c === 'yearly' ? ` <span class="mut" style="font-weight:400">(${t('co.optional')})</span>` : ''}</label><input id="sp_${k}" name="${k}" value="${esc(it ? it.url + (it.variant ? '?variant=' + it.variant : '') : '')}" placeholder="https://magazam.com/products/…" spellcheck="false">
        ${it ? `<div class="tiny mut">${it.title ? esc(it.title) + ' · ' : ''}${PS.money(it.price, sym(it.cur))}${it.plan ? ` · ✓ ${t('s.a.sub')}` : ''}</div>${!it.plan ? `<div class="tiny up">⚠ ${t('s.a.noSub')}</div>` : ''}${+it.price !== +want || !eq(it.cur, pr.currency) ? `<div class="tiny up">⚠ ${t('s.a.diff', { p: PS.money(want, pr.currency) })}</div>` : ''}` : ''}</div>`; }; return f('monthly') + f('yearly'); };
    return `<form class="card shopadm" id="spForm" style="margin-bottom:20px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">🛍 Shopify</h3><span class="tag ${on ? '' : 'r'}">${t(on ? 's.a.on' : 's.a.off')}</span></div><p class="small mut" style="margin-top:8px">${t('s.a.p')}</p>
      <h4>1. ${t('s.a.s1')}</h4><p class="small mut">${t('s.a.s1p')}</p>${pr.plans.map(p => `<div class="grid g2" style="gap:0 16px">${row(p)}</div>`).join('')}
      <h4>2. ${t('s.a.s2')}</h4><ol class="steps-ol small"><li>${t('s.a.h1')}</li><li>${t('s.a.h2')} <code>${esc(hook)}</code> <button type="button" class="btn sm" data-spcopy="${esc(hook)}">${t('copy')}</button></li><li>${t('s.a.h3')}</li></ol>
      <label for="sp_secret">${t('s.a.secret')}</label><input id="sp_secret" name="secret" type="password" autocomplete="off" spellcheck="false" placeholder="${D.spAdmin?.secret ? t('pd.keySaved') : ''}">
      <label for="sp_code">${t('adm.lo.code')}</label><input id="sp_code" name="code" maxlength="40" placeholder="PRICESCOPE10" autocomplete="off" spellcheck="false" value="${esc(sp.code || '')}"><p class="tiny mut">−${pr.launch.pct}% · ${t('adm.lo.codeP', {pl: PS.launchPlans(pr), n: pr.launch.limit, m: pr.launch.months})}</p>
      <p class="tiny mut">${D.spAdmin?.lastHook ? '✓ ' + t('s.a.last', { d: PS.dt(D.spAdmin.lastHook) }) : t('s.a.never')}</p>
      <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="enabled" ${sp.enabled !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('s.a.enable')}</label>
      <label class="row" style="font-weight:400;gap:8px"><input type="checkbox" name="test" ${D.spAdmin?.test ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('s.a.test')}</label>
      <div class="err" role="alert"></div><div class="row" style="gap:8px"><button class="btn p" type="submit">${t('s.a.save')}</button>${on ? `<button class="btn" type="button" id="spOff">${t('x.ad.turnOff')}</button>` : ''}</div><p class="tiny mut" style="margin:10px 0 0">${t('s.a.note')}</p></form>`; };
  S.bindAdmin = (el, pr, D, draw) => { const f = el.querySelector('#spForm'); if (!f) return;
    f.querySelector('[data-spcopy]').addEventListener('click', async e => { try{ await navigator.clipboard.writeText(e.currentTarget.dataset.spcopy); PS.toast(t('copied')); }catch{ PS.toast(t('copyFail')); } });
    f.addEventListener('submit', async e => { e.preventDefault(); const er = f.querySelector('.err'), b = f.querySelector('button[type=submit]'); er.textContent = '';
      const products = Object.fromEntries(pr.plans.flatMap(p => ['monthly', 'yearly'].map(c => [p.id + '_' + c, f.elements[p.id + '_' + c].value.trim()])));
      if (pr.plans.some(p => !products[p.id + '_monthly'])) return er.textContent = t('s.a.eAll');
      if (PS.api.live && !f.secret.value.trim() && !D.spAdmin?.secret) return er.textContent = t('s.a.eSecret');
      const code = f.elements.code.value.trim(); if (code && !PS.codeOk(code)) return er.textContent = t('adm.lo.eCode');
      b.disabled = true; b.textContent = t('pd.working');
      try{ await PS.api.shopifySetup({ products, code, secret: f.secret.value.trim(), enabled: f.enabled.checked, test: f.test.checked }); PS.toast(t('saved')); draw(); }
      catch(x){ er.textContent = t({ shopify_secret: 's.a.eSecret', shopify_same: 's.a.eSame', shopify_product: 's.a.eProd' }[x.code] || 'err.save') + (x.detail ? ' (' + x.detail + ')' : ''); b.disabled = false; b.textContent = t('s.a.save'); } });
    f.querySelector('#spOff')?.addEventListener('click', async () => { if (!(await PS.confirm('Shopify', t('s.a.offQ')))) return; try{ await PS.api.shopifyOff(); PS.toast(t('saved')); draw(); }catch{ PS.toast(t('err.save')); } });
  };
}
