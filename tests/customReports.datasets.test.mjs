// Golden tests of the custom report data sets: grain (row count and unique keys) of every set, the fabric share split, progress day output
// from running totals, and that the sets show the same numbers as the screens (SO 30003525 from the real files).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { so3525 } from './so3525.mjs';
import { miniOrder } from './helpers.mjs';
import { buildFabricRows, buildShipmentRows } from '../src/lib/views.js';
import { lineFabricFacts } from '../src/lib/lineFacts.js';
import { latestByColor } from '../src/lib/progress.js';
import { shipmentRisk } from '../src/lib/shipmentRisk.js';
import { DATASETS, datasetList, dayDeltas, paramsWithDefaults } from '../src/lib/customReports/datasets.js';
import { loadDataset, clearReportCache } from '../src/browser/reportData.js';
import { createDemoDb } from '../src/browser/dbDemo.js';

const PDFS = ['po-91.pdf', 'po-94.pdf'];
const loadsOf = (order, more = {}) => ({ orders: new Map([[order.so_no, order]]), weekStart: 1, today: '2026-12-13', ...more });
const total = (rows, k) => rows.reduce((t, r) => t + (r[k] ?? 0), 0);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const unique = (rows, key) => assert.equal(new Set(rows.map(key)).size, rows.length, 'one row per grain key');

/** each column key appears in every row (blank = null, never undefined) and has the meta the engine reads */
function checkShape(set, rows) {
  for (const c of set.columns) {
    assert.ok(['T', 'N', 'D'].includes(c.type), `${set.key}.${c.key} type`);
    assert.ok(Array.isArray(c.aggs) && c.aggs.length, `${set.key}.${c.key} aggs`);
    assert.ok('unit' in c && 'onceKey' in c && 'allocated' in c, `${set.key}.${c.key} meta`);
    for (const r of rows) {
      assert.notEqual(r[c.key], undefined, `${set.key}.${c.key} missing in a row`);
      if (c.type === 'N' && r[c.key] !== null) assert.equal(typeof r[c.key], 'number', `${set.key}.${c.key} is a number`);
      if (c.type === 'D' && r[c.key] !== null) assert.match(r[c.key], /^\d{4}-\d{2}-\d{2}$/, `${set.key}.${c.key} is an ISO date`);
    }
  }
  assert.equal(new Set(set.columns.map((c) => c.key)).size, set.columns.length, 'column keys are unique');
}

test('registry: 8 sets, each ready with a grain line, needs and a version', () => {
  assert.deepEqual(Object.keys(DATASETS), ['orderLines', 'fabricBooking', 'fabricByLine', 'fabricReceived', 'shipmentLines', 'progress', 'shipped', 'forecastVsShipped']);
  for (const s of Object.values(DATASETS)) {
    assert.equal(s.ready, true, s.key);
    assert.match(s.grain, /^One row = /);
    assert.equal(s.version, 1);
    assert.ok(Array.isArray(s.needs) && s.needs.length);
  }
  assert.equal(datasetList().length, 8);
  assert.deepEqual(paramsWithDefaults('progress', {}), { mode: 'latest' });
});

test('orderLines: one row per ship line × colour; Σ qty = the Shipment screen for SO 30003525', async () => {
  const { db, order } = await so3525({ pdfs: PDFS });
  const rows = DATASETS.orderLines.build(loadsOf(order));
  const screen = buildShipmentRows(order);
  assert.equal(rows.length, 78);
  assert.equal(rows.length, screen.length);
  unique(rows, (r) => `${r.styleId}|${r.poNo}|${r.itemNo}|${r.ihod}|${r.colorCode}`);
  assert.equal(total(rows, 'qty'), total(screen, 'qty'));
  assert.equal(total(rows, 'qty'), 42698);
  assert.equal(total(rows, 'qty'), (await db.listOrders()).find((o) => o.so_no === '30003525').total_qty, 'and the Orders list total');
  checkShape(DATASETS.orderLines, rows);
  const ca = rows.find((r) => r.poNo === '4901977291' && r.itemNo === '00040' && r.colorCode === '002');
  assert.deepEqual([ca.country, ca.ihod, ca.shipWeek, ca.price, ca.qty, ca.cutPct], ['Canada', '2026-12-29', '2026-12-28', 12.65, 40, 4]);
  // ship week follows Settings › Shipment week (Sunday start)
  assert.equal(DATASETS.orderLines.build(loadsOf(order, { weekStart: 0 })).find((r) => r.ihod === '2026-12-29').shipWeek, '2026-12-27');
  assert.ok(DATASETS.orderLines.columns.filter((c) => c.allocated).every((c) => /\(allocated\)$/.test(c.label)));
  assert.deepEqual(DATASETS.orderLines.columns.find((c) => c.key === 'price').aggs, ['avg', 'min', 'max']);
});

