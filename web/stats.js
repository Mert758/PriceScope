/* PriceScope analytics: pure calculations on recorded prices, plus the line chart.
   Nothing here invents a value: a price exists only from the moment it was recorded. */
window.PS = window.PS || {};
{
  const DAY = 864e5;
  const S = PS.stats = {};
  S.RANGES = ['1d', '7d', '30d', '6m', '1y', '5y', 'max'];
  S.since = (k, now = Date.now()) => k === 'max' ? 0 : now - ({ '1d': 1, '7d': 7, '30d': 30, '6m': 183, '1y': 365, '5y': 1826 }[k] || 30) * DAY;

  /* competitor price changes of one product, oldest first: [{t, cid, from, to, pct}].
     A change that comes only from the exchange rate is not the competitor's change and is left out. */
  S.moves = (p, since = 0) => {
    const last = {}, out = [];
    for (const h of p.hist || []) for (const [cid, to] of Object.entries(h.c || {})){
      if (!(to > 0)) continue;
      const from = last[cid]; last[cid] = to;
      if (from > 0 && from !== to && h.t >= since && !h.fx?.[cid]?.rateOnly) out.push({ t: h.t, cid, from, to, pct: (to - from) / from * 100 });
    }
    return out;
  };

  /* recorded prices of one competitor (cid) or my own ('me'). A price holds until the next record,
     so the record before the period gives the value at its start. */
  S.points = (p, cid, since = 0) => {
    const out = []; let before = null;
    for (const h of p.hist || []){
      const v = cid === 'me' ? h.me : h.c?.[cid]; if (!(v > 0)) continue;
      const pt = { t: h.t, v, read: cid === 'me' || !h.seen || h.seen.includes(cid) };
      if (h.t < since) before = pt; else out.push(pt);
    }
    if (before) out.unshift({ t: since, v: before.v, read: false });
    return out;
  };

  /* highest, lowest, average, latest and volatility (standard deviation as % of the average) of the recorded prices */
  S.summary = pts => {
    const v = pts.map(x => x.v); if (!v.length) return null;
    const avg = v.reduce((a, b) => a + b, 0) / v.length;
    return { n: v.length, hi: Math.max(...v), lo: Math.min(...v), avg, last: v[v.length - 1], first: v[0],
      vol: v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - avg) ** 2, 0) / v.length) / avg * 100 : 0 };
  };

  S.avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  /* the market around my product: lowest, highest, average and my distance to the average in % */
  S.market = (me, prices) => {
    const v = prices.filter(x => x > 0); if (!v.length) return null;
    const avg = S.avg(v);
    return { n: v.length, lo: Math.min(...v), hi: Math.max(...v), avg, diff: me - avg, pct: me > 0 ? (me - avg) / avg * 100 : null };
  };

  /* did a product's competitors get dearer, cheaper or stay the same over the period? (same competitors at start and end) */
  S.trend = (p, cids, since) => {
    let a = 0, b = 0, n = 0;
    for (const cid of cids){ const x = S.points(p, cid, since); if (!x.length) continue; a += x[0].v; b += x[x.length - 1].v; n++; }
    return !n ? null : { pct: (b - a) / a * 100, dir: Math.abs(b - a) < 0.005 ? 0 : b > a ? 1 : -1 };
  };

  /* index over many products: every product + competitor pair starts at 100 with its first price in the period,
     the line is the average of all pairs known so far. Works across products of very different prices. */
  S.index = (series, since, now = Date.now()) => {
    const all = series.filter(x => x.length).map(x => ({ x, base: x[0].v }));
    const ts = [...new Set(all.flatMap(a => a.x.map(q => q.t)))].sort((a, b) => a - b);
    if (!ts.length) return [];
    let times = ts; if (ts.length > 240){ const step = ts.length / 240; times = Array.from({ length: 240 }, (_, i) => ts[Math.floor(i * step)]); times.push(ts[ts.length - 1]); }
    const pos = all.map(() => -1);
    const out = times.map(t => {
      let s = 0, n = 0;
      all.forEach((a, i) => { while (pos[i] + 1 < a.x.length && a.x[pos[i] + 1].t <= t) pos[i]++; if (pos[i] >= 0){ s += a.x[pos[i]].v / a.base * 100; n++; } });
      return { t, v: s / n, read: true };
    });
    if (now > out[out.length - 1].t) out.push({ t: now, v: out[out.length - 1].v, read: false });
    return out;
  };

  /* ---------- CSV ---------- */
  S.parseCsv = text => {
    text = String(text).replace(/^\ufeff/, '');
    const first = text.split(/\r?\n/, 1)[0], cnt = c => first.split(c).length;
    const sep = [';', '\t', ','].sort((a, b) => cnt(b) - cnt(a))[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++){
      const c = text[i];
      if (q){ if (c === '"'){ if (text[i + 1] === '"'){ cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === sep){ row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r'){ if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length){ row.push(cell); rows.push(row); }
    return rows.map(r => r.map(x => x.trim().replace(/^'(?=[=+\-@])/, ''))).filter(r => r.some(x => x));
  };
  /* "1.299,90" / "1,299.90" / "€ 12" -> number; null if it isn't one */
  S.num = v => {
    let s = String(v ?? '').replace(/[^\d.,-]/g, ''); if (!/\d/.test(s)) return null;
    const d = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if (d >= 0 && c >= 0) s = d > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (c >= 0) s = s.split(',').length > 2 || /,\d{3}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (s.split('.').length > 2) s = s.replace(/\./g, '');
    const n = parseFloat(s); return isFinite(n) ? n : null;
  };
  S.CSV_COLS = ['name', 'sku', 'barcode', 'brand', 'category', 'collection', 'price', 'cost', 'margin', 'url', 'image', 'description', 'competitor', 'competitor_url', 'competitor_price'];
  const ALIAS = { name: 'product|title|ürün|ürün adı|urun|produkt|producto|produit|prodotto|товар|المنتج', barcode: 'ean|gtin|upc|barkod', brand: 'marka|marke|marca|marque|бренд',
    category: 'kategori|kategorie|categoría|categoria|catégorie|категория', collection: 'koleksiyon|sammlung|colección', price: 'fiyat|satış fiyatı|preis|precio|prix|prezzo|цена|السعر|own_price',
    cost: 'maliyet|kosten|coste|costo|coût|себестоимость', margin: 'marj|marge|margen|margine', url: 'link|product_url', image: 'görsel|image_url|bild|imagen', description: 'açıklama|beschreibung|descripción',
    competitor: 'rakip|wettbewerber|competidor|concurrent|concorrente', competitor_url: 'rakip linki', competitor_price: 'rakip fiyatı' };
  /* rows -> products ready to import. Several rows with the same SKU (or name) are one product with several competitors. */
  S.csvProducts = rows => {
    const head = (rows[0] || []).map(h => { h = h.toLocaleLowerCase('tr').replace(/i̇/g, 'i').trim(); const e = h.toLowerCase();
      return S.CSV_COLS.find(k => k === e || (ALIAS[k] || '').split('|').includes(h) || (ALIAS[k] || '').split('|').includes(e)) || ''; });
    if (!head.includes('name') || !head.includes('price')) return { error: 'columns', items: [], bad: [] };
    const by = new Map(), bad = [], web = u => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(u || '') ? u.slice(0, 1000) : '';
    rows.slice(1).forEach((r, i) => {
      const o = {}; head.forEach((k, j) => { if (k) o[k] = r[j] || ''; });
      const price = S.num(o.price), key = (o.sku || o.name || '').toLowerCase();
      if (!o.name || price == null || price < 0){ bad.push(i + 2); return; }
      let it = by.get(key);
      if (!it) by.set(key, it = { name: o.name.slice(0, 120), sku: (o.sku || '').slice(0, 60), barcode: (o.barcode || '').replace(/\D/g, '').slice(0, 14), brand: (o.brand || '').slice(0, 60), cat: (o.category || '').slice(0, 60),
        col: (o.collection || '').slice(0, 60), me: price, cost: Math.max(0, S.num(o.cost) || 0), margin: Math.min(94, Math.max(0, S.num(o.margin) ?? 20)), url: web(o.url), img: /^https:/i.test(o.image || '') ? web(o.image) : '', desc: (o.description || '').slice(0, 1000), comps: [] });
      if (o.competitor) it.comps.push({ name: o.competitor.slice(0, 80), url: web(o.competitor_url), price: Math.max(0, S.num(o.competitor_price) || 0) });
    });
    return { items: [...by.values()], bad };
  };
  S.toCsv = rows => {
    const q = v => { const x = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(x) && !/^-?\d+([.,]\d+)?%?$/.test(x) ? "'" : '') + x.replace(/"/g, '""')}"`; };
    return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
  };

  /* does the page's product look like mine? Barcodes decide; without them only the names can hint. */
  S.match = (p, ident) => {
    const g = v => String(v || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!ident || !Object.keys(ident).length) return 'unknown';
    if (g(p.barcode) && g(ident.gtin)) return g(p.barcode) === g(ident.gtin) ? 'same' : 'diff';
    const w = s => new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1));
    const a = w(p.name), b = w((ident.brand || '') + ' ' + (ident.name || '')); if (!a.size || !ident.name) return 'unknown';
    return [...a].filter(x => b.has(x)).length / a.size >= 0.5 ? 'likely' : 'check';
  };

  /* ---------- line chart: price steps, crosshair with all values, keyboard, legend ----------
     series: [{name, color, dash, w, pts:[{t, v, read}]}]   opt: {since, until, fmt, label, empty} */
  PS.chart = (box, series, opt = {}) => {
    const esc = PS.esc, fmt = opt.fmt || (v => PS.num(v, v % 1 ? 2 : 0)), until = opt.until || Date.now();
    series = series.filter(s => s.pts.length);
    const count = series.reduce((n, s) => n + s.pts.filter(p => p.t > (opt.since || 0)).length, 0);
    if (!series.length || count < 1){ box.innerHTML = `<p class="mut chart-empty">${esc(opt.empty || PS.t('chart.empty'))}</p>`; return; }
    const w = Math.max(280, box.clientWidth || 600), h = opt.h || 260;
    const t0 = Math.min(...series.map(s => s.pts[0].t)), t1 = Math.max(until, t0 + 1);
    let lo = Math.min(...series.flatMap(s => s.pts.map(p => p.v))), hi = Math.max(...series.flatMap(s => s.pts.map(p => p.v)));
    const span = (hi - lo) || Math.max(hi * .05, 1); lo = Math.max(0, lo - span * .1); hi += span * .1;
    const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw);
    const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(+v.toPrecision(12));
    const labs = ticks.map(v => fmt(v)), pad = { l: Math.min(110, Math.max(...labs.map(l => l.length)) * 7.2 + 14), r: 14, t: 10, b: 26 };
    const X = t => pad.l + (t - t0) / (t1 - t0) * (w - pad.l - pad.r), Y = v => pad.t + (hi - v) / (hi - lo) * (h - pad.t - pad.b);
    const days = (t1 - t0) / DAY, tl = t => new Date(t).toLocaleString(PS.locale(), { ...(PS.tz ? { timeZone: PS.tz } : {}), ...(days <= 2 ? { hour: '2-digit', minute: '2-digit' } : days > 400 ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }) });
    let g = ticks.map((v, i) => `<line class="gl" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(labs[i])}</text>`).join('');
    const nx = w < 460 ? 3 : 5;
    for (let i = 0; i < nx; i++){ const t = t0 + (t1 - t0) * i / (nx - 1); g += `<text x="${X(t)}" y="${h - 6}" text-anchor="${i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle'}">${esc(tl(t))}</text>`; }
    series.slice().reverse().forEach(s => {
      let d = ''; s.pts.forEach((p, i) => { d += i ? `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}` : `M${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`; });
      d += `H${X(t1).toFixed(1)}`;   // the last recorded price still holds
      g += `<path fill="none" stroke="${s.color}" stroke-width="${s.w || 2}" ${s.dash ? 'stroke-dasharray="6 4"' : ''} stroke-linejoin="round" d="${d}"/>`;
      const l = s.pts[s.pts.length - 1]; g += `<circle cx="${X(l.t).toFixed(1)}" cy="${Y(l.v).toFixed(1)}" r="4" fill="${s.color}" class="ring"/>`;
    });
    box.innerHTML = `<div class="chart-in" dir="ltr"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" tabindex="0" aria-label="${esc(opt.label || '')}">${g}<line class="xh" y1="${pad.t}" y2="${h - pad.b}" visibility="hidden"/></svg><div class="tip" role="status" hidden></div></div>
      ${series.length > 1 ? `<div class="legend">${series.map(s => `<span><i class="${s.dash ? 'dash' : ''}" style="--c:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : ''}`;
    const svg = box.querySelector('svg'), xh = box.querySelector('.xh'), tip = box.querySelector('.tip');
    const times = [...new Set(series.flatMap(s => s.pts.map(p => p.t)).concat(t1))].sort((a, b) => a - b); let cur = -1;
    const show = i => {
      cur = Math.max(0, Math.min(times.length - 1, i)); const t = times[cur], x = X(t);
      xh.setAttribute('x1', x); xh.setAttribute('x2', x); xh.setAttribute('visibility', 'visible');
      const at = s => { let v = null; for (const p of s.pts){ if (p.t > t) break; v = p; } return v; };
      tip.innerHTML = `<div class="tiny mut">${esc(PS.dt(t, true))}</div>` + series.map(s => [s, at(s)]).filter(r => r[1]).sort((a, b) => b[1].v - a[1].v)
        .map(([s, p]) => `<div class="tr"><i style="--c:${s.color}" class="${s.dash ? 'dash' : ''}"></i><span>${esc(s.name)}</span><strong>${esc(fmt(p.v))}</strong></div>`).join('');
      tip.hidden = false; const tw = tip.offsetWidth; tip.style.left = (x + tw + 16 > w ? Math.max(0, x - tw - 12) : x + 12) + 'px';
    };
    const hide = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); };
    svg.addEventListener('pointermove', e => { const x = e.clientX - svg.getBoundingClientRect().left; let b = 0; times.forEach((t, i) => { if (Math.abs(X(t) - x) < Math.abs(X(times[b]) - x)) b = i; }); show(b); });
    svg.addEventListener('pointerleave', hide); svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft'){ e.preventDefault(); show(cur < 0 ? times.length - 1 : cur + (e.key === 'ArrowRight' ? 1 : -1)); } else if (e.key === 'Escape') hide(); });
  };
  /* colours by competitor position, never by rank (checked for colour-blind safety); from the 8th on the same hues are dashed */
  const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  PS.serColor = i => ({ color: (PS.isDark() ? DARK : LIGHT)[i % 8], dash: i >= 8 });
}
