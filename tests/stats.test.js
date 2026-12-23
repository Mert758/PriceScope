// node --test tests/*.test.js
const test = require('node:test'), assert = require('node:assert');
global.window = globalThis; require('../web/stats.js');
const S = PS.stats, D = 864e5;
const p = { name: 'Desk lamp LED', barcode: '0012345678905', hist: [
  { t: 1 * D, me: 100, c: { a: 90 } }, { t: 2 * D, me: 100, c: { a: 80, b: 120 }, seen: ['a', 'b'] },
  { t: 3 * D, me: 110, c: { a: 80, b: 121 }, seen: ['b'], fx: { b: { rateOnly: true } } }, { t: 4 * D, me: 110, c: { a: 88, b: 121 }, seen: ['a'] } ] };

test('changes: real ones only, exchange-rate moves left out', () => {
  assert.deepEqual(S.moves(p).map(m => [m.t / D, m.cid, m.from, m.to, Math.round(m.pct)]), [[2, 'a', 90, 80, -11], [4, 'a', 80, 88, 10]]);
  assert.equal(S.moves(p, 3 * D).length, 1);
});
test('points: value at the start of the period is carried in and marked as not read', () => {
  assert.deepEqual(S.points(p, 'a', 2.5 * D).map(x => [x.t / D, x.v, x.read]), [[2.5, 80, false], [3, 80, false], [4, 88, true]]);
  assert.deepEqual(S.points(p, 'zzz'), []);
});
test('summary and market', () => {
  const s = S.summary(S.points(p, 'a'));
  assert.deepEqual([s.hi, s.lo, s.last, s.avg], [90, 80, 88, 84.5]); assert.ok(s.vol > 5 && s.vol < 6);
  assert.equal(S.summary([]), null);
  const m = S.market(100, [95, 110, 89, 0]); assert.deepEqual([m.lo, m.hi, m.n, Math.round(m.avg * 100) / 100], [89, 110, 3, 98]); assert.equal(S.market(100, []), null);
});
test('trend', () => { assert.equal(S.trend(p, ['a'], 0).dir, -1); assert.equal(S.trend(p, ['a'], 2.5 * D).dir, 1); assert.equal(S.trend(p, ['x'], 0), null); });
test('index starts at 100 and is independent of the price level', () => {
  const i = S.index([[{ t: 1, v: 10 }, { t: 2, v: 11 }], [{ t: 1, v: 1000 }, { t: 2, v: 900 }]], 0, 2);
  assert.deepEqual(i.map(x => Math.round(x.v * 100) / 100), [100, 100]);
});
test('CSV: separators, quotes, numbers, several competitors per product, bad rows', () => {
  const r = S.csvProducts(S.parseCsv('\ufeffÜrün;SKU;Fiyat;Rakip;Rakip linki;Rakip fiyatı\r\n"Lamba; ""A""";L1;1.299,90;X;https://x.com/p;1.250,00\r\nLamba;L1;1299,9;Y;javascript:alert(1);\r\nKötü;;abc;;;\r\n'));
  assert.equal(r.items.length, 1); assert.equal(r.items[0].name, 'Lamba; "A"'); assert.equal(r.items[0].me, 1299.9);
  assert.deepEqual(r.items[0].comps, [{ name: 'X', url: 'https://x.com/p', price: 1250 }, { name: 'Y', url: '', price: 0 }]); assert.deepEqual(r.bad, [4]);
  assert.equal(S.csvProducts(S.parseCsv('a,b\n1,2')).error, 'columns');
  assert.deepEqual(['1,299.90', '12,5', '1.299,90', '€ 7', 'x'].map(S.num), [1299.9, 12.5, 1299.9, 7, null]);
});
test('CSV export can not run formulas and can be read back', () => {
  const rows = [['=SUM(A1)', '-5', 'a"b']], t = S.toCsv(rows); assert.ok(t.includes(`"'=SUM(A1)"`)); assert.deepEqual(S.parseCsv(t), rows);
});
test('product matching', () => {
  assert.equal(S.match(p, { gtin: '12345678905' }), 'same'); assert.equal(S.match(p, { gtin: '99999999' }), 'diff');
  assert.equal(S.match({ name: 'Desk lamp LED' }, { name: 'LED desk lamp black' }), 'likely'); assert.equal(S.match({ name: 'Desk lamp LED' }, { name: 'Office chair' }), 'check'); assert.equal(S.match(p, {}), 'unknown');
});
