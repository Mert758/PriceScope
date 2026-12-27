/* Panel. What an account may see or change is decided by the database rules, not here. */
lang = 'tr'; $('#brand').textContent = V.name;
const main = $('#main'), STATUS = { new: 'Yeni', talking: 'Görüşülüyor', building: 'Yapılıyor', live: 'Yayında', declined: 'Olmadı' };
const session = { get: () => { try { return JSON.parse(sessionStorage.getItem('panel')); } catch { return null; } }, set: (s) => s ? sessionStorage.setItem('panel', JSON.stringify(s)) : sessionStorage.removeItem('panel') };
let me, rows = [], staff = [], access = [], notes = {}, filter = 'all', openId = null, tab = 'requests';

const keep = (d) => session.set({ access: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in - 60) * 1000 });
async function call(path, o = {}) {
  let s = session.get(); if (!s) throw Object.assign(new Error('login'), { status: 401 });
  if (Date.now() > s.until) { keep(await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh }) })); s = session.get(); }
  return api(path, { ...o, token: s.access });
}
const db = (path, method = 'GET', body, prefer = 'return=representation') => call('/rest/v1/' + path, { method, body: body && JSON.stringify(body), headers: method === 'GET' ? {} : { Prefer: prefer } });
const say = (n, text, bad) => { n.textContent = text; n.className = bad ? 'error' : 'ok'; };
const field = (label, input) => el('label', { className: 'field' }, el('span', { textContent: label }), input);
// runs a change and shows the result next to the control
const act = (n, f, ok = 'Kaydedildi') => async (e) => { e?.preventDefault?.(); try { const r = await f(e); if (Array.isArray(r) && !r.length) throw 0; say(n, ok); } catch { say(n, 'Kaydedilmedi. Tekrar deneyin.', true); } };

