// Golden tests of the report data set "Forecast vs shipped (month)": one row per style of the month; Σ forecast = the plan lines of the month
// on the chosen date basis, Σ shipped till today = the shipped-file rows of the month up to today (Not-in-app rows included); month boundaries
// (1st and last day), ship dates after today left out, "today" only from loads.today (Dhaka: never the UTC day); the loader's needs.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { miniOrder } from './helpers.mjs';
import { DIV0 } from '../src/lib/formula.js';
import { weekBasisDate } from '../src/lib/shipmentWeeks.js';
import { DATASETS, paramsWithDefaults } from '../src/lib/customReports/datasets.js';
import { NOT_IN_APP, monthOfToday } from '../src/lib/customReports/sets/forecastVsShipped.js';
import { loadDataset } from '../src/browser/reportData.js';

const SET = DATASETS.forecastVsShipped;
const total = (rows, k) => rows.reduce((t, r) => t + (typeof r[k] === 'number' ? r[k] : 0), 0);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);

const base = { soNo: '30003525', poNo: 'P1', itemNo: '00010', styleName: 'Paddy Pro', destination: 'Germany 10', actualIhod: null, proposedIhod: null, exfactoryDate: null };
const PLAN = [
  { ...base, seq: 1, orderQty: 600, proposedIhod: '2026-12-01', actualIhod: '2026-11-28' },     // 1st day of the month: due
  { ...base, seq: 2, orderQty: 400, proposedIhod: '2026-12-31', actualIhod: '2026-12-31' },     // last day: in the month, not due yet
  { ...base, seq: 3, orderQty: 70, actualIhod: '2026-12-14' },                                  // no Proposed IHOD: the Actual decides (= today)
  { ...base, seq: 4, orderQty: 30 },                                                            // no plan date: the app's PO date (12-08)
  { ...base, seq: 5, orderQty: 25, proposedIhod: '2026-11-30', actualIhod: '2026-12-02' },     // the day before the month
  { ...base, seq: 6, orderQty: 15, proposedIhod: '2027-01-01', actualIhod: '2027-01-01' },     // the day after the month
  { ...base, poNo: 'P9', itemNo: '00010', seq: 1, orderQty: 5, proposedIhod: '2026-12-20' },   // a PO the app lacks, same SO + style: matched by name
  { ...base, soNo: '39999999', poNo: 'PX', styleName: 'Mystery Tee', seq: 1, orderQty: 50, proposedIhod: '2026-12-10' },   // SO not in the app
];
const SHIPPED = [
  { shipDate: '2026-12-01', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 100, excess: 2, short: 0 },
  { shipDate: '2026-12-14', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 120, excess: 0, short: 3 },   // today
  { shipDate: '2026-12-15', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 999, excess: 0, short: 0 },   // after today
  { shipDate: '2026-12-31', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 777, excess: 0, short: 0 },   // last day, after today
  { shipDate: '2026-11-30', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 888, excess: 0, short: 0 },   // last month
  { shipDate: '2026-12-05', poNo: 'PX', soNo: '39999999', fileStyle: 'Mystery Tee', shipped: 20, excess: 0, short: 0 },
  { shipDate: '2026-12-06', poNo: 'ZZ99', soNo: '', fileStyle: 'Unknown', shipped: 9, excess: 0, short: 0 },          // nothing knows it
  { shipDate: '2026-12-07', poNo: '', soNo: '', fileStyle: 'Paddy X alias', shipped: 11, excess: 0, short: 0 },       // a planner's alias
];
const ALIASES = { paddyxalias: 'PADDY PRO' };
const loadsOf = (more = {}) => ({ orders: new Map([['30003525', miniOrder()]]), plan: { lines: PLAN }, shipped: SHIPPED, aliases: ALIASES, weekStart: 1, today: '2026-12-14', ...more });
const byKey = (rows) => new Map(rows.map((r) => [`${r.soNo}|${r.styleName}`, r]));

