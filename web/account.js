/* Settings: cancel the plan, close the account */
{
  const t = PS.t, esc = PS.esc;
  const AC = PS.account = {};
  const shopUrl = () => { const u = Object.values(PS.payCfg?.shopify?.products || {})[0]?.url || Object.values(PS.shop?.links || {}).find(Boolean); try{ return new URL(u).origin + '/account'; }catch{ return ''; } };
  const viaShop = a => a.payMethod === 'shopify' && a.status === 'active', boss = a => !a.role || ['owner', 'admin'].includes(a.role), mine = a => !a.role || a.role === 'owner';
  AC.plan = a => a.comp || !boss(a) ? '' : `<div class="card"><h3>${t('ac.planH')}</h3><p class="small">${a.status === 'trial' ? t('ac.planTrial', { d: PS.date(a.trialEnds) }) : a.status === 'active' ? t('ac.planActive', { p: t('plan.' + a.plan), d: PS.date(a.renews) }) : t('ac.planNone')}</p>${['trial', 'active'].includes(a.status) ? `<button type="button" class="btn" data-acplan>${t(a.status === 'trial' ? 'ac.endTrial' : 'ac.planH')}</button>` : ''}</div>`;
  AC.closeCard = a => a.comp ? '' : `<div class="card"><h3>${t('ac.closeH')}</h3><p class="small">${t(mine(a) ? 'ac.closeP' : 'ac.closeMember')}</p><button type="button" class="btn c" data-acclose>${t('ac.closeBtn')}</button></div>`;
  AC.cards = a => AC.plan(a) + AC.closeCard(a);

  const shopSteps = () => { const u = shopUrl(); return `<p>${t('ac.shP')}</p><ol class="small" style="padding-inline-start:20px;display:grid;gap:6px">${t('ac.steps').split('|').map(x => `<li>${x}</li>`).join('')}</ol>${u ? `<p><a class="btn p" href="${esc(u)}" target="_blank" rel="noopener">${t('ac.shBtn')} ↗</a></p>` : ''}`; };
  /* c: { acc, done() after a change, exportCsv() } */
  AC.cancel = async c => { const a = c.acc;
    if (viaShop(a)) return PS.modal(`<h3>${t('ac.shH')}</h3>${shopSteps()}<button class="btn" data-cancel>${t('ok')}</button>`);
    const trial = a.status === 'trial'; if (!(await PS.confirm(t(trial ? 'ac.endTrial' : 'bill.cancel'), t(trial ? 'ac.endTrialQ' : 'bill.cancelQ')))) return;
    try{ const r = await PS.api.cancel(); PS.toast(r?.at_period_end ? t('bill.cancelEnd', { d: PS.date(a.renews) }) : t('saved')); }catch(x){ console.error(x); return PS.toast(t('err.save')); } c.done(); };
  AC.close = async c => { const a = c.acc, sh = viaShop(a) && mine(a);
    const r = await PS.modal(`<form><h3>${t('ac.closeH')}</h3><p>${t(mine(a) ? 'ac.closeP' : 'ac.closeMember')}</p>
      ${sh ? `<div class="notice w"><strong>${t('ac.closeSh')}</strong></div>${shopSteps()}<label class="row" style="font-weight:400;gap:10px"><input type="checkbox" name="shop" required style="width:20px;min-height:20px"> <span>${t('ac.closeShOk')}</span></label>` : ''}
      ${c.exportCsv ? `<p><button type="button" class="btn sm" id="acCsv">${PS.icon.download} ${t('ac.export')}</button></p>` : ''}
      <label for="acMail">${t('ac.closeMail', { e: `<strong dir="ltr">${esc(a.myEmail || a.email)}</strong>` })}</label><input id="acMail" name="email" type="email" required autocomplete="off">
      <div class="row" style="margin-top:14px"><button class="btn c" type="submit">${t('ac.closeDo')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`, m => m.querySelector('#acCsv')?.addEventListener('click', () => c.exportCsv()));
    if (!r) return; if (String(r.email).trim().toLowerCase() !== String(a.myEmail || a.email).toLowerCase()) return PS.toast(t('ac.mail'));
    try{ await PS.api.closeAccount(r.email.trim()); }catch(x){ if (!x.code) console.error(x); return PS.toast(t(x.code === 'self_delete' ? 'ac.admin' : x.code === 'email_mismatch' ? 'ac.mail' : 'err.try')); }
    PS.ls.del('tab'); PS.ls.del('pendingPlan'); PS.go('home'); PS.modal(`<h3>${t('ac.closeH')}</h3><p>${t('ac.closed')}</p><button class="btn p" data-cancel>${t('ok')}</button>`); };
  AC.bind = (el, c) => { el.querySelectorAll('[data-acplan]').forEach(b => b.addEventListener('click', () => AC.cancel(c))); el.querySelectorAll('[data-acclose]').forEach(b => b.addEventListener('click', () => AC.close(c))); };
}
