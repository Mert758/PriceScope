/* Prices of shops that don't let programs read their pages (Hepsiburada, Amazon, Teknosa …).
   The block is respected: the customer opens the page and the price is taken by hand on one screen,
   or with one click from the page the customer has open (a bookmark; computers only). */
{
  const t = PS.t, esc = PS.esc, DAY = 864e5, KEY = 'pricescope:add';
  const BLOCK = /(^|\.)(hepsiburada\.com|teknosa\.com|vatanbilgisayar\.com|mediamarkt\.com\.tr|amazon\.(com|com\.tr|com\.au|com\.br|ca|de|co\.uk|co\.jp|fr|es|it|nl|se|pl|in|ae|sa|eg))$/i;
  const Q = PS.quick = { host: u => { try{ return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname; }catch{ return ''; } } };
  Q.blocked = u => !!u && BLOCK.test(Q.host(String(u).trim()));
  /* the same product page, whatever comes after the address (campaign codes, amp, m.) */
  Q.key = u => { try{ const x = new URL(/^https?:/i.test(u) ? u : 'https://' + u), h = x.hostname.toLowerCase().replace(/^(www|m)\./, ''), asin = /amazon\./.test(h) && /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i.exec(x.pathname);
    return asin ? h + '/' + asin[1].toUpperCase() : h + decodeURIComponent(x.pathname).toLowerCase().replace(/\/+$/, ''); }catch{ return ''; } };
  /* links that need a price from the customer: known blocked shops, and pages the last check could not read */
  Q.need = c => c.ws.products.filter(p => !p.paused).flatMap(p => (p.links || []).filter(l => l.url && c.ws.competitors.some(x => x.id === l.cid) && (Q.blocked(l.url) || c.status?.(p, l)?.k === 'error' || c.status?.(p, l)?.failed)).map(l => ({ p, l })));

  const CODE = { '$': 'USD', '€': 'EUR', '£': 'GBP', 'TL': 'TRY', '₺': 'TRY' }, code = s => CODE[String(s || 'TL').trim()] || String(s).trim().toUpperCase().slice(0, 3);
  const guess = (u, acc) => { const h = Q.host(u); return /\.tr$|hepsiburada|teknosa|vatanbilgisayar/.test(h) ? 'TRY' : /\.co\.uk$/.test(h) ? 'GBP' : /\.(de|fr|es|it|nl)$/.test(h) ? 'EUR' : /amazon\.com$/.test(h) ? 'USD' : acc; };
  const num = s => { s = String(s ?? '').trim().replace(/\s/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); else s = s.replace(/,/g, ''); const v = /^\d+(\.\d+)?$/.test(s) ? +s : NaN; return v > 0 && v < 1e9 ? v : 0; };
  Q.num = num;

  /* runs on the shop's page when the customer clicks the bookmark: reads the price the shop publishes there and brings it here */
  Q.grab = function(base){
    var f = null, nd = [], w = function(n){ if (Array.isArray(n)) return n.forEach(w); if (!n || typeof n !== 'object') return; if (/ItemList/.test(String(n['@type']))) return; nd.push(n); w(n['@graph']); w(n.mainEntity); };
    var o = function(x){ if (!x) return null; if (Array.isArray(x)) return x.map(o).filter(Boolean).sort(function(a, b){ return a.p - b.p; })[0] || null; var v = x.price || x.lowPrice || (x.priceSpecification && x.priceSpecification.price); return v ? { p: String(v), c: x.priceCurrency || (x.priceSpecification && x.priceSpecification.priceCurrency) || '' } : o(x.offers); };
    document.querySelectorAll('script[type="application/ld+json"]').forEach(function(s){ try{ w(JSON.parse(s.textContent)); }catch(e){} });
    nd.forEach(function(n){ if (!f && (n.offers || n.hasVariant)) f = o(n.offers) || o([].concat(n.hasVariant || []).map(function(v){ return v.offers; })); });
    var q = function(s, a){ var e = document.querySelector(s); return e ? (e.getAttribute(a) || e.textContent || '').trim() : ''; };
    if (!f){ var m = q('meta[property="product:price:amount"],meta[property="og:price:amount"],[itemprop="price"]', 'content') || q('.a-price .a-offscreen', 'x'); if (m) f = { p: m, c: q('meta[property="product:price:currency"],meta[property="og:price:currency"],[itemprop="priceCurrency"]', 'content') }; }
    var c = document.querySelector('link[rel=canonical]');
    window.open(base + '#add=' + encodeURIComponent(JSON.stringify({ u: location.href.split('#')[0], k: c ? c.href : '', p: f ? f.p : '', c: f ? f.c : '' })), '_blank');
  };
  Q.bookmark = () => 'javascript:' + encodeURIComponent('(' + Q.grab.toString().replace(/\n\s*/g, ' ') + ')(' + JSON.stringify(location.origin + location.pathname) + ')');

  /* came here from the bookmark: remember it, also through a login */
  if (/^#add=/.test(location.hash)){ try{ sessionStorage.setItem(KEY, decodeURIComponent(location.hash.slice(5)).slice(0, 3000)); }catch{} history.replaceState(null, '', location.pathname + location.search + '#app'); }
  const take = () => { try{ const s = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); const o = JSON.parse(s || 'null'); if (!o || !/^https?:\/\//i.test(o.u)) return null;
    const c = String(o.c || '').trim(); return { u: String(o.u), k: /^https?:\/\//i.test(o.k) ? String(o.k) : '', p: num(String(o.p).replace(/[^\d.,]/g, '')), c: CODE[c] || (/^[A-Za-z]{3}$/.test(c) ? c.toUpperCase() : '') }; }catch{ return null; } };

  Q.banner = c => { const n = Q.need(c), old = n.filter(x => !(x.l.price > 0) || !x.l.hand || Date.now() - x.l.hand > 2 * DAY).length; return n.length ? `<div class="notice row" id="qpBar" style="justify-content:space-between;gap:12px;margin:0 0 16px"><span style="flex:1;min-width:240px"><strong>${t('qp.h')}: ${n.length}</strong>${old ? ` <span class="tag r">${t('qp.old', { n: old })}</span>` : ''}<br><span class="small">${t('qp.p')}</span></span><button type="button" class="btn p ed" id="qpOpen">${t('qp.btn')}</button></div>` : ''; };
  Q.after = c => { document.getElementById('qpOpen')?.addEventListener('click', () => Q.open(c)); document.querySelector('[data-qpadd]')?.addEventListener('click', () => Q.add(c)); if (Q.busy) return; const g = take(); if (g) Q.open(c, g); };

  Q.open = async (c, got) => {
    const acc = code(c.ws.currency), fx = await Promise.resolve(PS.api.getFx?.()).catch(() => null), R = fx?.rates || null, can = x => x === acc || !!(R && R[x] && R[acc]);
    let list = Q.need(c);
    if (got){ const keys = [got.u, got.k].filter(Boolean).map(Q.key), all = c.ws.products.flatMap(p => (p.links || []).filter(l => l.url).map(l => ({ p, l }))), hit = all.filter(x => keys.includes(Q.key(x.l.url)));
      if (!hit.length) return PS.modal(`<h3>${t('qp.got')}</h3><p><strong>${got.p ? PS.num(got.p, 2) + ' ' + esc(got.c) : '–'}</strong> · ${esc(Q.host(got.u))}</p><p>${t('qp.nolink')}</p><button class="btn p" data-cancel>${t('ok')}</button>`);
      list = hit; }
    if (!list.length) return;
    const cur = [acc, 'TRY', 'USD', 'EUR', 'GBP', got?.c].filter((x, i, a) => x && can(x) && a.indexOf(x) === i), top = !(() => { try{ return window.top !== window; }catch{ return true; } })();
    Q.busy = true;
    const res = await PS.modal(`<form class="qp"><h3>${t(got ? 'qp.got' : 'qp.h')}</h3><p class="small mut">${t(got ? 'qp.gotP' : 'qp.p')}</p>${got && got.p ? `<p style="font-size:20px"><strong>${PS.num(got.p, 2)} ${esc(got.c)}</strong></p>` : ''}
      ${list.map(({ p, l }, i) => { const pre = got && got.p && (!got.c || can(got.c)), sel = pre && got.c ? got.c : can(guess(l.url, acc)) ? guess(l.url, acc) : acc;
        return `<div style="border-top:1px solid var(--line);padding:12px 0"><div class="row" style="justify-content:space-between;gap:8px"><div style="min-width:0;flex:1 1 200px"><strong>${esc(p.name)}</strong><div class="small mut">${esc(c.compName(l.cid))} · ${l.price > 0 ? PS.money(l.price) + (l.hand ? ' · ' + PS.date(l.hand) : '') : t('qp.never')}</div></div>
          <a class="btn sm" href="${esc(/^https?:/i.test(l.url) ? l.url : 'https://' + l.url)}" target="_blank" rel="noopener">${t('qp.open')} ↗</a>
          <span class="row" style="gap:6px;flex-wrap:nowrap"><input name="v${i}" inputmode="decimal" autocomplete="off" aria-label="${t('col.price')} – ${esc(p.name)}, ${esc(c.compName(l.cid))}" placeholder="${t('col.price')}" value="${pre ? String(got.p) : ''}" style="width:120px">${cur.length > 1 ? `<select name="c${i}" aria-label="${t('qp.cur')}" style="width:88px">${cur.map(x => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('')}</select>` : `<span class="small">${esc(c.ws.currency || acc)}</span>`}</span></div></div>`; }).join('')}
      <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('save')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div>
      ${top && !got ? `<details style="margin-top:18px"><summary><strong>${t('qp.bmH')}</strong></summary><p class="small">${t('qp.bmP')}</p><p><a class="btn" id="qpBm" href="${esc(Q.bookmark())}">🏷 ${t('qp.bm')}</a></p></details>` : ''}</form>`);
    Q.busy = false; if (!res) return;
    const done = new Set(); let n = 0, bad = 0;
    list.forEach(({ p, l }, i) => { const raw = String(res['v' + i] || '').trim(); if (!raw) return; let v = num(raw); if (!v) return bad++;
      const from = res['c' + i] || acc; if (from !== acc){ if (!can(from)) return bad++; v = v / R[from] * R[acc]; }
      l.price = Math.round(v * 100) / 100; l.hand = Date.now(); done.add(p); n++; });
    done.forEach(p => { p.hist = p.hist || []; p.hist.push({ t: Date.now(), me: p.me, c: Object.fromEntries(p.links.filter(l => l.price > 0).map(l => [l.cid, l.price])) }); });
    if (n) await c.save(); PS.toast(bad ? t('qp.bad', { n: bad }) : t('qp.done', { n })); c.draw();
  };
  /* one price by hand: any product, any store, also a new one; no link needed */
  Q.addBtn = () => `<button type="button" class="btn ed" data-qpadd>${t('qp.add')}</button>`;
  Q.add = async c => { const ws = c.ws; if (!ws.products.length) return PS.toast(t('qp.needProd'));
    const acc = code(ws.currency), fx = await Promise.resolve(PS.api.getFx?.()).catch(() => null), R = fx?.rates || null, cur = [acc, 'TRY', 'USD', 'EUR', 'GBP'].filter((x, i, l) => l.indexOf(x) === i && (x === acc || (R && R[x] && R[acc])));
    const r = await PS.modal(`<form class="qpadd"><h3>${t('qp.add')}</h3><p class="small mut">${t('qp.addP')}</p>
      <label for="qaP">${t('col.product')}</label><select id="qaP" name="pid">${ws.products.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
      <label for="qaS">${t('qp.store')}</label><select id="qaS" name="cid">${ws.competitors.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}<option value="+">${t('qp.newStore')}</option></select>
      <div id="qaNew" ${ws.competitors.length ? 'hidden' : ''}><label for="qaN">${t('qp.storeName')}</label><input id="qaN" name="store" maxlength="60"></div>
      <label for="qaV">${t('col.price')}</label><div class="row" style="gap:8px;flex-wrap:nowrap"><input id="qaV" name="price" inputmode="decimal" autocomplete="off" required placeholder="1299,90" style="flex:1">${cur.length > 1 ? `<select name="cur" aria-label="${t('qp.cur')}" style="width:96px">${cur.map(x => `<option>${x}</option>`).join('')}</select>` : `<span>${esc(ws.currency || acc)}</span>`}</div>
      <label for="qaU">${t('qp.link')}</label><input id="qaU" name="url" type="url" placeholder="https://">
      <div class="row" style="margin-top:14px"><button class="btn p" type="submit">${t('save')}</button><button class="btn" type="button" data-cancel>${t('cancel')}</button></div></form>`,
      m => { const s = m.querySelector('#qaS'), n = m.querySelector('#qaNew'), i = n.querySelector('input'), up = () => { n.hidden = s.value !== '+'; i.required = !n.hidden; }; s.addEventListener('change', up); up(); });
    if (!r) return; let v = num(r.price); if (!v) return PS.toast(t('qp.bad', { n: 1 })); if (r.cur && r.cur !== acc) v = v / R[r.cur] * R[acc]; v = Math.round(v * 100) / 100;
    const p = ws.products.find(x => x.id === r.pid), url = r.url.trim(); let cid = r.cid; if (!p) return;
    if (cid === '+'){ const name = r.store.trim(); if (!name) return PS.toast(t('err.fill')); const same = ws.competitors.find(x => x.name.trim().toLowerCase() === name.toLowerCase());
      if (same) cid = same.id; else { const max = c.planOf?.().competitors; if (max && ws.competitors.length >= max) return PS.toast(t('limit.comps')); cid = PS.uid('c'); ws.competitors.push({ id: cid, name, url: url ? new URL(url).origin : '' }); } }
    let l = p.links.find(x => x.cid === cid); if (!l) p.links.push(l = { cid, url: '', price: 0 }); if (url) l.url = url; l.price = v; l.hand = Date.now();
    p.hist = p.hist || []; p.hist.push({ t: Date.now(), me: p.me, c: Object.fromEntries(p.links.filter(x => x.price > 0).map(x => [x.cid, x.price])) });
    if ((await c.save()) !== false) PS.toast(t('qp.done', { n: 1 })); c.draw(); };
  /* the bookmark is for dragging; a click here would only read PriceScope's own page */
  document.addEventListener('click', e => { if (e.target.closest?.('#qpBm')){ e.preventDefault(); PS.toast(t('qp.drag')); } });
  /* product form: say at once that this shop is updated by hand */
  const warn = e => { const i = e.target; if (!/^url_/.test(i?.name || '')) return; const box = i.closest('fieldset') || i.parentElement, w = box.querySelector('.qpwarn'), b = Q.blocked(i.value);
    if (b && !w) box.insertAdjacentHTML('beforeend', `<p class="tiny qpwarn" style="margin:6px 0 0">ⓘ ${t('qp.warn')}</p>`); else if (!b && w) w.remove(); };
  document.addEventListener('input', warn); document.addEventListener('focusin', warn);
}