test('orderLines: a SAP-built line (PO without PDF) takes its country from the buyer plan Destination of the same PO (review C1)', async () => {
  const { order } = await so3525({ pdfs: ['po-94.pdf'] });
  const plan = { lines: [
    { soNo: '30003525', poNo: '4901977291', itemNo: '00040', seq: 1, destination: 'CAN Sea 40', actualIhod: '2026-12-29', proposedIhod: '2027-01-01', orderQty: 45 },
    { soNo: '30003525', poNo: '4901977291', itemNo: '00050', seq: 1, destination: 'USA Sea 50', actualIhod: '2026-12-29', proposedIhod: '2027-01-01', orderQty: 2139 },
    { soNo: '30003525', poNo: '4901977291', itemNo: '00030', seq: 1, destination: 'United Kingdom Sea 30', actualIhod: '2027-01-05', proposedIhod: '2027-01-05', orderQty: 906 },
    { soNo: '30003525', poNo: '4901977293', itemNo: '00010', seq: 1, destination: 'AG Sea 10', actualIhod: '2027-01-07', proposedIhod: '2027-01-07', orderQty: 7513 },
  ] };
  assert.ok(DATASETS.orderLines.needs.includes('plan'));
  const rows = DATASETS.orderLines.build(loadsOf(order, { plan }));
  const sap = rows.filter((r) => r.itemNo === null);
  assert.ok(sap.length > 0);
  assert.ok(rows.every((r) => r.country !== null), 'no blank country');
  // the plan lines of the PO with the same date (SAP delivery date = plan Actual IHOD), item number dropped
  assert.ok(sap.filter((r) => r.poNo === '4901977291' && r.ihod === '2026-12-29').every((r) => r.country === 'CAN Sea / USA Sea'));
  assert.ok(sap.filter((r) => r.poNo === '4901977291' && r.ihod === '2027-01-05').every((r) => r.country === 'United Kingdom Sea'));
  assert.ok(sap.filter((r) => r.poNo === '4901977293').every((r) => r.country === 'AG Sea'));
  // a PO the plan does not list: "No PDF"
  assert.ok(sap.filter((r) => r.poNo === '4901977292').every((r) => r.country === 'No PDF'));
  // PDF lines keep the PDF country
  assert.ok(rows.filter((r) => r.poNo === '4901977294').every((r) => r.itemNo && ['Germany', 'UK', 'Canada', 'USA', 'China', 'Hong Kong'].includes(r.country)));
  // without a plan: every SAP line says "No PDF"
  assert.ok(DATASETS.orderLines.build(loadsOf(order)).filter((r) => r.itemNo === null).every((r) => r.country === 'No PDF'));
});

test('orderLines: reading the buyer plan does not add plan-only SOs to the order lines', async () => {
  const { db } = await so3525({ pdfs: PDFS });
  const r = await loadDataset('orderLines', {}, { ...db, getShipmentPlan: async () => ({ lines: [{ soNo: '39999999', poNo: 'PX', itemNo: '00010', seq: 1, destination: 'AG Sea 10', orderQty: 5 }] }), getOrder: db.getOrder, listOrders: db.listOrders }, {});
  assert.equal(r.rowCount, 78);
});

test('orderLines: cut / sew are the colour totals split over its lines (Σ = the latest total)', async () => {
  const { db, order } = await so3525({ pdfs: PDFS });
  const s = order.styles[0];
  await db.saveProgress([{ style_id: s.id, color_code: '002', day: '2026-11-29', cut_total: 2616, sew_input: 1000, print_in: 765, print_out: 765, parts: {} }]);
  const rows = DATASETS.orderLines.build(loadsOf(await db.getOrder('30003525'))).filter((r) => r.styleId === s.id && r.colorCode === '002');
  assert.equal(total(rows, 'cut'), 2616);
  assert.equal(total(rows, 'sew'), 1000);
  assert.equal(total(rows, 'printIn'), 765);
});