/** the two totals every month must keep, from the inputs alone */
function goldenTotals(rows, loads, month, basis = 'proposed') {
  const appDate = { 'P1|00010': '2026-12-08' };
  const planIn = loads.plan.lines.filter((l) => (weekBasisDate(l, basis) ?? appDate[`${l.poNo}|${l.itemNo}`] ?? '').slice(0, 7) === month);
  const shipIn = loads.shipped.filter((r) => r.shipDate.slice(0, 7) === month && r.shipDate <= loads.today);
  assert.equal(total(rows, 'forecastQty'), planIn.reduce((t, l) => t + l.orderQty, 0), `Σ forecast = plan lines of ${month} (${basis})`);
  assert.equal(total(rows, 'shippedTillToday'), shipIn.reduce((t, r) => t + r.shipped, 0), `Σ shipped = shipped rows of ${month} up to today`);
  assert.equal(total(rows, 'excess'), shipIn.reduce((t, r) => t + r.excess, 0));
  assert.equal(total(rows, 'short'), shipIn.reduce((t, r) => t + r.short, 0));
}

test('forecastVsShipped: registered and ready, params month (this month) and basis (as Shipment lines), columns in pcs / USD', () => {
  assert.equal(SET.ready, true);
  assert.equal(SET.label, 'Forecast vs shipped (month)');
  assert.match(SET.grain, /^One row = /);
  for (const n of ['orders', 'plan', 'shipped', 'aliases', 'today']) assert.ok(SET.needs.includes(n), n);
  assert.deepEqual(paramsWithDefaults('forecastVsShipped', {}), { month: null, basis: 'proposed' });
  assert.deepEqual(SET.params.find((p) => p.key === 'basis').options, DATASETS.shipmentLines.params[0].options);
  assert.equal(SET.params.find((p) => p.key === 'month').input, 'month');
  const units = Object.fromEntries(SET.columns.filter((c) => c.type === 'N').map((c) => [c.key, c.unit]));
  for (const k of ['forecastQty', 'dueTillToday', 'shippedTillToday', 'excess', 'short', 'balanceMonth', 'behindToday']) assert.equal(units[k], 'pcs', k);
  for (const k of ['pricePcs', 'forecastValue', 'shippedValue']) assert.equal(units[k], 'USD', k);
  assert.equal(SET.columns.find((c) => c.key === 'achievementPct').fmt, 'pct');
  assert.deepEqual(SET.columns.find((c) => c.key === 'pricePcs').aggs, ['avg', 'min', 'max']);
  assert.equal(monthOfToday('2026-12-14'), '2026-12');
});

test('forecastVsShipped: one row per style of the month; the hand-worked figures (proposed basis, today 14 Dec)', () => {
  const loads = loadsOf();
  const rows = SET.build(loads, {});
  assert.equal(new Set(rows.map((r) => `${r.soNo}|${r.styleName}`)).size, rows.length, 'one row per SO | style');
  for (const c of SET.columns) for (const r of rows) assert.notEqual(r[c.key], undefined, `${c.key} in every row`);
  const m = byKey(rows);
  assert.deepEqual([...m.keys()], ['30003525|PADDY PRO', '39999999|Mystery Tee', `null|${NOT_IN_APP}`]);
  const p = m.get('30003525|PADDY PRO');
  // forecast 600 (1st) + 400 (31st) + 70 (Actual = today) + 30 (app PO date) + 5 (P9 by SO + style); due = 600 + 70 + 30
  // shipped 100 (1st) + 120 (today) + 11 (alias); 999 / 777 after today and 888 of November left out
  assert.deepEqual([p.inApp, p.poNos, p.forecastQty, p.dueTillToday, p.shippedTillToday, p.excess, p.short, p.balanceMonth, p.behindToday],
    ['In app', 'P1, P9', 1105, 700, 231, 2, 3, 874, 469]);
  near(p.achievementPct, 231 / 700, 'achievement = shipped ÷ due');
  assert.equal(p.pricePcs, 10);
  assert.equal(p.forecastValue, 11050, 'P1 at its PO price, P9 (no price) at the style price');
  assert.equal(p.shippedValue, 2310);
  const x = m.get('39999999|Mystery Tee');
  assert.deepEqual([x.inApp, x.poNos, x.forecastQty, x.dueTillToday, x.shippedTillToday, x.pricePcs, x.forecastValue, x.shippedValue],
    ['Not in app', 'PX', 50, 50, 20, null, null, null], 'plan lines of an SO the app lacks, with the shipped rows of their PO');
  const n = m.get(`null|${NOT_IN_APP}`);
  assert.deepEqual([n.soNo, n.inApp, n.forecastQty, n.dueTillToday, n.shippedTillToday, n.balanceMonth, n.behindToday, n.achievementPct],
    [null, 'Not in app', 0, 0, 9, -9, -9, DIV0], 'shipped rows nothing knows; ÷ 0 is DIV0');
  goldenTotals(rows, loads, '2026-12');
  assert.equal(total(rows, 'forecastQty'), 1155);
  assert.equal(total(rows, 'shippedTillToday'), 260);
});

