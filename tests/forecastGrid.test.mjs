import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { forecastTable, forecastExcelRows, forecastLayout, shippedByPoLayout, formulaLookup } from '../src/lib/forecastGrid.js';
import { buildWorkbook } from '../src/browser/styledExcel.js';

const month = (qty, value, fabReq = 0, fabRec = 0, fabBal = 0) => ({ qty, value, fabReq, fabRec, fabBal });
const row = { styleId: 's1', styleName: 'PADDY PRO', soNo: '30003525', unit: 'KG', price: 10.75, orderQty: 1620, excess: 20, shipped: 700, short: 0, balance: 920, pastDue: 320, later: 0,
  fabricReq: 1600, fabricRec: 800, fabricBal: 800,
  byMonth: { '2026-12': month(700, 7000), '2027-01': month(600, 7200, 600, 0, 600) },
  byDay: { '2026-12-07': { qty: 700, value: 7000, month: '2026-12' }, '2027-01-12': { qty: 600, value: 7200, month: '2027-01' } }, pos: [] };
const model = { months: ['2026-12', '2027-01'], rows: [row, { ...row, styleId: 's2', styleName: 'VEST 1190', orderQty: 100, byMonth: { '2026-12': month(0, 0), '2027-01': month(0, 0) }, byDay: {} }],
  totals: { orderQty: 1720, shipped: 1400, short: 0, balance: 1840, pastDue: 640, later: 0, fabricReq: 3200, fabricRec: 1600, fabricBal: 1600, price: null,
    byMonth: { '2026-12': month(1400, 14000), '2027-01': month(1200, 14400, 1200, 0, 1200) }, byDay: { '2026-12-07': { qty: 1400, value: 14000, month: '2026-12' } } } };

test('columns, two frozen, month blocks of five, then later', () => {
  const t = forecastTable(model, {});
  assert.equal(t.frozen, 2);
  assert.deepEqual(t.cols.slice(0, 13).map((c) => c.label), ['SO', 'Style', 'Unit', 'Order qty', 'Shipped', 'Short', 'Balance', 'Price/pcs', 'Fabric required', 'Fabric received', 'Fabric balance', 'Past due', 'Qty']);
  assert.equal(t.cols.length, 12 + 5 * 2 + 1);
  assert.equal(t.cols.at(-1).label, 'Later / no date');
  assert.deepEqual(t.head[0].filter((c) => c.colspan > 1).map((c) => [c.label, c.colspan]), [['Dec 2026', 5], ['Jan 2027', 5]]);
});

test('body cells carry raw values for copy and Excel, and text for the screen', () => {
  const t = forecastTable(model, {});
  const r = t.body[0];
  assert.equal(r.cells[3].v, 1620); assert.equal(r.cells[3].text, '1,620'); assert.equal(r.cells[7].text, '10.75'); assert.equal(r.cells[0].text, '3525');
  assert.equal(t.total[3].v, 1720); assert.equal(t.total[1].text, 'Total');
  const dec = t.cols.findIndex((c) => c.key === 'm:2026-12:qty');
  assert.equal(r.cells[dec].v, 700); assert.equal(t.body[1].cells[dec].text, '');
});

test('opening a month adds its days (only days that have shipments) before the month columns', () => {
  const t = forecastTable(model, { expanded: new Set(['2026-12']) });
  const keys = t.cols.map((c) => c.key);
  assert.ok(keys.indexOf('d:2026-12-07') < keys.indexOf('m:2026-12:qty'));
  assert.ok(!keys.includes('d:2027-01-12'));
  assert.equal(t.body[0].cells[keys.indexOf('d:2026-12-07')].v, 700);
  assert.deepEqual(t.head[0].filter((c) => c.label === 'Dec 2026').map((c) => c.colspan), [6]);
});

test('extra columns: a typed text column and a formula column (also over other extra columns)', () => {
  const extras = [{ id: 'a', name: 'Remark', kind: 'text', formula: null }, { id: 'b', name: 'Value left', kind: 'formula', formula: '=[Balance]*[Price/pcs]' }, { id: 'c', name: 'Double', kind: 'formula', formula: '=[Value left]*2' }];
  const t = forecastTable(model, { extras, cells: new Map([['a|PADDY PRO', 'hold']]) });
  const at = (label) => t.cols.findIndex((c) => c.label === label);
  assert.equal(t.body[0].cells[at('Remark')].text, 'hold'); assert.equal(t.body[1].cells[at('Remark')].text, '');
  assert.equal(t.body[0].cells[at('Value left')].v, 9890); assert.equal(t.body[0].cells[at('Double')].v, 19780);
  assert.equal(t.total[at('Value left')].v, null);
});

