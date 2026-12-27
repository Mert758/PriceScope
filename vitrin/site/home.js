const LOOKS = ['classic', 'fresh', 'night', 'candy'];
let look = 'classic';
const go = (q) => 'contact?' + new URLSearchParams({ ...($('#sign').value.trim() && { shop: $('#sign').value.trim() }), style: look, ...q });
function render() {
  const name = $('#sign').value.trim() || t('signDefault');
  $('#board').textContent = $('#pane').textContent = name;
  $('#board').style.setProperty('--n', Math.max(name.length, 9));
  $('#shop').dataset.look = look;
  $('#looks').setAttribute('aria-label', t('look'));
  $('#looks').replaceChildren(...LOOKS.map((k) => { const b = el('button', { type: 'button', onclick: () => { look = k; render(); $(`#looks [data-look=${k}]`).focus(); } }, el('i'), t(k)); b.dataset.look = k; b.setAttribute('aria-pressed', k === look); return b; }));
  $('#kinds').replaceChildren(...['website', 'store', 'menu'].map((k) => el('article', {}, el('h3', { textContent: t(k) }), el('p', { textContent: t(k + 'D') }), el('a', { href: go({ kind: k }), textContent: t('ask'), ariaLabel: `${t('ask')}: ${t(k)}` }))));
  $('#plans').replaceChildren(...V.plans.map((p) => el('a', { className: 'plan', href: go({ plan: p.key }) },
    el('div', {}, el('h3', { textContent: t(p.key) }), el('p', { textContent: t(p.key + 'D') })),
    el('p', { className: 'once' }, el('b', { textContent: `$${p.once_usd}` }), ' ' + t('once')),
    el('p', { className: 'monthly' }, ...(p.monthly_usd ? [el('b', { textContent: `+ $${p.monthly_usd}` }), ' ' + t('month'), el('small', { textContent: t('for') })] : [t('noMonth')])),
    el('span', { className: 'btn', textContent: t('contact') }))));
  $('#steps').replaceChildren(...[1, 2, 3, 4].map((i) => el('li', {}, el('h3', { textContent: t('s' + i) }), el('p', { textContent: t(`s${i}d`) }))));
  $$('a.btn[href^=contact]').forEach((a) => { if (!a.closest('.plan')) a.href = go({}); });
}
$('#sign').oninput = render;
// a decorative code for the door, not a scannable one
$('#qr').innerHTML = [...'11101011111010011010111001110100000101101101000100110110010111011010001110100110101011101001111'].map((c, i) => c === '1' ? `<rect x="${i % 11}" y="${Math.floor(i / 11)}" width="1" height="1"/>` : '').join('');
paint(); loadPublic().then(paint);