test('forecastVsShipped: month boundaries — the last day counts on the 31st, November keeps its 30th, ship dates after today never count', () => {
  const last = loadsOf({ today: '2026-12-31' });
  const rows = SET.build(last, {});
  const p = byKey(rows).get('30003525|PADDY PRO');
  assert.equal(p.dueTillToday, 1105, 'on the last day everything of the month is due');
  assert.equal(p.shippedTillToday, 100 + 120 + 999 + 777 + 11);
  goldenTotals(rows, last, '2026-12');
  const nov = SET.build(loadsOf(), { month: '2026-11' });
  const pn = byKey(nov).get('30003525|PADDY PRO');
  assert.deepEqual([pn.forecastQty, pn.dueTillToday, pn.shippedTillToday], [25, 25, 888], 'a past month: all of it is due, 30 Nov is in');
  goldenTotals(nov, loadsOf(), '2026-11');
  // the 1st of the month as today: the 1st counts, the 2nd does not
  const first = loadsOf({ today: '2026-12-01' });
  const f = byKey(SET.build(first, {})).get('30003525|PADDY PRO');
  assert.deepEqual([f.dueTillToday, f.shippedTillToday], [600, 100]);
  goldenTotals(SET.build(first, {}), first, '2026-12');
  // a future month: nothing is due or shipped yet
  const jan = SET.build(loadsOf(), { month: '2027-01' });
  assert.deepEqual(jan.map((r) => [r.styleName, r.forecastQty, r.dueTillToday, r.shippedTillToday]), [['PADDY PRO', 15, 0, 0]]);
  assert.equal(jan[0].achievementPct, DIV0);
  // a style with nothing in the month has no row; with no data at all: no rows
  assert.deepEqual(SET.build(loadsOf({ plan: { lines: [] }, shipped: [] }), {}), []);
  assert.deepEqual(SET.build({ orders: new Map(), today: '2026-12-14' }, {}), []);
});

test('forecastVsShipped: Actual IHOD and Ex-factory bases move the plan qty between months as on the Shipments screen', () => {
  for (const basis of ['actual', 'exfactory']) {
    for (const month of ['2026-11', '2026-12', '2027-01']) goldenTotals(SET.build(loadsOf(), { basis, month }), loadsOf(), month, basis);
  }
  const p = byKey(SET.build(loadsOf(), { basis: 'actual' })).get('30003525|PADDY PRO');
  // actual: seq 1 is 28 Nov (out), seq 5 is 2 Dec (in, due); seq 4 has no Actual: app date 12-08; P9 has no date at all (the app lacks the PO)
  assert.deepEqual([p.forecastQty, p.dueTillToday], [400 + 70 + 30 + 25, 70 + 30 + 25]);
});

test('forecastVsShipped: no aliases loaded → the alias row is not in app; totals still hold', () => {
  const loads = loadsOf({ aliases: undefined });
  const rows = SET.build(loads, {});
  assert.equal(byKey(rows).get('30003525|PADDY PRO').shippedTillToday, 220);
  assert.equal(byKey(rows).get(`null|${NOT_IN_APP}`).shippedTillToday, 20);
  goldenTotals(rows, loads, '2026-12');
});