function login(msg = '') {
  me = null; session.set(null); $('#out').hidden = true; $('#tabs').replaceChildren();
  const u = el('input', { name: 'user', required: true, autocomplete: 'username', autocapitalize: 'none' }), p = el('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const err = el('p', { className: 'error', textContent: msg }), b = el('button', { className: 'btn big', textContent: 'Giriş yap' }); err.setAttribute('role', 'alert');
  main.replaceChildren(el('form', { className: 'login', onsubmit: async (e) => {
    e.preventDefault(); b.disabled = true; err.textContent = '';
    try { keep(await api('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: u.value.trim().toLowerCase() + '@panel.invalid', password: p.value }) })); await start(); }
    catch (x) { err.textContent = x.status === 400 ? 'Kullanıcı adı veya şifre yanlış.' : x.status === 429 ? 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.' : 'Giriş yapılamadı. Bağlantınızı kontrol edin.'; }
    b.disabled = false;
  } }, el('h1', { textContent: 'Panel girişi' }), field('Kullanıcı adı', u), field('Şifre', p), err, b));
  u.focus();
}
async function start() {
  const id = JSON.parse(atob(session.get().access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  me = (await db(`staff?user_id=eq.${id}`))[0];
  if (!me) return login('Bu hesabın panel yetkisi yok.');
  $('#out').hidden = false; await load(); draw();
}
async function load() {
  rows = await db('requests?order=created_at.desc&limit=1000');
  if (me.role !== 'owner') return;
  const [s, a, n] = await Promise.all([db('staff?role=eq.store&order=username'), db('request_access'), db('request_notes'), loadPublic()]);
  staff = s; access = a; notes = Object.fromEntries(n.map((x) => [x.request_id, x.note]));
}
function draw() {
  $('#tabs').replaceChildren(...[['requests', 'Talepler'], ['settings', me.role === 'owner' ? 'Ayarlar' : 'Şifre']].map(([k, l]) => { const b = el('button', { textContent: l, onclick: () => { tab = k; draw(); } }); if (k === tab) b.setAttribute('aria-current', 'page'); return b; }));
  main.replaceChildren(...(tab === 'requests' ? requests() : settings()));
}
function requests() {
  const count = (k) => rows.filter((r) => k === 'all' || r.status === k).length, list = rows.filter((r) => filter === 'all' || r.status === filter);
  const bar = el('div', { className: 'filters' }, ...[['all', 'Hepsi'], ...Object.entries(STATUS)].map(([k, l]) => { const b = el('button', { textContent: `${l} ${count(k)}`, onclick: () => { filter = k; draw(); } }); b.setAttribute('aria-pressed', k === filter); return b; }),
    el('button', { textContent: 'Yenile', onclick: async () => { try { await load(); draw(); } catch { login('Oturum kapandı. Tekrar giriş yapın.'); } } }));
  return [el('h1', { textContent: 'Talepler' }), bar, list.length ? el('div', { className: 'list' }, ...list.map(item)) : el('p', { className: 'lead', textContent: rows.length ? 'Bu durumda talep yok.' : me.role === 'owner' ? 'Henüz talep yok. Sitedeki form doldurulunca burada görünür.' : 'Size açılmış bir talep yok.' })];
}
function item(r) {
  const d = el('details', { open: openId === r.id, ontoggle: () => { if (d.open) openId = r.id; else if (openId === r.id) openId = null; } });
  const chip = el('span', { className: 'chip', textContent: STATUS[r.status] }); chip.dataset.s = r.status;
  d.append(el('summary', {}, el('b', { textContent: r.shop }), el('span', { textContent: t(r.kind) }), el('time', { textContent: new Date(r.created_at).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) }), chip));
  const link = (href, text) => el('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' }), digits = r.phone.replace(/\D/g, '').replace(/^00/, '');
  const url = /^https?:\/\//i.test(r.link) ? r.link : /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(r.link) ? 'https://' + r.link : '';
  const dl = el('dl'), add = (k, ...v) => v[0] && dl.append(el('dt', { textContent: k }), el('dd', {}, ...v));
  add('Talep no', String(r.id)); add('İstediği', r.details); add('Nedeni', r.reason); add('Mağaza linki', url ? link(url, r.link) : r.link);
  add('Tarz', r.style.startsWith('own:') ? `${t('own')} ${r.style.slice(4)}` : t(r.style)); add('Paket', `${t(r.plan)}: $${r.once_usd}` + (r.monthly_usd ? ` + aylık $${r.monthly_usd}` : ''));
  add('Ad', r.name); if (r.phone) add('Telefon', link(`tel:${r.phone.replace(/[^\d+]/g, '')}`, r.phone), ' ', link(`https://wa.me/${digits}`, 'WhatsApp’ta aç')); if (r.email) add('E-posta', link(`mailto:${encodeURIComponent(r.email)}`, r.email)); add('Dil', r.lang === 'tr' ? 'Türkçe' : 'İngilizce');
  d.append(dl);
  if (me.role !== 'owner') return d;
  const msg = el('p'), st = el('select', {}, ...Object.entries(STATUS).map(([k, l]) => el('option', { value: k, textContent: l, selected: k === r.status })));
  st.onchange = act(msg, async () => { const x = await db(`requests?id=eq.${r.id}`, 'PATCH', { status: st.value }); if (x.length) { r.status = chip.dataset.s = st.value; chip.textContent = STATUS[st.value]; } return x; });
  const note = el('textarea', { rows: 3, maxLength: 5000, value: notes[r.id] || '' });
  note.onchange = act(msg, async () => { const x = await db('request_notes', 'POST', { request_id: r.id, note: note.value }, 'resolution=merge-duplicates,return=representation'); notes[r.id] = note.value; return x; }, 'Not kaydedildi');
  const who = staff.map((s) => { const c = el('input', { type: 'checkbox', checked: access.some((a) => a.request_id === r.id && a.user_id === s.user_id) });
    c.onchange = act(msg, async () => { const row = { request_id: r.id, user_id: s.user_id }; if (c.checked) { await db('request_access', 'POST', row); access.push(row); } else { await db(`request_access?request_id=eq.${r.id}&user_id=eq.${s.user_id}`, 'DELETE'); access = access.filter((a) => a.request_id !== r.id || a.user_id !== s.user_id); } });
    return el('label', { className: 'check' }, c, s.username); });
  const del = el('button', { className: 'btn ghost danger', textContent: 'Talebi sil', onclick: async () => { if (!confirm(`${r.shop} talebi kalıcı olarak silinsin mi?`)) return; try { await db(`requests?id=eq.${r.id}`, 'DELETE'); rows = rows.filter((x) => x !== r); draw(); } catch { say(msg, 'Silinmedi. Tekrar deneyin.', true); } } });
  d.append(el('div', { className: 'manage' }, field('Durum', st), field('Özel not (yalnızca siz görürsünüz)', note), ...(who.length ? [el('div', { className: 'field' }, el('span', { textContent: 'Bu talebi görebilen mağaza sahipleri' }), ...who)] : []), msg, del));
  return d;
}
function settings() {
  const out = [el('h1', { textContent: 'Ayarlar' })], owner = me.role === 'owner';
  if (owner) {
    const m1 = el('p'), wa = el('input', { type: 'tel', value: V.whatsapp && '+' + V.whatsapp, placeholder: '+90 555 000 00 00' });
    out.push(el('form', { onsubmit: act(m1, () => { const n = wa.value.replace(/\D/g, '').replace(/^00/, ''); if (n && (n.length < 8 || n[0] === '0')) throw 0; return db('settings?id=eq.1', 'PATCH', { whatsapp: n }); }) }, el('h2', { textContent: 'WhatsApp numarası' }), field('Ülke koduyla yazın. Boş bırakırsanız sitede WhatsApp düğmesi görünmez.', wa), m1, el('button', { className: 'btn', textContent: 'Numarayı kaydet' })));
    const m2 = el('p'), inp = V.plans.map((p) => [p, ...['once_usd', 'monthly_usd'].map((k) => el('input', { type: 'number', min: 0, max: 100000, step: 1, required: true, value: p[k] }))]);
    out.push(el('form', { onsubmit: act(m2, async () => { for (const [p, a, b] of inp) { const x = await db(`plans?key=eq.${p.key}`, 'PATCH', { once_usd: +a.value, monthly_usd: +b.value }); if (!x.length) return x; } }) }, el('h2', { textContent: 'Fiyatlar (dolar)' }), ...inp.map(([p, a, b]) => el('div', { className: 'two price' }, el('b', { textContent: t(p.key) }), field('Tek sefer', a), field('Aylık', b))), el('small', { textContent: 'Eski talepler, gönderildikleri günün fiyatını korur.' }), m2, el('button', { className: 'btn', textContent: 'Fiyatları kaydet' })));
  }
  const m3 = el('p'), pw = el('input', { type: 'password', minLength: 10, required: true, autocomplete: 'new-password' });
  out.push(el('form', { onsubmit: act(m3, async () => { await call('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: pw.value }) }); pw.value = ''; }, 'Şifre değişti') }, el('h2', { textContent: 'Şifreniz' }), field('Yeni şifre (en az 10 karakter)', pw), m3, el('button', { className: 'btn', textContent: 'Şifreyi değiştir' })));
  return out;
}
$('#out').onclick = () => { call('/auth/v1/logout?scope=local', { method: 'POST' }).catch(() => {}).finally(() => login()); };
if (session.get()) start().catch(() => login('Oturum kapandı. Tekrar giriş yapın.')); else login();
