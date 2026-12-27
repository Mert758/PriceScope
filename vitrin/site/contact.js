const q = new URLSearchParams(location.search), form = $('#form');
const sel = { kind: q.get('kind') || 'website', style: q.get('style') || 'classic', plan: q.get('plan') || 'site' };
form.shop.value = (q.get('shop') || '').slice(0, 120);
let sent = null;
const pick = (name, items) => $('#' + name).replaceChildren(...items.map(([k, extra]) => {
  const l = el('label', {}, el('input', { type: 'radio', name, value: k, checked: sel[name] === k, required: true, onchange: () => { sel[name] = k; own(); } }), el('span', { textContent: t(k) }), ...(extra ? [el('small', { textContent: extra })] : []));
  if (name === 'style') l.dataset.look = k; return l;
}));
const own = () => { $('#ownBox').hidden = sel.style !== 'own'; };
const price = (p) => `$${p.once_usd} ${t('once')}` + (p.monthly_usd ? ` + $${p.monthly_usd} ${t('month')}` : '');
function render() {
  pick('kind', ['website', 'store', 'menu', 'other'].map((k) => [k]));
  pick('style', ['classic', 'fresh', 'night', 'candy', 'own'].map((k) => [k]));
  pick('plan', V.plans.map((p) => [p.key, price(p)]));
  own();
  if (sent) { $('#doneWa').hidden = !V.whatsapp; $('#waSend').href = waLink(`${t('waText')} (${sent.no}) ${sent.shop}: ${t(sent.kind)}, ${t(sent.plan)}`); }
}
form.onsubmit = async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form)), err = $('#error'), b = $('#send');
  err.textContent = '';
  if (!f.phone.trim() && !f.email.trim()) { err.textContent = t('needContact'); form.phone.focus(); return; }
  if (f.style === 'own') f.style = `own: ${f.own}`.trim();
  delete f.own;
  b.disabled = true; b.textContent = t('sending');
  try {
    const no = await api('/rest/v1/rpc/submit_request', { method: 'POST', body: JSON.stringify({ r: { ...f, lang } }) });
    sent = { ...f, no }; $('#no').textContent = no; $('#ask').hidden = true; $('#done').hidden = false; render(); scrollTo(0, 0); $('#done').focus();
  } catch (x) { err.textContent = T[lang]['e_' + x.message] || t('e_any'); }
  b.disabled = false; b.textContent = t('send');
};
paint(); loadPublic().then(paint);