test('fabricBooking: the Fabric screen rows; a 2-colour fabric splits excess, leftover and total required into slices that add up', async () => {
  const { db, order } = await so3525({ pdfs: PDFS });
  const s = order.styles[0];
  const f = s.fabrics.find((x) => x.material === '000000001500090040');
  await db.updateFabric(f.id, { excess: 20, leftover: 10 });
  // link the black fabric to a second colour (100) as well
  const links = s.color_links.map((l) => ({ sapColorCode: l.sap_color_code, targetKind: l.target_kind, targetId: l.target_ref, auto: l.auto }));
  await db.saveColorLinks(s.id, [...links, { sapColorCode: '100', targetKind: 'fabric', targetId: f.id, auto: false }]);
  const o = await db.getOrder('30003525');
  const rows = DATASETS.fabricBooking.build(loadsOf(o));
  const screen = buildFabricRows(o).rows;
  assert.equal(rows.length, screen.length);
  unique(rows, (r) => `${r.styleId}|${r.fabricId}|${r.colorGroup}`);
  checkShape(DATASETS.fabricBooking, rows);
  const slices = rows.filter((r) => r.fabricId === f.id);
  assert.equal(slices.length, 2);
  near(total(slices, 'excessShare'), 20, 'Σ excess = the typed excess');
  near(total(slices, 'leftoverShare'), 10, 'Σ leftover = the typed leftover');
  near(total(slices, 'totalReq'), 759.26 + 20 - 10, 'Σ total required = the whole fabric');
  near(total(slices, 'required'), 759.26, 'Σ required = the booking');
  // the set never shows the whole excess / leftover on each slice
  assert.ok(!DATASETS.fabricBooking.columns.some((c) => c.key === 'excess' || c.key === 'leftover'));
  assert.equal(DATASETS.fabricBooking.columns.find((c) => c.key === 'excessShare').label, 'Excess (allocated)');
  // order qty counts once per style + colour
  const oq = DATASETS.fabricBooking.columns.find((c) => c.key === 'orderQty');
  const black = rows.filter((r) => r.styleId === s.id && r.colorGroup === '002');
  assert.ok(black.length > 1);
  assert.equal(new Set(black.map(oq.onceKey)).size, 1);
  assert.equal(black[0].orderQty, 2841);
  assert.deepEqual(DATASETS.fabricBooking.columns.find((c) => c.key === 'consDiffPct').aggs, ['avg']);
});

test('fabricByLine: one row per PO item × fabric × colour = the week sheet facts; balance = need − received', async () => {
  const { order } = await so3525({ pdfs: PDFS });
  const rows = DATASETS.fabricByLine.build(loadsOf(order));
  const facts = [...lineFabricFacts(order, null).values()].flat();
  assert.equal(rows.length, facts.length);
  assert.equal(rows.length, 314);
  unique(rows, (r) => `${r.soNo}|${r.poNo}|${r.itemNo}|${r.ihod}|${r.colour}|${r.fabricId}`);
  checkShape(DATASETS.fabricByLine, rows);
  near(total(rows, 'fabricQty'), total(facts, 'fabricQty'), 'Σ fabric need');
  for (const r of rows) near(r.balance, r.fabricQty - r.received, 'balance');
  assert.ok(rows.every((r) => r.ihod && r.shipWeek), 'every PDF line has its IHOD and week');
  // colour qty counts once per line + colour: Σ over distinct lines = the order qty of the linked colours
  const once = new Map(rows.map((r) => [DATASETS.fabricByLine.columns.find((c) => c.key === 'colorQty').onceKey(r), r.colorQty]));
  const linkedQty = total(buildShipmentRows(order).filter((r) => rows.some((x) => x.styleId === r.styleId && x.colour.startsWith(r.colorCode))), 'qty');
  assert.equal([...once.values()].reduce((t, v) => t + v, 0), linkedQty);
});