test('forecastVsShipped: the loader reads plan, shipped rows and aliases; "today" is the Dhaka day, not the UTC day', async () => {
  const order = miniOrder();
  const db = {
    listOrders: async () => [{ so_no: '30003525' }], getOrder: async () => order,
    getShipmentPlan: async () => ({ lines: PLAN }), getShippedRows: async () => SHIPPED,
    getShippedMeta: async () => ({ aliases: ALIASES, corrections: {} }), getWeekStart: async () => 1,
  };
  const tz = process.env.TZ;
  process.env.TZ = 'Asia/Dhaka';
  // 31 Dec 2026, 20:30 UTC = 1 Jan 2027, 02:30 in Dhaka: the month is January (the UTC day would say December)
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T20:30:00Z') });
  try {
    const r = await loadDataset('forecastVsShipped', {}, db, {});
    assert.deepEqual(r.rows.map((x) => [x.styleName, x.forecastQty, x.dueTillToday]), [['PADDY PRO', 15, 15]], 'January, and 1 Jan is due');
    const dec = await loadDataset('forecastVsShipped', { month: '2026-12' }, db, {});
    goldenTotals(dec.rows, { plan: { lines: PLAN }, shipped: SHIPPED, today: '2027-01-01' }, '2026-12');
    // getShippedMeta missing or failing: no aliases, the set still builds
    const noMeta = await loadDataset('forecastVsShipped', { month: '2026-12' }, { ...db, getShippedMeta: async () => { throw new Error('no table'); } }, {});
    assert.equal(byKey(noMeta.rows).get(`null|${NOT_IN_APP}`).shippedTillToday, 9 + 11);
  } finally {
    mock.timers.reset();
    if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  }
});

test('forecastVsShipped: from the demo store (saved shipped file and alias), the month of today', async () => {
  const { createDemoDb } = await import('../src/browser/dbDemo.js');
  const db = createDemoDb();
  await db.signIn('a@b', 'x');
  await db.saveShippedFile('s.xlsx', [{ shipDate: '2026-12-08', poNo: 'P1', soNo: '', fileStyle: 'Odd name', shipped: 10, excess: 0, short: 0 }]);
  await db.saveShippedAlias('oddname', 'PADDY PRO');
  const r = await loadDataset('forecastVsShipped', { month: '2026-12' }, db, {});
  assert.deepEqual(r.rows.map((x) => [x.styleName, x.inApp, x.shippedTillToday]), [[NOT_IN_APP, 'Not in app', 10]], 'no SO saved: the alias names no app style');
  assert.equal(r.columns, SET.columns);
});

test('forecastVsShipped: each app style carries its order qty and sewing input (Production screen figures); input balance = the month\'s forecast qty − sewing input; styles the app lacks have none', () => {
  const cutDay = [{ style_id: 's1', color_code: '001', day: '2026-12-10', cut_total: 800, sew_input: 600, parts: {} }];
  const rows = SET.build(loadsOf({ orders: new Map([['30003525', miniOrder({ cutDay })]]) }), { month: '2026-12' });
  const paddy = rows.find((r) => r.styleName === 'PADDY PRO');
  assert.equal(paddy.orderQty, 1000);
  assert.equal(paddy.sewInput, 600);
  assert.equal(paddy.forecastQty, 1105);
  assert.equal(paddy.inputBalance, 505, 'month forecast 1105 − input 600');
  // another month: the same style-total input, that month's forecast (15 in January): more input than the month needs shows as a minus
  const jan = SET.build(loadsOf({ orders: new Map([['30003525', miniOrder({ cutDay })]]) }), { month: '2027-01' }).find((r) => r.styleName === 'PADDY PRO');
  assert.deepEqual([jan.forecastQty, jan.sewInput, jan.inputBalance], [15, 600, -585]);
  for (const r of rows.filter((x) => x.inApp !== 'In app')) assert.deepEqual([r.orderQty, r.sewInput, r.inputBalance], [null, null, null], r.styleName);
  // no progress stored yet: nothing put into sewing, so the whole month's forecast is the balance
  const none = SET.build(loadsOf(), { month: '2026-12' }).find((r) => r.styleName === 'PADDY PRO');
  assert.deepEqual([none.orderQty, none.sewInput, none.inputBalance], [1000, 0, 1105]);
  for (const k of ['orderQty', 'sewInput', 'inputBalance']) assert.ok(SET.columns.some((c) => c.key === k && c.type === 'N' && c.unit === 'pcs'), k);
});
