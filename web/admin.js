/* PriceScope admin panel (separate from the website and the customer program) */
{
  const t = PS.t, esc = PS.esc;
  const root = () => document.getElementById('root');
  let atab = 'overview', reqFilter = 'open';
  const head = () => `<header class="top"><div class="wrap" style="max-width:none">
    <button class="logo" id="goHome">${PS.icon.logo}<span>PriceScope</span></button><span class="adm-badge">${t('adm.badge')}</span>
    <div class="nav">${PS.tools()}${PS.api.isAdmin() ? `<button class="btn sm p" id="admApp" title="${t('adm.app.p')}">${PS.icon.rocket.replace('<svg', '<svg width="16" height="16"')} ${t('adm.app.btn')}</button><button class="btn sm" id="admOut">${t('app.logout')}</button>` : ''}</div></div></header>`;

  const mrrOf = a => a.status !== 'active' || a.comp ? 0 : a.cycle === 'yearly' ? a.amount / 12 : PS.chargeFor(a);

  const TABS = [['overview','dash'],['requests','doc'],['customers','users'],['payments','card'],['payout','store'],['pricing','tag'],['codes','tag'],['news','bell'],['health','refresh'],['contact','bell'],['settings','gear']];
  const DAY = 864e5;
  const monthKey = ts => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
  const ibanOk = v => { const x = v.replace(/\s+/g, '').toUpperCase(); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(x)) return false;
    const r = (x.slice(4) + x.slice(0, 4)).replace(/[A-Z]/g, c => c.charCodeAt(0) - 55); let m = 0; for (const ch of r) m = (m * 10 + +ch) % 97; return m === 1; };

  /* things the admin should look at */
  const warnings = (D) => {
    const { accs, reqs, limits, payout } = D, now = Date.now(), w = [];
    const act = accs.filter(a => ['trial', 'active'].includes(a.status)).length, max = +limits.maxCustomers || 0;
    if (!payout.iban && !payout.stripeEmail && !PS.shopifyOn(D.payment)) w.push(['r', t('adm.w.payout'), 'payout']);
    if (max && act >= max) w.push(['r', t('adm.w.full', {n: act, m: max}), 'settings']);
    else if (max && act >= max * 0.9) w.push(['', t('adm.w.near', {n: act, m: max}), 'settings']);
    const due = accs.filter(a => a.status === 'past_due'); if (due.length) w.push(['r', t('adm.w.pastDue', {n: due.length}), 'customers']);
    accs.filter(a => a.status === 'trial' && a.trialEnds && a.trialEnds > now && a.trialEnds - now < 3 * DAY)
      .forEach(a => w.push(['', t('adm.w.trialEnds', {c: a.company, d: PS.date(a.trialEnds)}), 'customers']));
    const old = reqs.filter(r => r.status === 'open' && now - r.ts > DAY).length; if (old) w.push(['r', t('adm.w.oldReq', {n: old}), 'requests']);
    const sus = accs.filter(a => a.status === 'suspended').length; if (sus) w.push(['', t('adm.w.suspended', {n: sus}), 'customers']);
    const st = accs.filter(a => a.startup?.status === 'pending').length; if (st) w.push(['r', t('adm.w.startup', {n: st}), 'customers']);
    const tr = accs.filter(a => a.payMethod === 'transfer' && a.status === 'pending').length; if (tr) w.push(['r', t('adm.w.transfer', {n: tr}), 'customers']);
    if (D.payment && D.payment.transfer && !D.payment.iban) w.push(['r', t('adm.w.payIban'), 'payout']);
    return w;
  };

  const V = {};
  V.overview = (pr, accs, pays, c, D) => {
    const active = accs.filter(a => a.status === 'active'), trials = accs.filter(a => a.status === 'trial');
    const now = accs.filter(a => ['trial', 'active'].includes(a.status)).length;
    const peak = Math.max(now, +D.stats.peak || 0), max = +D.limits.maxCustomers || 0;
    // different currencies are never added up: sums use the currency of the plans, the rest is shown separately
    const mine = x => PS.curSym(x.currency) === PS.curSym(pr.currency), other = {}; pays.filter(p => !mine(p)).forEach(p => { other[p.currency] = (other[p.currency] || 0) + p.amount; });
    const otherTxt = Object.entries(other).filter(e => e[1]).map(([c, v]) => '+ ' + PS.money(Math.round(v * 100) / 100, c)).join(' ');
    const mrr = active.filter(mine).reduce((s, a) => s + mrrOf(a), 0);
    const thisM = monthKey(Date.now());
    const rev = k => pays.filter(p => mine(p) && monthKey(p.ts) === k).reduce((s, p) => s + p.amount, 0);
    const total = pays.filter(mine).reduce((s, p) => s + p.amount, 0);
    const months = Array.from({length: 6}, (_, i) => thisM - 5 + i).map(k => ({ k, v: rev(k), label: new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString(PS.locale(), {month: 'short'}) }));
    const top = Math.max(1, ...months.map(m => m.v));
    const open = D.reqs.filter(r => r.status === 'open').length, W = warnings(D);
    const byPlan = pr.plans.map(p => ({ p, n: active.filter(a => a.plan === p.id).length + trials.filter(a => a.plan === p.id).length }));
    const maxN = Math.max(1, ...byPlan.map(b => b.n));
    const kpi = (v, l, sub = '', cls = '') => `<div class="card kpi ${cls}"><div class="v">${v}</div><div class="l">${l}</div>${sub ? `<div class="tiny mut" style="margin-top:4px">${sub}</div>` : ''}</div>`;
    return `<div class="row" style="justify-content:space-between;align-items:center"><h1 style="font-size:32px">${t('adm.overview')}</h1>
      <button class="btn p" data-free>${PS.icon.rocket.replace('<svg', '<svg width="18" height="18"')} ${t('adm.free.btn')}</button></div>
    <p class="small mut" style="margin-top:-6px">${t('adm.free.p')}</p>
    <h2 class="adm-h">${t('adm.usersH')}</h2>
    <div class="grid kpis">
      ${kpi(now, t('adm.k.activeNow'), t('adm.k.activeSub', {a: active.length, t: trials.length}))}
      ${kpi(peak, t('adm.k.peak'), D.stats.peakAt ? t('adm.k.peakAt', {d: PS.date(D.stats.peakAt)}) : '')}
      ${kpi(max ? `${now} / ${max}` : '∞', t('adm.k.limit'), max ? `<div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, now / max * 100).toFixed(0)}%;background:${now >= max ? 'var(--claret)' : 'var(--teal)'}"></i></div>` : t('adm.k.noLimit'))}
      ${kpi(accs.length, t('adm.k.allAcc'), t('adm.k.pending', {n: accs.filter(a => a.status === 'pending').length}))}
    </div>
    <h2 class="adm-h">${t('adm.revH')}</h2>
    <div class="grid kpis">
      ${kpi(PS.money(Math.round(rev(thisM) * 100) / 100, pr.currency), t('adm.k.thisMonth'))}
      ${kpi(PS.money(Math.round(rev(thisM - 1) * 100) / 100, pr.currency), t('adm.k.lastMonth'))}
      ${kpi(PS.money(Math.round(total * 100) / 100, pr.currency), t('adm.k.total'), esc(otherTxt))}
      ${kpi(PS.money(Math.round(mrr), pr.currency), 'MRR', 'ARR ' + PS.money(Math.round(mrr * 12), pr.currency))}
    </div>
    <div class="grid g2" style="align-items:start;margin-top:20px">
      <div class="card"><h3>${t('adm.revChart')}</h3>
        <div class="revbars" role="img" aria-label="${esc(months.map(m => m.label + ': ' + PS.money(m.v, pr.currency)).join(', '))}">${months.map(m => `<div><span class="tiny">${m.v ? PS.money(Math.round(m.v), pr.currency) : ''}</span><i style="height:${(m.v / top * 100).toFixed(1)}%"></i><b class="tiny mut">${esc(m.label)}</b></div>`).join('')}</div></div>
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('adm.warnH')} <span class="tag ${W.some(x => x[0] === 'r') ? 'r' : ''}">${W.length}</span></h3></div>
        ${W.length ? `<ul class="warns">${W.map(([k, txt, go]) => `<li class="${k}"><span>${k === 'r' ? '⚠' : 'ℹ'}</span><div>${esc(txt)} <button class="lk small" data-at="${go}">${t('adm.view')} →</button></div></li>`).join('')}</ul>` : `<p class="mut">✓ ${t('adm.w.none')}</p>`}</div>
    </div>
    <div class="grid g2" style="align-items:start;margin-top:20px">
      <div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('adm.reqH')}</h3><span class="tag ${open ? 'r' : ''}">${t('adm.openN', {n: open})}</span></div>
        ${D.reqs.slice(0, 4).map(r => `<div class="ntf ${r.status === 'open' ? 'unread' : ''}"><span class="dot"></span><div><div><strong>${esc(r.name)}</strong> · ${esc(r.subject || r.message.slice(0, 60))}</div><div class="tiny mut">${PS.dt(r.ts)}</div></div></div>`).join('') || `<p class="mut">${t('adm.noReq')}</p>`}
        <button class="btn sm" data-at="requests" style="margin-top:10px">${t('adm.allReq')}</button></div>
      <div class="card"><h3>${t('adm.byPlan')}</h3>
        <div class="cmp">${byPlan.map(b => `<div class="r"><span>${t('plan.' + b.p.id)}</span><div class="bar"><i style="width:${(b.n / maxN * 100).toFixed(1)}%;background:var(--teal)"></i></div><strong style="text-align:end">${b.n}</strong></div>`).join('')}</div></div>
    </div>
    <div class="card" style="margin-top:20px"><h3>${t('adm.recent')}</h3>${payTable(pays.slice(0, 6), pr)}</div>`;
  };

  V.requests = (pr, accs, pays, c, D) => {
    const list = D.reqs.filter(r => reqFilter === 'all' || r.status === reqFilter);
    return `<div class="row" style="justify-content:space-between"><h1 style="font-size:32px">${t('adm.requests')}</h1>
      <div class="cycle" role="group">${['open', 'done', 'all'].map(k => `<button data-rf="${k}" class="${reqFilter === k ? 'on' : ''}">${t('adm.rf.' + k)}</button>`).join('')}</div></div>
      <p class="mut">${t('adm.requestsP')}</p>
      ${list.map(r => `<div class="card req ${r.status}"><div class="row" style="justify-content:space-between;align-items:flex-start">
        <div><strong>${esc(r.subject || t('adm.noSubject'))}</strong><div class="small mut">${esc(r.name)} · <a href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Re: ' + (r.subject || 'PriceScope'))}">${esc(r.email)}</a>${r.acc ? ` · <span class="tag">${t('adm.customer')}</span>` : ''} · ${PS.dt(r.ts)}</div></div>
        <span class="tag ${r.status === 'open' ? 'r' : ''}">${t('adm.rs.' + r.status)}</span></div>
        <p style="white-space:pre-wrap;margin:10px 0">${esc(r.message)}</p>
        <div class="row" style="gap:8px"><a class="btn sm p" href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Re: ' + (r.subject || 'PriceScope'))}">${t('adm.reply')}</a>
          <button class="btn sm" data-rs="${r.id}" data-to="${r.status === 'open' ? 'done' : 'open'}">${r.status === 'open' ? t('adm.markDone') : t('adm.reopen')}</button>
          <button class="btn sm" data-rd="${r.id}" aria-label="${t('delete')}">${t('delete')}</button></div></div>`).join('') || `<div class="card"><p class="mut" style="margin:0">${t('adm.noReq')}</p></div>`}`;
  };

  V.payout = (pr, accs, pays, c, D) => {
    const v = D.payout, f = (k, l, ty = 'text', ph = '', ac = 'off') => `<div><label for="po_${k}">${esc(l)}</label><input id="po_${k}" name="${k}" type="${ty}" value="${esc(v[k] || '')}" placeholder="${esc(ph)}" autocomplete="${ac}"></div>`;
    return `<h1 style="font-size:32px">${t('adm.payout')}</h1><p class="mut">${t('adm.payoutP')}</p>
    ${PS.shop.adminCard(pr, D)}
    <div class="grid g2" style="align-items:start">
      <form class="card" id="poForm">
        <h3>${t('adm.po.bank')}</h3>
        <div class="grid g2" style="gap:0 14px">
          ${f('holder', t('adm.po.holder'))}${f('company', t('adm.po.company'), 'text', '', 'organization')}
          ${f('iban', 'IBAN', 'text', 'TR00 0000 0000 0000 0000 0000 00')}${f('bank', t('adm.po.bankName'))}
          ${f('swift', 'SWIFT / BIC')}${f('currency', t('adm.cur'), 'text', 'USD / TRY / EUR')}
        </div>
        <h3 style="margin-top:18px">${t('adm.po.invoice')}</h3>
        <div class="grid g2" style="gap:0 14px">
          ${f('taxOffice', t('adm.po.taxOffice'))}${f('taxNo', t('adm.po.taxNo'))}
          ${f('invoiceEmail', t('adm.po.invoiceEmail'), 'email', '', 'email')}${f('stripeEmail', t('adm.po.stripe'), 'email')}
        </div>
        <label for="po_address">${t('ct.address')}</label><textarea id="po_address" name="address" rows="2">${esc(v.address || '')}</textarea>
        <button class="btn p" type="submit" style="margin-top:14px">${t('save')}</button><div class="err" id="poErr" role="alert"></div>
        ${v.updated ? `<p class="tiny mut" style="margin:8px 0 0">${t('adm.po.updated', {d: PS.dt(v.updated)})}</p>` : ''}
      </form>
      <div>
      <form class="card" id="pmForm"><h3>${t('adm.pm.h')}</h3><p class="small mut">${t('adm.pm.p')}</p>
        <label for="pm_payee">${t('adm.pm.payee')}</label><input id="pm_payee" name="payee" maxlength="120" value="${esc(D.payment.payee || '')}" placeholder="${esc(v.company || v.holder || 'PriceScope')}">
        <label class="row" style="font-weight:600;gap:8px;margin-top:12px"><input type="checkbox" name="card" ${D.payment.card !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.pm.card')}</label>
        <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="transfer" ${D.payment.transfer ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.pm.transfer')}</label>
        <div class="grid g2" style="gap:0 14px">
          <div><label for="pm_holder">${t('adm.po.holder')}</label><input id="pm_holder" name="holder" maxlength="120" value="${esc(D.payment.holder || '')}" autocomplete="off"></div>
          <div><label for="pm_bank">${t('adm.po.bankName')}</label><input id="pm_bank" name="bank" maxlength="80" value="${esc(D.payment.bank || '')}" autocomplete="off"></div>
        </div>
        <label for="pm_iban">IBAN</label><input id="pm_iban" name="iban" value="${esc(D.payment.iban || '')}" placeholder="TR00 0000 0000 0000 0000 0000 00" autocomplete="off">
        <label for="pm_note">${t('adm.pm.note')}</label><textarea id="pm_note" name="note" rows="2" maxlength="400">${esc(D.payment.note || '')}</textarea>
        <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('save')}</button>${v.iban ? `<button class="btn" type="button" id="pmCopy">${t('adm.pm.useMine')}</button>` : ''}</div>
        <div class="err" id="pmErr" role="alert"></div>
        <p class="tiny mut" style="margin:8px 0 0">${t('adm.pm.public')}</p>
      </form>
      ${(() => { const pd = D.payment.paddle || {}, on = PS.paddleActive(D.payment);
        return `<form class="card" id="pdForm"><h3>💳 Paddle</h3><p class="small mut">${t('pd.p')}</p>
        <p class="small"><span class="tag ${on ? '' : 'r'}">${on ? t('pd.on', {e: pd.env === 'production' ? t('pd.prod') : t('pd.sandbox'), n: Object.keys(pd.prices || {}).length}) : t('pd.off')}</span></p>
        <ol class="steps-ol small"><li>${t('pd.s1')}</li><li>${t('pd.s2')}</li><li>${t('pd.s3')}</li><li>${t('pd.s4')}</li></ol>
        <label for="pd_env">${t('pd.env')}</label><select id="pd_env" name="env"><option value="sandbox" ${pd.env !== 'production' ? 'selected' : ''}>${t('pd.sandbox')}</option><option value="production" ${pd.env === 'production' ? 'selected' : ''}>${t('pd.prod')}</option></select>
        <label for="pd_token">${t('pd.token')}</label><input id="pd_token" name="token" value="${esc(pd.token || '')}" placeholder="test_… / live_…" autocomplete="off" spellcheck="false">
        <label for="pd_key">${t('pd.key')}</label><input id="pd_key" name="apiKey" type="password" placeholder="${D.pdSaved ? t('pd.keySaved') : 'pdl_…'}" autocomplete="off" spellcheck="false">
        <label class="row" style="font-weight:600;gap:8px;margin-top:10px"><input type="checkbox" name="enabled" ${pd.enabled !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('pd.enable')}</label>
        <div class="row" style="margin-top:12px;gap:8px"><button class="btn p" type="submit">${t('pd.save')}</button>${on ? `<button class="btn" type="button" id="pdOff">${t('pd.turnOff')}</button>` : ''}</div>
        <div class="err" id="pdErr" role="alert"></div>
        <p class="tiny mut" style="margin:8px 0 0">${t('pd.note')}</p></form>`; })()}
      <div class="card"><h3>${t('adm.po.howH')}</h3>
        <p class="small"><span class="tag ${PS.api.live ? '' : 'r'}">${PS.api.live ? t('adm.po.live') : t('adm.po.test')}</span></p>
        <ol class="steps-ol small"><li>${t('adm.po.h1')}</li><li>${t('adm.po.h2')}</li><li>${t('adm.po.h3')}</li><li>${t('adm.po.h4')}</li></ol>
        <p class="tiny mut">${t('adm.po.private')}</p></div></div>
    </div>`;
  };

  V.codes = (pr, accs, pays, c, D) => `<h1 style="font-size:32px">${t('adm.codes')}</h1><p class="mut">${t('x.ad.codesP')}</p>
    <div class="grid g2" style="align-items:start"><form class="card" id="cdForm" novalidate><h3>${t('x.ad.codeNew')}</h3>
      <label for="cd_code">${t('x.code')}</label><input id="cd_code" name="code" maxlength="30" autocomplete="off" style="text-transform:uppercase" placeholder="WELCOME20">
      <div class="grid g2" style="gap:0 12px"><div><label for="cd_pct">${t('adm.lo.pct')}</label><input id="cd_pct" name="pct" type="number" min="1" max="90" value="20"></div><div><label for="cd_m">${t('adm.lo.months')}</label><input id="cd_m" name="months" type="number" min="1" max="24" value="3"></div>
      <div><label for="cd_x">${t('x.ad.max')}</label><input id="cd_x" name="max" type="number" min="0" value="0"></div><div><label for="cd_e">${t('x.ad.until')}</label><input id="cd_e" name="expires" type="date"></div></div>
      <div class="err" role="alert"></div><button class="btn p" type="submit">${t('save')}</button></form>
    <div class="card"><h3>${t('adm.codes')}</h3><div class="scroll"><table class="stack"><tbody>${D.codes.map(x => `<tr><td><code><strong>${esc(x.code)}</strong></code></td><td>−${PS.num(x.pct, x.pct % 1 ? 1 : 0)}% × ${x.months}</td><td>${x.uses} / ${x.max || '∞'}</td><td class="small">${x.expires ? PS.date(x.expires) : '–'}</td>
      <td><span class="tag ${x.active ? '' : 'r'}">${t(x.active ? 'x.ad.on' : 'x.ad.off')}</span></td><td><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" data-cdt="${esc(x.code)}">${t(x.active ? 'x.ad.turnOff' : 'x.ad.turnOn')}</button><button class="btn sm" data-cdd="${esc(x.code)}" aria-label="${t('delete')} ${esc(x.code)}">×</button></div></td></tr>`).join('') || `<tr><td class="mut">${t('x.none')}</td></tr>`}</tbody></table></div></div></div>`;
  V.news = (pr, accs, pays, c, D) => { const n = D.news; return `<h1 style="font-size:32px">${t('adm.news')}</h1><p class="mut">${t('x.ad.newsP')}</p>
    <form class="card" id="nwForm" style="max-width:640px"><label for="nw_t">${t('x.ad.text')}</label><textarea id="nw_t" name="text" rows="3" maxlength="400">${esc(n.text || '')}</textarea>
      <div class="grid g2" style="gap:0 12px"><div><label for="nw_l">${t('x.ad.kind')}</label><select id="nw_l" name="level"><option value="info">${t('x.ad.info')}</option><option value="warn" ${n.level === 'warn' ? 'selected' : ''}>${t('x.ad.warn')}</option></select></div><div><label for="nw_u">${t('x.ad.until')}</label><input id="nw_u" name="until" type="date" value="${n.until ? new Date(n.until).toISOString().slice(0, 10) : ''}"></div></div>
      <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="on" ${n.on ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('x.ad.show')}</label><button class="btn p" type="submit" style="margin-top:12px">${t('save')}</button></form>`; };
  V.health = (pr, accs, pays, c, D) => { const h = D.health; if (!h) return `<h1 style="font-size:32px">${t('adm.health')}</h1><div class="notice">${t('x.e.live_only')}</div>`;
    const last = h.runs[0], company = id => accs.find(a => a.id === id)?.company || t('x.ad.own'), k = (v, l, bad) => `<div class="card kpi"><div class="v ${bad ? 'up' : ''}">${v}</div><div class="l">${l}</div></div>`;
    const tb = (cols, rows) => `<div class="scroll"><table><thead><tr>${cols.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="mut">${t('x.none')}</td></tr>`}</tbody></table></div>`;
    return `<h1 style="font-size:32px">${t('adm.health')}</h1><div class="grid kpis">${k(last ? PS.dt(last.t) : '–', t('x.ad.lastRun'), !last)}${k(PS.num(h.links), t('x.ad.links'))}${k(h.links ? PS.num((h.links - h.bad) / h.links * 100, 0) + '%' : '–', t('x.ad.okRate'), h.links && h.bad / h.links > .3)}${k(PS.shopifyOn(D.payment) ? '✓' : '–', 'Shopify')}${k(D.chan?.email ? '✓' : '–', t('x.ad.email'))}${k(D.chan?.push ? '✓' : '–', t('push.h'))}</div>
    <div class="card" style="margin-top:20px"><h3>${t('x.ad.runs')}</h3>${tb([t('adm.date'), t('adm.kind'), t('adm.customers'), t('x.ad.checked'), t('x.ad.found'), t('x.chg'), t('x.ad.errs'), t('x.ad.secs')], h.runs.map(r => [PS.dt(r.t), t(r.kind === 'manual' ? 'x.ad.manual' : 'x.ad.sched'), r.accounts, r.checked, r.found, r.changes, r.errors ? `<span class="tag r">${r.errors}</span>` : 0, r.end ? PS.num((r.end - r.t) / 1000, 0) : '–']))}</div>
    <div class="card" style="margin-top:20px"><h3>${t('x.ad.errH')}</h3>${tb([t('adm.date'), t('co.company'), t('col.status'), t('x.ad.reason')], h.errors.map(e => [PS.dt(e.t), esc(company(e.account_id)), `<span class="tag r">${t('x.st.' + e.status)}</span>`, `<span class="small">${esc(e.error)}</span>`]))}</div>
    <div class="card" style="margin-top:20px"><h3>${t('x.t.log')}</h3>${tb([t('adm.date'), t('x.t.who'), t('x.t.what')], h.audit.map(l => [PS.dt(l.ts), esc(l.actor), esc(PS.auditText(l))]))}</div>`; };

  const payTable = (pays, pr) => pays.length ? `<div class="scroll"><table class="stack"><thead><tr><th>${t('adm.date')}</th><th>${t('co.company')}</th><th>${t('co.plan')}</th><th>${t('cycle')}</th><th>${t('adm.kind')}</th><th class="n">${t('bill.amount')}</th></tr></thead><tbody>
    ${pays.map(p => `<tr><td>${PS.dt(p.ts)}</td><td>${esc(p.company)}</td><td>${t('plan.' + p.plan)}</td><td>${t('cycle.' + p.cycle)}</td><td>${t('adm.k.' + p.kind)}</td><td class="n">${PS.money(p.amount, p.currency)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="mut">${t('adm.noPay')}</p>`;

  V.pricing = pr => `<h1 style="font-size:32px">${t('adm.pricing')}</h1><p class="mut">${t('adm.pricingP')}</p>
    <form id="prForm" class="card">
      <div class="grid g4" style="gap:12px">
        <div><label for="prCur">${t('adm.cur')}</label><input id="prCur" name="cur" value="${esc(pr.currency)}" maxlength="6"></div>
        <div><label for="prTrial">${t('adm.trialDays')}</label><input id="prTrial" name="trial" type="number" min="0" max="90" value="${pr.trialDays}"></div>
        <div><label for="prWas">${t('adm.compareAdd')}</label><input id="prWas" name="was" type="number" min="0" step="0.01" value="${pr.compareAdd ?? 5}"></div>
      </div>
      <div class="grid g3" style="margin-top:18px">${pr.plans.map(p => `<fieldset class="card" style="margin:0">
        <legend style="font-weight:800;font-size:18px;padding:0 6px">${t('plan.' + p.id)}</legend>
        <div class="grid g2" style="gap:10px">
          <div><label for="m_${p.id}">${t('adm.monthly')}</label><input id="m_${p.id}" name="m_${p.id}" type="number" min="0" step="0.01" value="${p.monthly}"></div>
          <div><label for="y_${p.id}">${t('adm.yearly')}</label><input id="y_${p.id}" name="y_${p.id}" type="number" min="0" step="0.01" value="${PS.yearPrice(p)}"></div>
        </div>
        <p class="small" style="margin:8px 0 0" data-save="${p.id}"></p>
        <div class="grid g2" style="gap:10px">
          <div><label for="p_${p.id}">${t('adm.prodLimit')}</label><input id="p_${p.id}" name="p_${p.id}" type="number" min="1" value="${p.products}"></div>
          <div><label for="c_${p.id}">${t('adm.compLimit')}</label><input id="c_${p.id}" name="c_${p.id}" type="number" min="1" value="${p.competitors}"></div>
        </div>
        <label for="t_${p.id}">${t('x.ad.members')}</label><input id="t_${p.id}" name="t_${p.id}" type="number" min="1" max="1000" value="${PS.teamLimit(p)}">
        <label for="f_${p.id}">${t('adm.freq')}</label><select id="f_${p.id}" name="f_${p.id}">${['daily','hourly','15min'].map(f => `<option value="${f}" ${p.freq === f ? 'selected' : ''}>${t('pf.freq.' + f)}</option>`).join('')}</select>
        <div style="margin-top:10px">${PS.FEATURES.map(f => `<label class="row" style="font-weight:400;gap:8px;margin:6px 0"><input type="checkbox" name="x_${p.id}_${f}" ${PS.has(p, f) ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.feat.' + f)}</label>`).join('')}</div>
        <label for="e_${p.id}">${t('adm.extras')}</label><textarea id="e_${p.id}" name="e_${p.id}" rows="3" placeholder="${t('adm.extrasPh')}">${PS.esc((p.extras || []).join('\n'))}</textarea>
        <label class="row" style="font-weight:600;gap:8px"><input type="radio" name="rec" value="${p.id}" ${p.recommended ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('plan.recommended')}</label>
      </fieldset>`).join('')}</div>
      <fieldset class="card" style="margin:18px 0 0"><legend style="font-weight:800;font-size:18px;padding:0 6px">🚀 ${t('adm.su.h')}</legend>
        <p class="small mut" style="margin-top:0">${t('adm.su.p')}</p>
        <div class="grid g4" style="gap:12px;align-items:end">
          <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="su_on" ${pr.startup?.enabled ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.su.on')}</label>
          <div><label for="su_plan">${t('co.plan')}</label><select id="su_plan" name="su_plan">${pr.plans.map(p => `<option value="${p.id}" ${(pr.startup?.plan || 'pro') === p.id ? 'selected' : ''}>${t('plan.' + p.id)}</option>`).join('')}</select></div>
          <div><label for="su_m">${t('adm.su.price')}</label><input id="su_m" name="su_m" type="number" min="0" step="0.01" value="${pr.startup?.monthly ?? 22.99}"></div>
          <div><label for="su_max">${t('adm.su.max')}</label><input id="su_max" name="su_max" type="number" min="1" max="120" step="1" value="${pr.startup?.maxMonths ?? 24}"></div>
        </div></fieldset>
      <fieldset class="card" style="margin:18px 0 0"><legend style="font-weight:800;font-size:18px;padding:0 6px">🎉 ${t('adm.lo.h')}</legend>
        <p class="small mut" style="margin-top:0">${t('adm.lo.p')}</p><p class="small" style="font-weight:700">${t('lo.left', {n: PS.launchSpots})} / ${pr.launch.limit}</p>
        <div class="grid g4" style="gap:12px;align-items:end">
          <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="lo_on" ${pr.launch?.enabled !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.su.on')}</label>
          <div><label for="lo_pct">${t('adm.lo.pct')}</label><input id="lo_pct" name="lo_pct" type="number" min="1" max="90" step="1" value="${pr.launch?.pct ?? 10}"></div>
          <div><label for="lo_m">${t('adm.lo.months')}</label><input id="lo_m" name="lo_m" type="number" min="1" max="12" step="1" value="${pr.launch?.months ?? 3}"></div>
          <div><label for="lo_lim">${t('adm.lo.limit')}</label><input id="lo_lim" name="lo_lim" type="number" min="0" step="1" value="${pr.launch?.limit ?? 100}"></div>
          <div style="grid-column:1/-1"><span class="small" style="font-weight:600">${t('adm.lo.plans')}</span><div class="row" style="gap:16px;margin-top:6px">${pr.plans.map(p => `<label class="row" style="font-weight:400;gap:8px"><input type="checkbox" name="lo_plan" value="${p.id}" ${(pr.launch?.plans || []).includes(p.id) ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('plan.' + p.id)}</label>`).join('')}</div></div>
        </div></fieldset>
      <fieldset class="card" style="margin:18px 0 0"><legend style="font-weight:800;font-size:18px;padding:0 6px">🌍 ${t('adm.ct.h')}</legend>
        <p class="small mut" style="margin-top:0">${t('adm.ct.p')}</p>
        <div class="grid g3" style="gap:12px;align-items:end">
          <label class="row" style="font-weight:600;gap:8px"><input type="checkbox" name="ct_on" ${pr.country?.enabled !== false ? 'checked' : ''} style="width:20px;min-height:20px"> ${t('adm.ct.on')}</label>
          <div><label for="ct_code">${t('co.country')}</label><input id="ct_code" name="ct_code" maxlength="2" value="${PS.esc(pr.country?.code || 'TR')}" style="text-transform:uppercase"></div>
          <div><label for="ct_pct">${t('adm.lo.pct')}</label><input id="ct_pct" name="ct_pct" type="number" min="0" max="50" step="0.5" value="${pr.country?.pct ?? 2}"></div>
        </div></fieldset>
      <div class="row" style="margin-top:16px"><button class="btn p" type="submit">${t('adm.savePrices')}</button><button class="btn" type="button" id="prReset">${t('adm.resetPrices')}</button></div>
      <p class="tiny mut" style="margin:10px 0 0">${t('adm.pricingNote')}</p>
      <p class="tiny mut" style="margin:6px 0 0">${t('adm.compareNote')}</p>
    </form>`;

  V.customers = (pr, accs) => `<h1 style="font-size:32px">${t('adm.customers')}</h1>
    <input id="custQ" placeholder="${t('adm.search')}" aria-label="${t('adm.search')}" style="max-width:360px;margin-bottom:14px">
    <div class="card"><div class="scroll"><table class="stack" id="custTbl"><thead><tr><th>${t('co.company')}</th><th>${t('co.email')}</th><th>${t('co.plan')}</th><th>${t('cycle')}</th><th class="n">${t('bill.amount')}</th><th>${t('bill.status')}</th><th>${t('adm.joined')}</th><th></th></tr></thead><tbody>
    ${accs.map(a => `<tr data-q="${esc((a.company + ' ' + a.email).toLowerCase())}"><td><strong>${esc(a.company)}</strong><div class="tiny mut">${esc(a.name)}${a.team > 1 ? ' · 👥 ' + a.team : ''}</div>${a.payMethod === 'transfer' ? `<span class="tag">${t('pay.mTransfer')} · ${PS.payRef(a)}</span>` : ''}${a.launch ? ` <span class="tag">🎉 −${a.launch.pct}% · ${PS.date(a.launch.until)}</span>` : ''}
        ${a.startup ? `<div class="stadm"><span class="tag ${a.startup.status === 'pending' ? 'r' : ''}">🚀 ${t('adm.su.' + a.startup.status)}</span>
          <div class="tiny mut">${t('co.stFounded')}: ${esc(a.startup.founded || '')} · ${esc(a.startup.regNo || '')}${a.startup.proofUrl ? ` · <a href="${esc(a.startup.proofUrl)}" target="_blank" rel="noopener noreferrer">${t('adm.su.proof')}</a>` : ''}</div>
          ${a.startup.status !== 'approved' ? `<button class="btn sm p" data-sua="${a.id}" data-ok="1">${t('adm.su.approve')}</button>` : ''}${a.startup.status !== 'rejected' ? ` <button class="btn sm" data-sua="${a.id}" data-ok="0">${t('adm.su.reject')}</button>` : ''}</div>` : ''}</td><td class="small">${esc(a.email)}</td>
      <td><select data-plan="${a.id}" style="width:auto;min-height:36px;padding:4px 8px" aria-label="${t('co.plan')}">${pr.plans.map(p => `<option value="${p.id}" ${p.id === a.plan ? 'selected' : ''}>${t('plan.' + p.id)}</option>`).join('')}</select></td>
      <td>${t('cycle.' + a.cycle)}</td><td class="n">${PS.money(a.amount, a.currency)}</td><td><span class="tag ${a.status === 'active' || a.status === 'trial' ? '' : 'r'}">${t('st.' + a.status)}</span>${a.payMethod === 'transfer' && ['pending', 'trial'].includes(a.status) ? `<div><button class="btn sm p" data-paid="${a.id}" style="margin-top:6px">${t('adm.pm.received')}</button></div>` : ''}${a.status === 'trial' && a.trialEnds ? `<div class="tiny mut">${t('trial.until', {d: PS.date(a.trialEnds)})}</div>` : ''}</td><td class="small">${PS.date(a.created)}</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" data-sus="${a.id}">${a.status === 'suspended' ? t('adm.activate') : t('adm.suspend')}</button><button class="btn sm" data-rm="${a.id}" aria-label="${t('delete')}">×</button></div></td></tr>`).join('') || `<tr><td colspan="8" class="mut">${t('adm.noCust')}</td></tr>`}
    </tbody></table></div></div>`;

  V.payments = (pr, accs, pays) => {
    const total = pays.filter(p => PS.curSym(p.currency) === PS.curSym(pr.currency)).reduce((s, p) => s + p.amount, 0);
    return `<h1 style="font-size:32px">${t('adm.payments')}</h1><p class="mut">${t('adm.payTotal', {n: pays.length, s: PS.money(total, pr.currency)})}</p><div class="card">${payTable(pays, pr)}</div>`;
  };

  V.contact = (pr, accs, pays, c) => `<h1 style="font-size:32px">${t('adm.contact')}</h1><p class="mut">${t('adm.contactP')}</p>
    <form class="card" id="ctForm" style="max-width:720px"><div class="grid g2" style="gap:4px 16px">
      ${[['email', 'email', t('ct.email')], ['phone', 'tel', t('ct.phone')], ['whatsapp', 'tel', 'WhatsApp'], ['address', 'text', t('ct.address')], ['hours', 'text', t('ct.hours')],
         ['instagram', 'url', 'Instagram (https://…)'], ['linkedin', 'url', 'LinkedIn (https://…)'], ['x', 'url', 'X (https://…)']]
        .map(([k, ty, l]) => `<div><label for="ct_${k}">${esc(l)}</label><input id="ct_${k}" name="${k}" type="${ty}" value="${esc(c[k] || '')}"></div>`).join('')}
    </div><button class="btn p" type="submit" style="margin-top:16px">${t('save')}</button>
    <p class="tiny mut" style="margin:10px 0 0">${t('adm.contactNote')}</p></form>`;

  V.settings = (pr, accs, pays, c, D) => `<h1 style="font-size:32px">${t('adm.settings')}</h1>
    <div class="grid g2" style="align-items:start">
      <form class="card" id="unForm"><h3>${t('adm.un.h')}</h3><p class="small mut">${t('adm.un.p')}</p>
        <label for="unNew">${t('adm.user')}</label><input id="unNew" name="user" value="${PS.esc(D.adminUser)}" autocomplete="off" minlength="4">
        <button class="btn p" type="submit" style="margin-top:12px">${t('save')}</button><div class="err" id="unErr"></div></form>
      <form class="card" id="pwForm"><h3>${t('adm.changePw')}</h3>${PS.api.live ? `<p class="small mut">${t('adm.pwLive')}</p>` : ''}
        <label for="pwNew">${t('adm.newPw')}</label><input id="pwNew" name="pw" type="password" minlength="8" autocomplete="new-password">
        <button class="btn p" type="submit" style="margin-top:12px">${t('save')}</button><div class="err" id="pwErr"></div></form>
      <form class="card" id="limForm"><h3>${t('adm.limitH')}</h3><p class="small mut">${t('adm.limitP')}</p>
        <label for="limMax">${t('adm.limitMax')}</label><input id="limMax" name="max" type="number" min="0" step="1" value="${+D.limits.maxCustomers || 0}">
        <button class="btn p" type="submit" style="margin-top:12px">${t('save')}</button></form>
      <div class="card"><h3>${t('adm.data')}</h3><p class="small mut">${t('adm.dataP', {m: t('app.storage.' + PS.api.mode())})}</p>
        ${PS.api.wipe ? `<button class="btn c" id="wipe">${t('adm.wipe')}</button>` : `<p class="small">${t('adm.liveData')}</p>`}</div>
    </div>`;

  const draw = async () => {
    const [pr, all, pays, c, reqs, stats, limits, payout] = await Promise.all([PS.getPricing(), PS.api.listAccounts(), PS.api.listPayments(), PS.api.getContact(),
      PS.api.listRequests(), PS.api.getAdmin('stats'), PS.api.getAdmin('limits'), PS.api.getAdmin('payout')]);
    await PS.loadLaunch();
    const payment = await PS.api.getPayment().catch(() => ({ ...PS.DEFAULT_PAYMENT }));
    const accs = all.filter(a => !a.comp); // the admin's own free account is not a customer
    const adminUser = await PS.api.adminUser().catch(() => '');
    const spAdmin = await PS.api.getAdmin('shopify').catch(() => ({}));
    const pdSaved = !!(await PS.api.getAdmin('paddle').catch(() => ({})))?.apiKey;
    const [codes, news, health, chan] = await Promise.all([atab === 'codes' ? PS.api.listCodes() : [], atab === 'news' ? PS.api.getNews() : {}, atab === 'health' ? PS.api.health() : null, atab === 'health' ? PS.api.channels().catch(() => null) : null]);
    const D = { spAdmin, codes, news, health, chan, accs, reqs, stats, limits, payout, payment, adminUser, pdSaved };
    PS.currency = pr.currency;
    const badge = { requests: reqs.filter(r => r.status === 'open').length, overview: warnings(D).filter(w => w[0] === 'r').length };
    root().innerHTML = head() + `<div class="shell"><nav class="side" aria-label="admin">${TABS.map(([k, ic]) => `<button data-at="${k}" class="${atab === k ? 'on' : ''}">${PS.icon[ic]}<span>${t('adm.' + k)}</span>${badge[k] ? `<span class="cnt">${badge[k]}</span>` : ''}</button>`).join('')}</nav>
      <main class="main">${V[atab](pr, accs, pays, c, D)}</main></div>`;
    bind(pr, accs, D);
    PS.sideArrows(root());
  };

  const bind = (pr, accs, D) => {
    const el = root();
    PS.bindTools(el);
    el.querySelector('#goHome').addEventListener('click', () => { atab = 'overview'; draw(); window.scrollTo?.({ top: 0 }); });
    el.querySelector('[data-free]')?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      try{ await PS.api.adminFreeAccount(); PS.toast(t('adm.free.ok')); PS.go('app'); }
      catch(x){ console.error(x); PS.toast(t('err.save')); e.currentTarget && (e.currentTarget.disabled = false); } });
    el.querySelectorAll('[data-sua]').forEach(b => b.addEventListener('click', async () => {
      const ok = b.dataset.ok === '1', a = accs.find(x => x.id === b.dataset.sua); if (!a) return;
      if (!(await PS.confirm(t(ok ? 'adm.su.approve' : 'adm.su.reject'), t(ok ? 'adm.su.approveQ' : 'adm.su.rejectQ', {c: a.company, a: PS.money(pr.startup?.monthly, pr.currency)})))) return;
      try{ await PS.api.adminUpdate(a.id, { startup: ok ? 'approved' : 'rejected' }); PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } draw(); }));
    el.querySelectorAll('[data-paid]').forEach(b => b.addEventListener('click', async () => {
      const a = accs.find(x => x.id === b.dataset.paid); if (!a) return;
      if (!(await PS.confirm(t('adm.pm.received'), t('adm.pm.receivedQ', {c: a.company, r: PS.payRef(a)})))) return;
      try{ await PS.api.adminUpdate(a.id, { status: 'active' }); PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } draw(); }));
    // customer payment page (public)
    el.querySelector('#pmCopy')?.addEventListener('click', () => { const f2 = el.querySelector('#pmForm');
      f2.holder.value = D.payout.holder || D.payout.company || ''; f2.iban.value = D.payout.iban || ''; f2.bank.value = D.payout.bank || ''; if (!f2.payee.value) f2.payee.value = D.payout.company || D.payout.holder || ''; });
    el.querySelector('#pmForm')?.addEventListener('submit', async e => { e.preventDefault();
      const f2 = e.target, err = el.querySelector('#pmErr'); err.textContent = '';
      const v = { payee: f2.payee.value.trim(), card: f2.card.checked, transfer: f2.transfer.checked, holder: f2.holder.value.trim(), bank: f2.bank.value.trim(), iban: f2.iban.value.trim(), note: f2.note.value.trim() };
      if (v.iban){ v.iban = v.iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim(); if (!ibanOk(v.iban)) return err.textContent = t('adm.po.ibanErr'); }
      if (!v.card && !v.transfer) return err.textContent = t('adm.pm.errNone');
      if (v.transfer && (!v.iban || !v.holder)) return err.textContent = t('adm.pm.errIban');
      try{ await PS.api.savePayment({ ...D.payment, ...v }); PS.toast(t('saved')); draw(); }catch{ err.textContent = t('err.save'); } });
    PS.shop.bindAdmin(el, pr, D, draw);
    el.querySelector('#pdForm')?.addEventListener('submit', async e => { e.preventDefault();
      const f2 = e.target, err = el.querySelector('#pdErr'); err.textContent = '';
      if (!PS.api.live || !PS.api.paddleSetup) return err.textContent = t('pd.liveOnly');
      const o = { env: f2.env.value, token: f2.token.value.trim(), apiKey: f2.apiKey.value.trim(), enabled: f2.enabled.checked };
      if (!/^(live|test)_\w{10,}$/.test(o.token)) return err.textContent = t('pd.e.token');
      if ((o.env === 'production') !== o.token.startsWith('live_')) return err.textContent = t('pd.e.env');
      if (!o.apiKey && !D.pdSaved) return err.textContent = t('pd.e.key');
      const b = f2.querySelector('button[type=submit]'); b.disabled = true; b.textContent = t('pd.working');
      try{ const r = await PS.api.paddleSetup(o); PS.toast(t('pd.done', {n: r.prices, d: r.discounts})); draw(); }
      catch(x){ err.textContent = t({ paddle_token: 'pd.e.token', paddle_env_mismatch: 'pd.e.env', paddle_api_missing: 'pd.e.key' }[x.code] || 'pd.e.setup') + (x.detail ? ' (' + x.detail + ')' : ''); b.disabled = false; b.textContent = t('pd.save'); } });
    el.querySelector('#pdOff')?.addEventListener('click', async () => { if (!(await PS.confirm('Paddle', t('pd.offQ')))) return; try{ await PS.api.paddleOff(); PS.toast(t('saved')); draw(); }catch{ PS.toast(t('err.save')); } });
    el.querySelector('#admApp')?.addEventListener('click', async e => { e.currentTarget.disabled = true;
      try{ await PS.api.adminFreeAccount(); PS.go('app'); }catch(x){ console.error(x); PS.toast(t('err.save')); e.currentTarget && (e.currentTarget.disabled = false); } });
    el.querySelector('#admOut')?.addEventListener('click', async () => { await PS.api.adminLogout(); PS.render(); });
    el.querySelectorAll('[data-at]').forEach(b => b.addEventListener('click', () => { atab = b.dataset.at; draw(); }));
    // simulator
    const sim = () => { const n = +el.querySelector('#simN').value || 0, p = pr.plans.find(x => x.id === el.querySelector('#simP').value);
      el.querySelector('#simOut').innerHTML = `<div class="big">${PS.money(n * p.monthly, pr.currency)}</div><div class="small mut">${t('adm.simRes', {n, p: t('plan.' + p.id), y: PS.money(n * p.monthly * 12, pr.currency)})}</div>`; };
    if (el.querySelector('#simN')){ el.querySelector('#simN').addEventListener('input', sim); el.querySelector('#simP').addEventListener('change', sim); sim(); }
    // pricing editor
    const f = el.querySelector('#prForm');
    if (f){
      const live = () => pr.plans.forEach(p => {
        const m = +f['m_' + p.id].value || 0, y = +f['y_' + p.id].value || 0, cur = f.cur.value || pr.currency;
        const pct = m ? Math.round((1 - y / (m * 12)) * 100) : 0;
        el.querySelector(`[data-save="${p.id}"]`).textContent = t('adm.saveLine', {full: PS.money(m * 12, cur), y: PS.money(y, cur), pm: PS.money(Math.round(y / 12 * 100) / 100, cur), pct});
      });
      f.addEventListener('input', live); live();
      f.addEventListener('submit', async e => { e.preventDefault();
        const np = { v: 2, rev: pr.rev || 5, country: { enabled: f.ct_on.checked, code: /^[A-Za-z]{2}$/.test(f.ct_code.value.trim()) ? f.ct_code.value.trim().toUpperCase() : 'TR', pct: Math.min(50, Math.max(0, Math.round((+f.ct_pct.value || 0) * 2) / 2)) }, launch: { enabled: f.lo_on.checked, pct: Math.min(90, Math.max(1, Math.round(+f.lo_pct.value || 10))), months: Math.min(12, Math.max(1, Math.round(+f.lo_m.value || 3))), limit: Math.max(0, Math.round(+f.lo_lim.value || 0)), plans: new FormData(f).getAll('lo_plan') }, startup: { enabled: f.su_on.checked, plan: f.su_plan.value, monthly: Math.max(0, +f.su_m.value || 0), maxMonths: Math.min(120, Math.max(1, Math.round(+f.su_max.value || 24))) }, currency: (f.cur.value || '$').trim(), trialDays: Math.min(90, Math.max(0, Math.round(+f.trial.value || 0))), compareAdd: Math.max(0, +f.was.value || 0),
          plans: pr.plans.map(p => ({ ...p, monthly: Math.max(0, +f['m_' + p.id].value || 0), yearly: Math.max(0, +f['y_' + p.id].value || 0),
            products: +f['p_' + p.id].value || p.products, competitors: +f['c_' + p.id].value || p.competitors, members: Math.max(1, +f['t_' + p.id].value || PS.teamLimit(p)), freq: f['f_' + p.id].value,
            features: Object.fromEntries(PS.FEATURES.map(x => [x, f['x_' + p.id + '_' + x].checked])), extras: f['e_' + p.id].value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12).map(x => x.slice(0, 120)), recommended: f.rec.value === p.id })) };
        try{ await PS.api.savePricing(np); PS.toast(t('adm.pricesSaved')); draw(); }catch{ PS.toast(t('err.save')); } });
      el.querySelector('#prReset').addEventListener('click', async () => { if (await PS.confirm(t('adm.resetPrices'), t('adm.resetQ'))){ await PS.api.savePricing(JSON.parse(JSON.stringify(PS.DEFAULT_PRICING))); draw(); } });
    }
    // customers
    el.querySelector('#custQ')?.addEventListener('input', e => { const q = e.target.value.toLowerCase(); el.querySelectorAll('#custTbl tbody tr[data-q]').forEach(r => r.classList.toggle('hide', !r.dataset.q.includes(q))); });
    el.querySelectorAll('[data-plan]').forEach(s => s.addEventListener('change', async () => {
      try{ await PS.api.adminUpdate(s.dataset.plan, { plan: s.value }); PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } draw(); }));
    el.querySelectorAll('[data-sus]').forEach(b => b.addEventListener('click', async () => {
      const a = accs.find(x => x.id === b.dataset.sus); if (!a) return;
      const status = a.status === 'suspended' ? (a.trialEnds > Date.now() ? 'trial' : 'active') : 'suspended';
      const sus = status === 'suspended';
      if (!(await PS.confirm(t(sus ? 'adm.suspend' : 'adm.activate') + ': ' + a.company, t(sus ? 'adm.susQ' : 'adm.actQ', {c: a.company})))) return;
      try{ await PS.api.adminUpdate(a.id, { status }); }catch{ PS.toast(t('err.save')); } draw(); }));
    el.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', async () => {
      const a = accs.find(x => x.id === b.dataset.rm); if (!a) return;
      if (!(await PS.confirm(t('delete') + ': ' + a.company, t('adm.delQ2', {c: a.company, e: a.email})))) return;
      try{ await PS.api.adminDelete(a.id); }catch{ PS.toast(t('err.save')); } draw(); }));
    // discount codes
    const cdSave = async c => { try{ await PS.api.saveCode(c); PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } draw(); };
    el.querySelector('#cdForm')?.addEventListener('submit', e => { e.preventDefault(); const f = e.target, code = f.code.value.trim().toUpperCase(), pct = +f.pct.value, months = Math.round(+f.months.value), er = f.querySelector('.err');
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return er.textContent = t('x.ad.codeErr'); if (!(pct > 0 && pct <= 90) || !(months >= 1 && months <= 24)) return er.textContent = t('x.ad.numErr');
      if (D.codes.some(x => x.code === code)) return er.textContent = t('x.ad.codeDup');
      cdSave({ code, pct, months, max: Math.max(0, Math.round(+f.max.value || 0)), expires: f.expires.value ? new Date(f.expires.value + 'T23:59:59').getTime() : null, active: true }); });
    el.querySelectorAll('[data-cdt]').forEach(b => b.addEventListener('click', () => { const { uses, ...x } = D.codes.find(y => y.code === b.dataset.cdt); cdSave({ ...x, active: !x.active }); }));
    el.querySelectorAll('[data-cdd]').forEach(b => b.addEventListener('click', async () => { if (!(await PS.confirm(t('delete') + ': ' + b.dataset.cdd, t('x.ad.codeDel')))) return; try{ await PS.api.delCode(b.dataset.cdd); }catch{ PS.toast(t('err.save')); } draw(); }));
    // announcement
    el.querySelector('#nwForm')?.addEventListener('submit', async e => { e.preventDefault(); const f = e.target;
      try{ await PS.api.saveNews({ id: Date.now(), text: f.text.value.trim(), level: f.level.value, on: f.on.checked, until: f.until.value ? new Date(f.until.value + 'T23:59:59').getTime() : null }); PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } });
    // contact info shown in the website footer
    el.querySelector('#ctForm')?.addEventListener('submit', async e => { e.preventDefault();
      const c = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, String(v).trim()]));
      for (const k of ['instagram', 'linkedin', 'x']) if (c[k] && !/^https:\/\//.test(c[k])) return PS.toast(t('adm.urlErr'));
      try{ await PS.api.saveContact(c); PS.contact = null; PS.toast(t('saved')); }catch{ PS.toast(t('err.save')); } });
    // requests inbox
    el.querySelectorAll('[data-rf]').forEach(b => b.addEventListener('click', () => { reqFilter = b.dataset.rf; draw(); }));
    el.querySelectorAll('[data-rs]').forEach(b => b.addEventListener('click', async () => { try{ await PS.api.setRequest(b.dataset.rs, b.dataset.to); }catch{ PS.toast(t('err.save')); } draw(); }));
    el.querySelectorAll('[data-rd]').forEach(b => b.addEventListener('click', async () => { if (!(await PS.confirm(t('delete'), t('adm.delReq')))) return; try{ await PS.api.delRequest(b.dataset.rd); }catch{ PS.toast(t('err.save')); } draw(); }));
    // payout account
    el.querySelector('#poForm')?.addEventListener('submit', async e => { e.preventDefault();
      const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, String(x).trim()])), err = el.querySelector('#poErr'); err.textContent = '';
      if (v.iban){ v.iban = v.iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim(); if (!ibanOk(v.iban)) return err.textContent = t('adm.po.ibanErr'); }
      for (const k of ['invoiceEmail', 'stripeEmail']) if (v[k] && !/^\S+@\S+\.\S+$/.test(v[k])) return err.textContent = t('err.email');
      try{ await PS.api.saveAdmin('payout', { ...v, updated: Date.now() }); PS.toast(t('saved')); draw(); }catch{ err.textContent = t('err.save'); } });
    // customer limit
    el.querySelector('#limForm')?.addEventListener('submit', async e => { e.preventDefault();
      try{ await PS.api.saveAdmin('limits', { maxCustomers: Math.max(0, Math.round(+e.target.max.value || 0)) }); PS.toast(t('saved')); draw(); }catch{ PS.toast(t('err.save')); } });
    // settings
    el.querySelector('#pwForm')?.addEventListener('submit', async e => { e.preventDefault();
      const u = '', pw = e.target.pw.value;
      if (pw.length < 8) return el.querySelector('#pwErr').textContent = t('err.pass8');
      try{ await PS.api.adminPassword(u, pw); e.target.reset(); PS.toast(t('saved')); }catch{ el.querySelector('#pwErr').textContent = t('err.save'); } });
    el.querySelector('#unForm')?.addEventListener('submit', async e => { e.preventDefault();
      const u = e.target.user.value.trim(), er = el.querySelector('#unErr'); er.textContent = '';
      if (u.length < 4 || u.includes('@') || /\s/.test(u)) return er.textContent = t('adm.un.err');
      try{ await PS.api.setAdminUser(u); PS.toast(t('saved')); draw(); }catch{ er.textContent = t('err.save'); } });
    el.querySelector('#wipe')?.addEventListener('click', async () => {
      if (!(await PS.confirm(t('adm.wipe'), t('adm.wipeQ')))) return;
      await PS.api.wipe(); PS.toast(t('saved')); draw(); });
  };

  PS.views.admin = async () => {
    if (PS.api.live && !PS.api.isAdmin() && PS.api.signedIn()) await PS.api.checkAdmin().catch(() => false);
    if (!PS.api.isAdmin()){
      const live = PS.api.live;
      root().innerHTML = head() + `<main class="narrow"><form class="card" id="admLogin">
        <h1 style="font-size:30px">${t('adm.login')}</h1><p class="mut small">${live ? t('adm.loginLive') : t('adm.loginP')}</p>
        <label for="aU">${t('adm.user')}</label><input id="aU" name="u" autocomplete="username">
        <label for="aP">${t('co.pass')}</label><input id="aP" name="p" type="password" autocomplete="current-password">
        <div class="err" id="aErr" role="alert"></div>
        <button class="btn p" style="width:100%" type="submit">${t('nav.login')}</button>
        </form></main>`;
      const el = root(); PS.bindTools(el);
      el.querySelector('#goHome').addEventListener('click', () => PS.go('home'));
      el.querySelector('#admLogin').addEventListener('submit', async e => { e.preventDefault();
        try{ await PS.api.adminLogin(e.target.u.value.trim(), e.target.p.value); PS.saveCred(e.target.u.value.trim(), e.target.p.value, PS.remember()); draw(); }
        catch(x){ el.querySelector('#aErr').textContent = t(x.code === 'notadmin' ? 'err.notAdmin' : 'err.login'); } });
      return;
    }
    root().innerHTML = head() + `<div class="narrow mut">${t('loading')}</div>`;
    try{ await draw(); }catch(e){ console.error(e); root().innerHTML = head() + `<div class="narrow">${t('err.save')}</div>`; }
  };
}
