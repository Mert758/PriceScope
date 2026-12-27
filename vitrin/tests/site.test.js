// Drives the pages in a real browser with a stand-in for the database. Run: node vitrin/tests/site.test.js [screenshot folder]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '../site'), out = process.argv[2], types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => { let p = q.url.split('?')[0]; p = p === '/' ? '/index.html' : path.extname(p) ? p : p + '.html'; const f = dir + p; if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] }); r.end(fs.readFileSync(f)); });
const plans = [['site', 449, 0], ['care', 449, 15], ['yearly', 500, 30], ['monthly', 549, 50]].map(([key, once_usd, monthly_usd]) => ({ key, once_usd, monthly_usd }));
const req = (id, o) => ({ id, created_at: '2026-12-27T10:00:00Z', kind: 'menu', details: 'İki dilde menü', reason: 'Fiyat soruluyor', shop: 'Kardeşler Market', link: 'kardesler.com', style: 'night', plan: 'monthly', once_usd: 549, monthly_usd: 50, name: 'Ayşe', phone: '+90 555 111 22 33', email: '', lang: 'tr', status: 'new', ...o });
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const b = await chromium.launch(), errors = [], calls = []; let role = 'owner';
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, locale: 'tr-TR' });
  await ctx.route('https://*.supabase.co/**', (route) => {
    const q = route.request(), u = new URL(q.url()), p = u.pathname.split('/').pop(), body = q.postDataJSON?.(); if (q.method() !== 'GET') calls.push([q.method(), p, body]);
    const j = (d, status = 200) => route.fulfill({ status, json: d, headers: { 'access-control-allow-origin': '*' } });
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (p === 'token') return body.password === 'right-password' ? j({ access_token: 'x.' + Buffer.from('{"sub":"u1"}').toString('base64') + '.x', refresh_token: 'r', expires_in: 3600 }) : j({ msg: 'no' }, 400);
    if (p === 'submit_request') return j(12);
    if (q.method() !== 'GET') return j([body]);
    return j({ settings: [{ whatsapp: '905550000000' }], plans, staff: u.search.includes('role') ? [{ user_id: 's1', username: 'magaza' }] : [{ user_id: 'u1', username: 'x', role }], requests: [req(2, {}), req(1, { shop: '<img src=x onerror=alert(1)>', link: 'javascript:alert(1)', status: 'live' })], request_access: [], request_notes: [] }[p]);
  });
  const pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push(e.message)); pg.on('dialog', (d) => { errors.push('dialog ' + d.message()); d.dismiss(); });
  const shot = async (n, full = true) => { if (out) { await pg.evaluate(() => document.fonts.ready); await pg.screenshot({ path: `${out}/${n}.png`, fullPage: full }); } };
  const fits = async (n) => assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 0), true, n + ' scrolls sideways');
  await pg.goto(base); await pg.waitForLoadState('networkidle'); assert.match(await pg.textContent('h1'), /Dükkânınız/); await shot('home');
  await pg.fill('#sign', 'Kardeşler Market'); await pg.click('#looks [data-look=night]'); assert.equal(await pg.textContent('#board'), 'Kardeşler Market'); await shot('home-night', false);
  for (const s of ['$449', '$500', '$549', '$15', '$30', '$50']) assert.ok((await pg.textContent('#plans')).includes(s), s);
  await pg.click('.plan:nth-child(4)'); await pg.waitForLoadState('networkidle');
  assert.equal(await pg.inputValue('[name=shop]'), 'Kardeşler Market'); assert.ok(await pg.isChecked('[name=plan][value=monthly]')); assert.ok(await pg.isChecked('[name=style][value=night]')); await shot('contact');
  await pg.fill('[name=name]', 'Ayşe'); await pg.click('#send'); assert.match(await pg.textContent('#error'), /telefon/);
  await pg.fill('[name=details]', 'Menü'); await pg.click('[data-lang=en]'); assert.equal(await pg.inputValue('[name=details]'), 'Menü'); assert.ok(await pg.isChecked('[name=plan][value=monthly]')); await pg.click('[data-lang=tr]');
  await pg.fill('[name=phone]', '0555 111 22 33'); await pg.click('#send'); await pg.waitForSelector('#done:not([hidden])');
  const s = calls.find((c) => c[1] === 'submit_request')[2].r; assert.equal(s.plan, 'monthly'); assert.equal(s.style, 'night'); assert.equal(s.shop, 'Kardeşler Market'); assert.match(await pg.getAttribute('#waSend', 'href'), /wa\.me\/905550000000/); await shot('done');
  await pg.goto(base + '/admin'); await pg.fill('[name=user]', 'x'); await pg.fill('[type=password]', 'wrong'); await pg.click('.login button'); await pg.waitForFunction(() => document.querySelector('.error').textContent.includes('yanlış')); await shot('login', false);
  await pg.fill('[type=password]', 'right-password'); await pg.click('.login button'); await pg.waitForSelector('.list'); await pg.click('summary >> nth=0');
  await pg.selectOption('.manage select', 'talking'); await pg.waitForSelector('.manage .ok'); assert.equal(await pg.textContent('.chip >> nth=0'), 'Görüşülüyor'); await pg.check('.check input'); await pg.waitForTimeout(100); assert.ok(calls.some((c) => c[1] === 'request_access' && c[2].user_id === 's1')); await shot('panel');
  assert.equal(await pg.locator('a[href^="javascript"]').count(), 0); assert.equal(await pg.locator('.list img').count(), 0);
  await pg.click('nav >> text=Ayarlar'); await pg.fill('[type=tel]', '0555 111'); await pg.click('text=Numarayı kaydet'); await pg.waitForSelector('main .error'); await pg.fill('[type=tel]', '+90 555 222 33 44'); await pg.click('text=Numarayı kaydet'); await pg.waitForSelector('main .ok'); assert.ok(calls.some((c) => c[1] === 'settings' && c[2].whatsapp === '905552223344')); await shot('settings');
  role = 'store'; await pg.reload(); await pg.waitForSelector('.list'); await pg.click('summary >> nth=0'); assert.equal(await pg.locator('.manage').count(), 0);
  await pg.setViewportSize({ width: 375, height: 800 }); await fits('panel');
  for (const [n, p] of [['m-home', '/'], ['m-contact', '/contact']]) { await pg.goto(base + p); await pg.waitForLoadState('networkidle'); await shot(n); await fits(n); }
  assert.deepEqual(errors, []); console.log('site ok'); await b.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