test('fabricByLine: SAP lines (no PDF) get each delivery date as its own row', () => {
  const o = miniOrder();
  o.styles[0].pos = [];
  o.styles[0].color_links = [{ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F1' }];
  o.styles[0].sap_lines.push({ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 500, delivery_date: '2026-12-20' });
  const rows = DATASETS.fabricByLine.build(loadsOf(o));
  assert.deepEqual(rows.map((r) => [r.itemNo, r.ihod, r.colorQty]), [[null, '2026-12-08', 1000], [null, '2026-12-20', 500]]);
  assert.equal(new Set(rows.map(DATASETS.fabricByLine.columns.find((c) => c.key === 'colorQty').onceKey)).size, 2);
});

test('fabricByLine: SAP-date lines of SO 30003525 keep their own cut; Σ cut qty (once per line) = the cut of the linked colours (review C3)', async () => {
  const { db, order: o0 } = await so3525({ pdfs: ['po-94.pdf'] });
  for (const s of o0.styles) for (const c of new Set(s.sap_lines.map((l) => l.color_code))) {
    await db.saveProgress([{ style_id: s.id, color_code: c, day: '2026-11-29', cut_total: 500, parts: {} }]);
  }
  const order = await db.getOrder('30003525');
  const rows = DATASETS.fabricByLine.build(loadsOf(order));
  const one = rows.find((r) => r.poNo === '4901977291' && r.colour.startsWith('100') && r.ihod === '2026-12-29');
  const two = rows.find((r) => r.poNo === '4901977291' && r.colour.startsWith('100') && r.ihod === '2027-01-05' && r.material === one.material);
  assert.deepEqual([one.colorQty, one.cutQty, two.colorQty, two.cutQty], [461, 461, 723, 39], 'the real split 461 + 39, not 39 + 39');
  const cutCol = DATASETS.fabricByLine.columns.find((c) => c.key === 'cutQty');
  const once = new Map(rows.map((r) => [cutCol.onceKey(r), r.cutQty]));
  const linked = buildShipmentRows(order).filter((r) => rows.some((x) => x.styleId === r.styleId && x.colour.startsWith(r.colorCode)));
  assert.equal([...once.values()].reduce((t, v) => t + v, 0), total(linked, 'cut'));
});

test('fabricReceived: one row per posting in the range; default = 90 days up to today', () => {
  const receipts = [
    { date: '2026-09-13', soNo: '1', style: 'A', material: 'M', description: 'D', color: '001', unit: 'KG', batch: 'B1', movement: '101', qty: 5 },
    { date: '2026-09-14', soNo: '1', style: 'A', material: 'M', description: 'D', color: '001', unit: 'KG', batch: 'B2', movement: '101', qty: 10 },
    { date: '2026-12-13', soNo: '1', style: 'A', material: 'M', description: '', color: '001', unit: 'KG', batch: '', movement: '102', qty: -3 },
    { date: '2026-12-14', soNo: '1', style: 'A', material: 'M', description: 'D', color: '001', unit: 'KG', batch: 'B4', movement: '101', qty: 7 },
  ];
  const rows = DATASETS.fabricReceived.build({ receipts, today: '2026-12-13' }, {});
  assert.deepEqual(rows.map((r) => r.qty), [10, -3]);
  assert.equal(rows[1].description, null, "'' is blank");
  checkShape(DATASETS.fabricReceived, rows);
  assert.equal(DATASETS.fabricReceived.build({ receipts, today: '2026-12-13' }, { from: '2026-01-01', to: '2026-12-31' }).length, 4);
});

test('shipmentLines: one row per buyer-plan line with the Shipments screen risk, week and month', async () => {
  const o = miniOrder({ received: [{ qty: 995, posting_date: '2026-11-20' }] });
  const base = { soNo: '30003525', poNo: 'P1', itemNo: '00010', season: '', styleNo: '', styleName: 'PADDY PRO', destination: 'Germany', actualIhod: '2026-12-08',
    exfactoryDate: '2026-11-28', trShoNo: '', buyerRemarks: '', buyerComments: '' };
  const plan = { lines: [
    { ...base, seq: 1, orderQty: 600, proposedIhod: '2026-12-08' },
    { ...base, seq: 2, orderQty: 400, proposedIhod: null },
    { ...base, soNo: '39999999', poNo: 'PX', seq: 1, orderQty: 50, proposedIhod: '2027-01-01', actualIhod: null },
  ] };
  const loads = loadsOf(o, { plan, notes: { lines: [], fabrics: [] }, today: '2026-12-01' });
  const rows = DATASETS.shipmentLines.build(loads);
  assert.equal(rows.length, 3);
  unique(rows, (r) => `${r.poNo}|${r.itemNo}|${r.seq}`);
  checkShape(DATASETS.shipmentLines, rows);
  assert.equal(total(rows, 'orderQty'), 1050);
  const risk = shipmentRisk(plan.lines[0], o, null, '2026-12-01', loads.notes);
  assert.equal(risk.atRisk, true);
  assert.equal(rows[0].risk, 'Fabric open, Fabric late, Cutting behind');
  assert.equal(rows[2].risk, 'Not in app');
  assert.deepEqual([rows[0].shipWeek, rows[0].shipMonth], ['2026-12-07', '2026-12']);
  assert.equal(rows[1].shipWeek, '2026-12-07', 'no Proposed IHOD: the Actual IHOD decides');
  assert.deepEqual([rows[2].shipWeek, rows[2].shipMonth], ['2026-12-28', '2026-12'], 'month = the month the week opens in (Jan 1 is in the week of Dec 28)');
  // all fabric received, far from the IHOD: OK
  const ok = DATASETS.shipmentLines.build({ ...loads, today: '2026-11-01', orders: new Map([['30003525', miniOrder({ received: [{ qty: 1000, posting_date: '2026-11-20' }] })]]) });
  assert.equal(ok[0].risk, 'OK');
});

test('shipmentLines: Week by Proposed IHOD (default), Actual IHOD or Ex-factory date, as on the Shipments screen (review M1)', () => {
  const plan = { lines: [{ soNo: '1', poNo: 'P1', itemNo: '00010', seq: 1, destination: 'AG Sea 10', orderQty: 10, proposedIhod: '2026-12-22', actualIhod: '2026-12-15', exfactoryDate: '2026-12-01' }] };
  const loads = { orders: new Map(), plan, notes: { lines: [], fabrics: [] }, weekStart: 1, today: '2026-12-13' };
  assert.deepEqual(DATASETS.shipmentLines.params.map((p) => [p.key, p.default]), [['basis', 'proposed']]);
  assert.deepEqual(paramsWithDefaults('shipmentLines', {}), { basis: 'proposed' });
  assert.equal(DATASETS.shipmentLines.build(loads, {})[0].shipWeek, '2026-12-21');
  assert.equal(DATASETS.shipmentLines.build(loads, { basis: 'actual' })[0].shipWeek, '2026-12-14');
  assert.equal(DATASETS.shipmentLines.build(loads, { basis: 'exfactory' })[0].shipWeek, '2026-11-30');
  assert.equal(DATASETS.shipmentLines.build(loads, { basis: 'exfactory' })[0].country, 'AG Sea', 'country = Destination without the item number');
});

test('progress: latest = latestByColor; day output = change of the running totals, Σ days = latest, totals never shown', () => {
  const o = miniOrder();
  const sid = o.styles[0].id;
  const progress = [
    { style_id: sid, color_code: '001', day: '2026-11-20', cut_total: 100, print_in: 50, parts: {} },
    { style_id: sid, color_code: '001', day: '2026-11-21', cut_total: 250, parts: {} },             // print not reported: stays 50
    { style_id: sid, color_code: '001', day: '2026-11-22', print_in: 120, sew_input: 40, parts: {} },
    { style_id: 'other-style', color_code: '001', day: '2026-11-22', cut_total: 999, parts: {} },    // not an order of the loads: left out
  ];
  const loads = loadsOf(o, { progress });
  const latest = DATASETS.progress.build(loads, { mode: 'latest' });
  assert.equal(latest.length, 1);
  checkShape(DATASETS.progress, latest);
  const lb = latestByColor(progress.slice(0, 3)).get(`${sid}|001`);
  assert.deepEqual([latest[0].cut, latest[0].printIn, latest[0].sewInput, latest[0].day], [lb.cut_total, lb.print_in, lb.sew_input, '2026-11-22']);
  assert.equal(latest[0].colour, '001-BLACK');
  const days = DATASETS.progress.build(loads, { mode: 'day' });
  assert.equal(days.length, 3);
  unique(days, (r) => `${r.styleId}|${r.colorCode}|${r.day}`);
  checkShape(DATASETS.progress, days);
  assert.deepEqual(days.map((r) => [r.day, r.cut, r.printIn, r.sewInput]), [['2026-11-20', 100, 50, 0], ['2026-11-21', 150, 0, 0], ['2026-11-22', 0, 70, 40]]);
  for (const k of ['cut', 'printIn', 'printOut', 'embIn', 'embOut', 'sewInput']) assert.equal(total(days, k), latest[0][k], `Σ day ${k} = latest`);
  assert.ok(!days.some((r) => r.cut === 250), 'the running total 250 is never a row value');
  // without loads.progress the orders' own daily_progress is used
  o.styles[0].daily_progress = progress.slice(0, 3);
  assert.deepEqual(DATASETS.progress.build(loadsOf(o), { mode: 'day' }), days);
  // a lower running total (a correction) gives a negative day
  assert.equal(dayDeltas([...progress.slice(0, 2), { style_id: sid, color_code: '001', day: '2026-11-23', cut_total: 240, parts: {} }]).at(-1).cut, -10);
});

test('shipped: one row per ship date × PO × file style, with the ship week', () => {
  const shippedRows = [
    { shipDate: '2026-12-08', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 100, excess: 2, short: 0 },
    { shipDate: '2026-12-08', poNo: 'P2', soNo: '', fileStyle: 'PAULE', shipped: 50, excess: 0, short: 5 },
    { shipDate: '2026-12-13', poNo: 'P1', soNo: '30003525', fileStyle: 'PADDY', shipped: 30, excess: 0, short: 0 },
  ];
  const rows = DATASETS.shipped.build({ shipped: shippedRows, weekStart: 1 });
  assert.equal(rows.length, 3);
  unique(rows, (r) => `${r.shipDate}|${r.poNo}|${r.fileStyle}`);
  checkShape(DATASETS.shipped, rows);
  assert.deepEqual(rows.map((r) => r.shipWeek), ['2026-12-07', '2026-12-07', '2026-12-07']);
  assert.equal(rows[1].soNo, null);
  assert.deepEqual([total(rows, 'shipped'), total(rows, 'excess'), total(rows, 'short')], [180, 2, 5]);
});

test('loader: reads each load once per session, shares orders between sets, Refresh reads again', async () => {
  const { db } = await so3525({ pdfs: PDFS });
  const calls = {};
  const spy = new Proxy(db, { get: (t, k) => (typeof t[k] === 'function' ? (...a) => { calls[k] = (calls[k] ?? 0) + 1; return t[k](...a); } : t[k]) });
  const cache = {};
  const a = await loadDataset('orderLines', {}, spy, cache);
  assert.equal(a.rowCount, 78);
  assert.equal(a.rows.length, 78);
  assert.equal(a.capped, false);
  assert.equal(a.columns, DATASETS.orderLines.columns);
  assert.match(a.asOf, /^\d{4}-\d{2}-\d{2}T/);
  const b = await loadDataset('fabricBooking', {}, spy, cache);
  assert.equal(b.rowCount, 83);
  assert.equal(calls.getOrder, 1, 'orders read once for both sets');
  assert.equal(await loadDataset('orderLines', {}, spy, cache), a, 'same rows from the cache');
  const p = await loadDataset('progress', { mode: 'day' }, spy, cache);
  assert.equal(p.rowCount, 0);
  assert.equal(calls.listProgress, 1);
  clearReportCache(cache);
  await loadDataset('orderLines', {}, spy, cache);
  assert.equal(calls.getOrder, 2, 'Refresh reads again');
});

test('loader: "Data as of" is the oldest read time of the loads used, not the moment the rows were built (review I3)', async () => {
  const { db } = await so3525({ pdfs: PDFS });
  const cache = {};
  const a = await loadDataset('orderLines', {}, db, cache);
  await new Promise((r) => setTimeout(r, 25));
  const b = await loadDataset('fabricBooking', {}, db, cache);   // built now, from the orders read before
  assert.equal(b.asOf, a.asOf);
  await new Promise((r) => setTimeout(r, 25));
  const p = await loadDataset('progress', { mode: 'day' }, db, cache);   // progress read now, orders earlier: the older one
  assert.equal(p.asOf, a.asOf);
  clearReportCache(cache);
  const c = await loadDataset('orderLines', {}, db, cache);
  assert.ok(c.asOf > a.asOf, 'Refresh reads again: a new stamp');
});

test('loader: receipts range, shipped rows and shipment plan from the demo store', async () => {
  const db = createDemoDb();
  await db.signIn('a@b', 'x');
  const r = await loadDataset('fabricReceived', { from: '2000-01-01', to: '2100-01-01' }, db, {});
  assert.equal(r.rowCount, 0);
  await db.saveShippedFile('s.xlsx', [{ shipDate: '2026-12-08', poNo: 'P1', soNo: '1', fileStyle: 'X', shipped: 10, excess: 0, short: 0 }]);
  const s = await loadDataset('shipped', {}, db, {});
  assert.deepEqual(s.rows.map((x) => [x.shipDate, x.shipped]), [['2026-12-08', 10]]);
  const sl = await loadDataset('shipmentLines', {}, db, {});
  assert.equal(sl.rowCount, 0);
});
