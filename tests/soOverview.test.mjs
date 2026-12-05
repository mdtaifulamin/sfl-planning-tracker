import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soOverview } from '../src/lib/soOverview.js';

const ship = (styleName, ihod, qty, extra = {}) => ({ styleName, ihod, qty, cut: 0, sew: 0, sewBalance: qty, poNo: 'P1', fromSap: false, ...extra });
const fab = (styleName, unit, weeks, extra = {}) => ({ styleName, unit, groupLabel: '001 BLACK', description: 'SJ 160', weeks, ...extra });

test('SO overview: next shipment week, totals, cutting and sewing balance', () => {
  const shipRows = [
    ship('A', '2026-11-24', 100, { cut: 100, sew: 100, sewBalance: -3 }),   // shipped week, before today
    ship('A', '2026-12-08', 300, { cut: 330, sew: 200, sewBalance: 109 }),
    ship('B', '2026-12-09', 200, { cut: 0, sewBalance: 206 }),
    ship('B', '2026-12-15', 400, { cut: 0, sewBalance: 412 }),
  ];
  const o = soOverview({ shipRows, fabricRows: [], flags: [], today: '2026-12-05' });
  assert.equal(o.pcs, 1000);
  assert.equal(o.styleCount, 2);
  assert.deepEqual(o.next, { week: '2026-12-07', pcs: 500, styles: 2 });
  assert.deepEqual(o.weeks.map((w) => [w.week, w.pcs]), [['2026-12-07', 500], ['2026-12-14', 400]]);
  assert.equal(o.cut, 430);
  assert.equal(o.cutPct, 43);
  assert.equal(o.sewBalance, 727, 'negative balances (over-input) do not reduce the total');
});

test('SO overview: fabric still short per unit (trims apart), styles and attention ranked by shortage', () => {
  const fabricRows = [
    fab('A', 'KG', { '2026-12-07': { short: 10.04 }, '2026-12-14': { short: 0 } }),
    fab('A', 'PC', { '2026-12-07': { short: 50 } }, { description: 'Collar' }),
    fab('B', 'KG', { '2026-12-14': { short: 780 } }, { description: 'Interlock 220' }),
    fab('B', 'YD', { '2026-12-14': { short: 20 } }),
    fab('C', 'KG', { '2026-12-14': { short: 0 } }),
  ];
  const shipRows = [ship('A', '2026-12-08', 10), ship('B', '2026-12-15', 10), ship('C', '2026-12-16', 10)];
  const o = soOverview({ shipRows, fabricRows, flags: [], today: '2026-12-05' });
  assert.deepEqual(o.fabricShort, [{ unit: 'KG', qty: 790, styles: 2 }, { unit: 'YD', qty: 20, styles: 1 }]);
  const a = o.styles.find((s) => s.name === 'A');
  assert.deepEqual(a.short, [{ unit: 'KG', qty: 10 }]);
  assert.equal(a.next, '2026-12-08');
  assert.deepEqual(o.styles.find((s) => s.name === 'C').short, []);
  assert.equal(o.shortages[0].style, 'B');
  assert.equal(o.shortages[0].qty, 780);
  assert.equal(o.shortages[0].description, 'Interlock 220');
  assert.ok(!o.shortages.some((x) => x.unit === 'PC'), 'trims are not listed as fabric shortages');
});

test('SO overview: a fabric not linked to a colour has no week cells, so its whole balance counts as still to get', () => {
  const fabricRows = [fab('A', 'KG', {}, { unlinked: true, balance: 120.04, groupLabel: 'Other fabrics & trims (not linked to a color)' })];
  const o = soOverview({ shipRows: [ship('A', '2026-12-08', 10)], fabricRows, flags: [], today: '2026-12-05' });
  assert.deepEqual(o.fabricShort, [{ unit: 'KG', qty: 120, styles: 1 }]);
  assert.equal(o.shortages[0].firstWeek, null);
});

test('SO overview: flags — open checks and POs still without a PDF', () => {
  const shipRows = [ship('A', '2026-12-08', 10, { poNo: '49001', fromSap: true }), ship('A', '2026-12-09', 10, { poNo: '49001', fromSap: true }), ship('B', '2026-12-09', 10, { poNo: '49002' })];
  const flags = [
    { id: '1', kind: 'qty_differs', checked: false, detail: { poNo: '49002', colorCode: '001', size: 'M', sap: 10, po: 12 } },
    { id: '2', kind: 'price_differs', checked: true, detail: { poNo: '49003', colorCode: '001', message: 'price' } },
  ];
  const o = soOverview({ shipRows, fabricRows: [], flags, today: '2026-12-05' });
  assert.deepEqual(o.noPdfPos, ['49001']);
  assert.equal(o.openChecks, 1);
  assert.equal(o.flagCount, 2);
});

test('SO overview: an SO with nothing still to ship has no next week', () => {
  const o = soOverview({ shipRows: [ship('A', '2026-10-01', 10)], fabricRows: [], flags: [], today: '2026-12-05' });
  assert.equal(o.next, null);
  assert.deepEqual(o.weeks, []);
  assert.equal(o.cutPct, 0);
});
