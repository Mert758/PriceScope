// Clicks through the main workflows in a real browser. Usage: npm run build && npx vite preview & npm run e2e
// Each scenario has its own browser profile and they run at the same time. Set E2E_ONLY=name to run one.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const URL_ = process.env.E2E_URL ?? 'http://localhost:4173/'
const ok = (c, m) => { if (!c) throw new Error('Expected: ' + m) }
const num = s => Number(s.replace(/[^\d.-]/g, ''))
async function open(browser, name) {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 900 }, acceptDownloads: true }), p = await ctx.newPage(), errors = []
  p.setDefaultTimeout(8000)
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  await p.goto(URL_)
  const go = async h => { await p.goto(URL_ + '#' + h); await p.locator('main h1').waitFor(); await p.waitForTimeout(350) }
  const as = async who => { if (await p.getByRole('button', { name: 'Sign out' }).count()) await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: who }).click({ timeout: 45000 }); await p.locator('main h1').waitFor() }
  // While a dialog is open, everything behind it is out of reach, so look inside the dialog only.
  const scope = async () => { await p.waitForTimeout(150); return (await p.locator('dialog[open]').count()) ? p.locator('dialog[open]').last() : p.locator('body') }
  const lazy = find => Object.fromEntries(['click', 'fill', 'selectOption', 'waitFor', 'check'].map(m => [m, async (...a) => find(await scope())[m](...a)]))
  const field = l => lazy(s => s.getByLabel(l, { exact: false }).first())
  const btn = n => lazy(s => s.getByRole('button', { name: n, exact: true }).first())
  const toast = t => p.getByText(t).first().waitFor()
  return { name, p, go, as, field, btn, toast, errors, ctx }
}
const scenarios = {
  async finance({ p, as, go, field, btn, toast }) {
    await as('Sofia Lindqvist')
    const income = async () => { await go('/'); await p.getByText('Income this month').waitFor(); return num(await p.locator('a', { hasText: 'Income this month' }).locator('div').nth(1).innerText()) }
    const before = await income()
    await go('/finance'); await p.getByRole('combobox', { name: 'Status' }).selectOption('overdue')
    await p.locator('tbody tr').first().click()
    await field('Amount').fill('999999'); await btn('Record payment').click(); await toast('higher than the open balance')
    await field('Amount').fill('100'); await btn('Record payment').click(); await toast('Payment recorded')
    await p.waitForTimeout(400); await btn('Close').click()
    ok(await income() === before + 100, `income rises by 100 (${before} → ${await income()})`)
    await p.reload(); await p.locator('main h1').waitFor(); ok(await income() === before + 100, 'payment survives a reload')
    await go('/finance/expenses'); await btn('Add expense').click(); await btn('Save').click(); await toast('Fill in this field.')
    await field('Building').selectOption({ label: 'Mill Lane 12' }); await field('Amount').fill('77.50'); await field('Description').fill('Test bulb'); await btn('Save').click(); await toast('Saved')
    await p.getByPlaceholder('Search').fill('test bulb'); await p.getByText('€77.50').first().waitFor()
    const [d] = await Promise.all([p.waitForEvent('download'), btn('Export CSV').click()]); ok(d.suggestedFilename().endsWith('.csv'), 'a CSV downloads')
    await p.locator('tbody').getByRole('button', { name: 'Delete' }).click(); await btn('Delete').click(); await toast('Deleted')
    await p.getByPlaceholder('Search').fill(''); await go('/finance'); await btn('Remind all overdue').click(); await toast('have no RENTWISE account')
  },
  async property({ p, as, go, field, btn, toast }) {
    await as('Sofia Lindqvist'); await go('/buildings'); await btn('Add building').click()
    await field('Name').fill('Test Tower'); await field('Address').fill('Testweg 1'); await field('Floors').fill('3')
    await p.locator('dialog input[type=file]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
    await btn('Save').click(); await p.getByRole('heading', { name: 'Test Tower' }).waitFor(); await p.locator('img[alt="Test Tower"]').waitFor()
    await btn('Add several').click(); await p.locator('dialog').getByRole('button', { name: 'Create' }).click(); await toast('Saved'); await p.getByText('0 of 6 occupied').waitFor()
    await p.getByRole('link', { name: 'Apartment 101: Vacant' }).click(); await btn('Move in a resident').click()
    await field('Resident').selectOption('new'); await field('Full name').fill('Test Tenant'); await field('E-mail').fill('tenant@test.example'); await field('Monthly rent').fill('1000'); await btn('Save').click(); await toast('Saved')
    await p.getByRole('link', { name: 'Test Tenant' }).first().waitFor(); await go('/buildings'); await p.getByText('1 of 6 occupied').waitFor()
    await go('/people'); await p.getByPlaceholder('Search').fill('Test Tenant'); await btn('Invite').click(); const link = await p.locator('dialog input[readonly]').inputValue(); ok(link.includes('#/invite/'), 'invitation link shown'); await btn('Close').click()
    await btn('Sign out').click(); await p.goto(link); await p.reload(); await field('Full name').fill('Test Tenant'); await field('E-mail').fill('tenant@test.example'); await btn('Create account').click(); await btn('Accept invitation').click()
    await p.getByText('Test Tower, 101').first().waitFor(); ok(!(await p.locator('nav').innerText()).includes('Finance'), 'tenant has no finance menu')
    await go('/finance'); ok(!(await p.locator('main').innerText()).includes('Transactions'), 'tenant cannot open the finance page by address')
  },
  async maintenance({ p, as, go, field, btn, toast }) {
    await as('Marc Dubois'); await go('/maintenance'); await btn('Report a problem').click(); await field('Title').fill('Broken doorbell'); await field('Description').fill('No sound at all.'); await field('Priority').selectOption('high'); await btn('Send').click()
    await p.getByRole('heading', { name: 'Broken doorbell' }).waitFor(); ok(await p.getByText('Manage', { exact: true }).count() === 0, 'resident has no management controls')
    await as('Sofia Lindqvist'); await p.getByText('New request: Broken doorbell').waitFor(); await go('/maintenance'); await p.getByRole('link', { name: 'Broken doorbell' }).click()
    await p.locator('main select').first().selectOption({ index: 1 }); await toast('Saved'); await p.waitForTimeout(300); await p.locator('main select').nth(1).selectOption('completed'); await p.waitForTimeout(700)
    await p.getByPlaceholder('Write a comment').fill('Bell replaced.'); await btn('Send').click(); await p.getByText('Bell replaced.').nth(0).waitFor()
    await as('Marc Dubois'); await p.getByText('“Broken doorbell” is now: Completed').waitFor(); await go('/maintenance'); await p.getByRole('combobox', { name: 'Status' }).selectOption('completed'); await p.getByRole('link', { name: 'Broken doorbell' }).click(); await p.getByText('Bell replaced.').waitFor()
  },
  async communication({ p, as, go, field, btn, toast }) {
    await as('Sofia Lindqvist'); await go('/announcements'); await btn('New announcement').click(); await field('Type').selectOption('emergency'); await field('Send to').selectOption('residents'); await p.locator('dialog').getByLabel('Marc Dubois').check(); await field('Title').fill('Gas smell'); await p.locator('dialog textarea').fill('Leave the house.'); await btn('Publish').click(); await toast('Published')
    await go('/messages'); await p.getByRole('link', { name: /Marc Dubois/ }).click(); await p.locator('main textarea').fill('Are you safe?'); await btn('Send').click(); await p.getByText('Are you safe?').waitFor()
    await as('Marc Dubois'); await p.getByText('Emergency: Gas smell').waitFor(); await go('/messages'); await p.getByText('Are you safe?').waitFor(); await p.locator('main textarea').fill('Yes, thanks'); await btn('Send').click(); await p.getByText('Yes, thanks').waitFor()
    await as('Elena Marchetti'); await go('/announcements'); ok(!(await p.locator('main').innerText()).includes('Gas smell'), 'owner does not see a message for one resident')
  },
  async platform({ p, as, go, field, btn, toast }) {
    await as('Grace Okafor'); await go('/settings/subscription'); await p.locator('section', { hasText: 'Business' }).getByRole('button', { name: 'Request this plan' }).click(); await toast('Request sent')
    await p.getByRole('button', { name: 'Sign out' }).click(); await p.getByRole('button', { name: /^Platform administrator/ }).click(); await p.locator('main h1').waitFor()
    await go('/platform/organisations'); await p.locator('tr', { hasText: 'Cedar Court' }).getByRole('button', { name: 'Plan' }).click(); await btn('Save').click(); await toast('Saved')
    await go('/platform/plans'); await p.locator('section', { hasText: 'Starter' }).getByRole('button', { name: 'Edit' }).click(); await field('Building limit').fill('4'); await btn('Save').click(); await p.getByText('Up to 4 buildings').waitFor()
    await as('Grace Okafor'); await go('/reports'); await btn('Export CSV').waitFor(); await go('/settings/log'); await p.getByText('Subscription: Changed').first().waitFor()
  },
  async dark({ p, as, go, btn, toast }) {
    await btn('Switch to dark mode').click({ timeout: 45000 }); await as('Sofia Lindqvist'); await p.getByText('Live activity').waitFor()
    const ask = async (text, key = 'Enter') => { await p.locator('#command').fill(text); await p.locator('#command').press(key) }
    await ask('Which apartments have outstanding payments?'); await p.getByText('Departments consulted').waitFor(); await p.getByText('From your records, without AI').waitFor(); await btn('Close').click()
    await ask('How much did Linden Court spend on repairs?'); await p.getByText('€3,720.00').waitFor(); await btn('Close').click()
    await ask('qwxz blorb'); await p.getByText('I found no matching record').waitFor(); await btn('Close').click()
    await ask('open Linden Court 103'); await p.getByRole('heading', { name: 'Apartment 103' }).waitFor()
    await go('/departments'); const nodes = p.locator('div.relative > button'), n = await nodes.count(); ok(n >= 20, `at least 20 departments (${n})`)
    for (let i = 0; i < n; i++) { await nodes.nth(i).click(); await p.locator('dialog[open]').getByRole('link').first().waitFor(); await btn('Close').click() }
    await go('/decisions'); const open = async () => Number((await p.getByText(/decisions waiting/).innerText()).split(' ')[0]), before = await open()
    await btn('Approve').click(); await toast('Saved'); await p.waitForTimeout(500); ok(await open() === before - 1, 'approving settles the decision'); await go('/maintenance'); await p.locator('tr', { hasText: 'No hot water since this morning' }).getByText('Assigned').waitFor()
    await go('/decisions'); await btn('Reject').click(); await toast('Rejected'); await p.reload(); await p.getByText(/decisions waiting/).waitFor(); ok(await open() === before - 2, 'a rejected decision stays away after a reload')
    await go('/'); await btn('Collapse menu').click(); await btn('Switch to light mode').click(); await p.getByRole('heading', { name: 'Hello, Sofia' }).waitFor(); ok(await p.getByRole('link', { name: 'Decision center' }).count() === 0, 'light mode is unchanged')
  },
  async workspace({ p, go, field, btn, toast }) {
    await btn('Start with an empty workspace').click({ timeout: 45000 }); await field('Full name').fill('Deniz Test'); await field('E-mail').fill('deniz@test.example'); await btn('Create account').click()
    await field('Organisation name').fill('Test Sitesi'); await field('Currency').selectOption('TRY'); await field('Time zone').selectOption('Europe/Istanbul'); await btn('Create').click(); await p.getByText('Add your first building').waitFor()
    await go('/automations'); await btn('Run now').click(); await toast('Saved')
    await p.getByRole('combobox', { name: 'Language' }).selectOption('tr'); await p.getByRole('heading', { name: 'Otomasyonlar' }).waitFor(); await go('/finance'); await p.getByText('₺0,00').first().waitFor()
    await p.getByRole('combobox', { name: 'Dil' }).selectOption('ar'); await p.waitForTimeout(500); ok(await p.evaluate(() => document.documentElement.dir) === 'rtl', 'Arabic is laid out right to left')
    await p.reload(); await p.getByRole('heading', { name: 'المالية' }).waitFor()
  },
}
const browser = await chromium.launch(), names = Object.keys(scenarios).filter(n => !process.env.E2E_ONLY || n === process.env.E2E_ONLY)
const results = await Promise.all(names.map(async n => {
  const s = await open(browser, n), t = Date.now()
  try { await scenarios[n](s); if (s.errors.length) throw new Error('Browser errors: ' + [...new Set(s.errors)].join(' | ')); return [n, true, Date.now() - t] }
  catch (e) { await s.p.screenshot({ path: `${process.env.E2E_SHOTS ?? '/tmp'}/e2e-${n}.png` }).catch(() => {}); return [n, false, String(e.message).slice(0, 700)] }
}))
await browser.close()
for (const [n, good, x] of results) console.log(good ? `ok    ${n} (${x} ms)` : `FAIL  ${n}: ${x}`)
process.exit(results.every(r => r[1]) ? 0 : 1)
