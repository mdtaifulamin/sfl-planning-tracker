import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeForecast, compact } from '../src/lib/forecastSummary.js';

const m = (qty, value, fabReq = 0, fabRec = 0, fabBal = 0) => ({ qty, value, fabReq, fabRec, fabBal });
const row = (name, so, o) => ({ styleName: name, soNo: so, unit: 'KG', pastDue: 0, fabricBal: 0, byMonth: { '2026-12': m(0, 0), '2027-01': m(0, 0) }, ...o });
const model = { months: ['2026-12', '2027-01'], flags: [{}, {}, {}],
  rows: [row('A', '30003398', { pastDue: 500, byMonth: { '2026-12': m(100, 1000, 50, 20, 30), '2027-01': m(0, 0) } }), row('B', '30003430', { pastDue: 0, byMonth: { '2026-12': m(50, 400), '2027-01': m(300, 5000, 100, 100, 0) } }), row('C', '30003430', { pastDue: 900, fabricBal: 90 })],
  totals: { orderQty: 5000, shipped: 1000, balance: 2000, pastDue: 1400, later: 100, fabricReq: 800, fabricRec: 600, fabricBal: 110,
    byMonth: { '2026-12': m(150, 1400, 50, 20, 30), '2027-01': m(300, 5000, 100, 100, 0) } } };

test('only the chosen months count: past due and past shipments are left out', () => {
  const s = summarizeForecast(model), k = s.kpis;
  assert.deepEqual([k.qty, k.value, k.styles, k.peakMonth, k.peakValue], [450, 6400, 2, 'Jan 2027', 5000]);
  assert.deepEqual([k.fabReq, k.fabRec, k.fabBal, k.fabCoveredPct], [150, 120, 30, 80]);
  assert.ok(!('pastDue' in k) && !('orderQty' in k) && !('shipped' in k), 'no whole-order figures');
  assert.deepEqual(s.months.map((x) => x.label), ['Dec 2026', 'Jan 2027']); assert.equal(s.maxMonthValue, 5000);
});
test('ranked lists: biggest first, zero left out, row with only past due (C) never appears', () => {
  const s = summarizeForecast(model);
  assert.deepEqual(s.topValue.map((x) => [x.styleName, x.value]), [['B', 5400], ['A', 1000]]);
  assert.deepEqual(s.topQty.map((x) => [x.styleName, x.qty]), [['B', 350], ['A', 100]]);
  assert.deepEqual(s.topFabric.map((x) => [x.styleName, x.fabricBal]), [['A', 30]]);
  assert.ok(!s.topValue.concat(s.topQty, s.topFabric).some((x) => x.styleName === 'C'));
});
test('an empty forecast gives zeros and no crash', () => {
  const s = summarizeForecast({ months: ['2026-12'], flags: [], rows: [], totals: { orderQty: 0, shipped: 0, balance: 0, pastDue: 0, later: 0, fabricReq: 0, fabricRec: 0, fabricBal: 0, byMonth: { '2026-12': m(0, 0) } } });
  assert.deepEqual([s.kpis.fabCoveredPct, s.kpis.peakMonth, s.topValue.length], [0, '', 0]);
});
test('compact numbers', () => {
  assert.deepEqual([compact(950), compact(12345), compact(1966591), compact(2000000), compact(0), compact(45.26)], ['950', '12.3K', '1.97M', '2M', '0', '45.3']);
});