test('a broken or circular formula shows an error cell, not a crash', () => {
  const extras = [{ id: 'a', name: 'A', kind: 'formula', formula: '=[B]+1' }, { id: 'b', name: 'B', kind: 'formula', formula: '=[A]+1' }, { id: 'c', name: 'C', kind: 'formula', formula: '=[Nope]' }];
  const t = forecastTable(model, { extras });
  const at = (label) => t.cols.findIndex((c) => c.label === label);
  for (const n of ['A', 'B', 'C']) { const c = t.body[0].cells[at(n)]; assert.equal(c.text, '#ERROR'); assert.ok(c.error); }
});

test('Excel rows: two header lines, numbers stay numbers, totals last', () => {
  const rows = forecastExcelRows(forecastTable(model, { expanded: new Set(['2026-12']) }));
  assert.equal(rows.length, 2 + 2 + 1);
  assert.equal(rows[0][rows[1].indexOf('Order qty')], '');
  assert.ok(rows[0].includes('Dec 2026') && rows[0].includes('Jan 2027'));
  assert.equal(rows[2][rows[1].indexOf('Order qty')], 1620);
  assert.equal(rows.at(-1)[1], 'Total');
});

test('formulaLookup resolves names loosely, extras included, unknown throws', () => {
  const t = forecastTable(model, {});
  const look = formulaLookup(t, 0);
  assert.equal(look('balance'), 920); assert.equal(look('Price/pcs'), 10.75); assert.equal(look('Dec 2026 Qty'), 700);
  assert.throws(() => look('Nope'), /Unknown column/);
});

test('formatted Excel layout: title, month bands, header, striped styles, SUM totals', async () => {
  const t = forecastTable(model, { extras: [{ id: 'a', name: 'Remark', kind: 'text', formula: null }] });
  const L = forecastLayout(t, { from: '2026-12', to: '2027-01' });
  assert.deepEqual(L.rows.map((r) => r.kind), ['title', 'band', 'header', 'line', 'line', 'total']);
  assert.match(L.rows[0].values[0], /Shipment forecast — Dec 2026 to Jan 2027 · 2 styles/);
  assert.equal(L.rows[1].values.filter((v) => v === 'Dec 2026' || v === 'Jan 2027').length, 2);
  assert.deepEqual(L.rows.slice(3, 5).map((r) => r.zebra), [false, true]);
  const orderCol = t.cols.findIndex((c) => c.key === 'orderQty');
  assert.equal(L.rows.at(-1).formulas[orderCol].formula, 'SUM(D4:D5)');
  assert.equal(L.colFormats[orderCol], 'int'); assert.equal(L.colFormats[t.cols.findIndex((c) => c.key === 'price')], 'dec2');
  assert.equal(L.colFormats[t.cols.findIndex((c) => c.key === 'm:2027-01:fabReq')], 'dec1');
  assert.equal(L.rows.at(-1).formulas[t.cols.findIndex((c) => c.key === 'price')], undefined, 'price has no total');
  const wb = buildWorkbook(ExcelJS, [L, shippedByPoLayout([['Style', 'SO', 'PO', 'Ordered', 'Excess', 'Shipped', 'Short', 'Open', 'Corrected', 'Reason'], ['A', '3525', 'P1', 10, 0, 5, 0, 5, '', '']])]);
  const back = new ExcelJS.Workbook(); await back.xlsx.load(await wb.xlsx.writeBuffer());
  const ws = back.getWorksheet('Forecast');
  assert.equal(ws.getCell('A1').fill.fgColor.argb, 'FF1F4E79');
  const decCol = t.cols.findIndex((c) => c.key === 'm:2026-12:qty') + 1, janCol = t.cols.findIndex((c) => c.key === 'm:2027-01:qty') + 1;
  assert.notEqual(ws.getCell(2, decCol).fill.fgColor.argb, ws.getCell(2, janCol).fill.fgColor.argb, 'each month has its own colour');
  assert.equal(ws.getCell(6, orderCol + 1).value.formula, 'SUM(D4:D5)');
  assert.equal(ws.getCell(4, orderCol + 1).numFmt, '#,##0');
  assert.deepEqual([ws.views[0].xSplit, ws.views[0].ySplit], [2, 3]);
  assert.ok(ws.autoFilter && ws.pageSetup.orientation === 'landscape');
  assert.equal(back.getWorksheet('Shipped by PO').getCell('A1').value, 'Shipped by PO');
});
