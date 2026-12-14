import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekSheetGrid, pendingFabricGrid } from '../src/lib/weekSheetGrid.js';
import { buildWeekSheet } from '../src/lib/shipmentSheet.js';
import { miniOrder } from './helpers.mjs';

const line = (o = {}) => ({ poNo: 'P1', itemNo: '00010', seq: 1, soNo: '30003525', styleName: 'Paddy Pro X', styleNo: '50566736', destination: 'AG Sea 10', orderQty: 1000,
  actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });
const make = (lines = [line()], notes = { lines: [], fabrics: [] }, order = miniOrder()) =>
  buildWeekSheet({ lines, orders: new Map([['30003525', order]]), notes, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25' });

test('main grid: title, header, line row, fabric row, style total with merchandiser', () => {
  const o = miniOrder(); o.styles[0].merchandiser = 'Mr. Khalil';
  const notes = { lines: [{ poNo: 'P1', itemNo: '00010', seq: 1, scanQty: 40, shortQty: null, tr: 'T1', lineNumber: '7', remarks: 'hold' }], fabrics: [] };
  const { name, grid } = weekSheetGrid(make([line()], notes, o), '2026-12-07', 'week');
  assert.equal(name, '7-Dec');
  assert.equal(grid[0][0], 'Shipment Schedule');
  assert.equal(grid[1].length, 24);
  assert.deepEqual(grid[1].slice(14, 18), ['Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal']);
  assert.deepEqual(grid[1].slice(0, 8), ['SO', 'Style', 'PO', 'Destination', 'Style Number', 'Order qty', 'Scan qty', 'Short Qty']);
  // the line (PO, country, order qty ...) and the first fabric share ONE row, like the owner's sheet
  assert.deepEqual(grid[2].slice(0, 11), [3525, 'PADDY PRO', 'P1', 'AG Sea 10', '50566736', 1000, 40, '', 'T1', '7', 'hold']);
  const f = grid[2];
  assert.deepEqual([f[11], f[12], f[14], f[15], f[16], f[17], f[18], f[19], f[20]], ['KG', 'SD PIQUE (001 BLACK)', 1000, 995, '', 5, 1000, 0, 1000]);
  const total = grid[3];
  assert.deepEqual([total[1], total[3], total[5], total[6], total[14], total[17]], ['PADDY PRO Total', 'Mr. Khalil', 1000, 40, 1000, 5]);
});

test('corrections are in the numbers; a month sheet is named by month', () => {
  const notes = { lines: [], fabrics: [{ poNo: 'P1', itemNo: '00010', seq: 1, fabricId: 'F1', cuttingStatus: 'Cutting ok', overrideField: 'fabricQty', overrideValue: 1200, reason: 'r' }] };
  const { grid } = weekSheetGrid(make([line()], notes), '2026-12-07', 'week');
  assert.deepEqual([grid[2][14], grid[2][17], grid[2][21]], [1200, 205, 'Cutting ok']);
  assert.equal(weekSheetGrid(make(), '2026-12', 'month').name, 'Dec-2026');
});

test('pending grid: only balances above 0.5, summed per style + fabric, split parts counted once', () => {
  const lines = [line({ orderQty: 600 }), line({ seq: 2, orderQty: 400 })];
  const { name, grid } = pendingFabricGrid(make(lines), '2026-12-07', 'week', 'Hugo Boss');
  assert.equal(name, 'Fabrics');
  assert.equal(grid[0][0], "Shipment: 7-Dec'26, Buyer: Hugo Boss");
  assert.deepEqual(grid[1], ['SO', 'Style', 'Fabric color', 'Fabric QTY', 'Del. Date']);
  assert.deepEqual(grid.slice(2), [[3525, 'PADDY PRO', 'SD PIQUE (001 BLACK)', 5, '']]);
});

test('pending grid: nothing pending gives only the title and header', () => {
  const o = miniOrder({ received: [{ qty: 1000, posting_date: '2026-11-20' }] });
  assert.equal(pendingFabricGrid(make([line()], undefined, o), '2026-12-07', 'week', 'Hugo Boss').grid.length, 2);
});

test('a line of an SO not in the app gives a line row only', () => {
  const sheet = buildWeekSheet({ lines: [line()], orders: new Map(), notes: { lines: [], fabrics: [] }, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: null });
  const { grid } = weekSheet0(sheet);
  assert.equal(grid.length, 4);   // title, header, line row, total
});
function weekSheet0(sheet) { return weekSheetGrid(sheet, '2026-12-07', 'week'); }

test('two countries with one color: both lines listed, ONE cumulative fabric row, then the total', () => {
  const o = miniOrder({ cutDay: [{ style_id: 's1', color_code: '001', day: '2026-11-20', cut_total: 1500 }] });
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-08' });
  st.fabrics[0].required = 2000;
  st.pos[0].po_items.push({ id: 'i2', item_no: '00020', country: 'UK', ihod: '2026-12-08', priority: null, po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] });
  const { grid } = weekSheetGrid(make([line(), line({ itemNo: '00020', destination: 'China Sea 20' })], undefined, o), '2026-12-07', 'week');
  // lines down the left, the cumulative fabric on the right of the same rows; SO and Style repeat on every row
  assert.deepEqual(grid.slice(2).map((r) => [r[1], r[3], r[12]]), [['PADDY PRO', 'AG Sea 10', 'SD PIQUE (001 BLACK)'], ['PADDY PRO', 'China Sea 20', ''], ['PADDY PRO Total', '', '']]);
  assert.deepEqual([grid[2][14], grid[2][15], grid[2][18], grid[2][19]], [2000, 995, 2000, 1500]);
});

test('a fabric ending in a part code shows the part name in the Excel Fabric column', () => {
  const o = miniOrder(); o.styles[0].fabrics[0].description = 'SD PIQUE (001 BLACK)CO';
  const { grid } = weekSheetGrid(make([line()], undefined, o), '2026-12-07', 'week');
  assert.equal(grid[2][12], 'SD PIQUE (001 BLACK)CO – Collar');
});

import { deliveryBalanceGrid } from '../src/lib/weekSheetGrid.js';
test('Delivery balance summary: only fabric rows still to deliver (trims too), the style total in the fabric unit, styles fully delivered left out', () => {
  const sheet = { blocks: [
    { soNo: '30003398', styleName: 'C-PARRIS 80', total: { fabricQty: 3403.94, received: 3147.05, adjust: 0, deliBal: 256.89 }, fabrics: [
      { unit: 'KG', description: 'SD PIQUE 200 (203 COFFEE BEAN)', fabricQty: 394.34, received: 190.47, adjust: 0, deliBal: 203.87, itemType: 'Polo', isTrim: false },
      { unit: 'KG', description: 'SD PIQUE 200 (100 WHITE)', fabricQty: 500, received: 500, adjust: 0, deliBal: 0, itemType: 'Polo', isTrim: false },
      { unit: 'PC', description: 'YD LY TIP (HB/101 WHITE)CO', fabricQty: 692.11, received: 152.11, adjust: 0, deliBal: 540, itemType: 'Polo', isTrim: true }] },
    { soNo: '30003398', styleName: 'H-SKILES 100', total: { fabricQty: 900, received: 900, adjust: 0, deliBal: 0 }, fabrics: [
      { unit: 'PC', description: 'YD LY JACQ (001 BLACK)BO', fabricQty: 27.3, received: 0, adjust: 0, deliBal: 27.3, itemType: 'Jacket', isTrim: true },
      { unit: 'YD', description: 'LINING (001 BLACK)', fabricQty: 20, received: 7.5, adjust: 0, deliBal: 12.5, itemType: 'Jacket', isTrim: false }] },
    { soNo: '30003421', styleName: 'DONE', total: { fabricQty: 10, received: 10, adjust: 0, deliBal: 0 }, fabrics: [
      { unit: 'KG', description: 'X', fabricQty: 10, received: 10, adjust: 0, deliBal: 0, itemType: 'Tee', isTrim: false }] },
  ] };
  const g = deliveryBalanceGrid(sheet, '2026-12-07', 'week', 'HUGO BOSS');
  assert.equal(g.name, 'Summary');
  assert.deepEqual(g.grid[1], ['SO', 'Style', 'Unit', 'Fabric color', 'Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal', 'Item']);
  assert.deepEqual(g.grid.slice(2), [
    [3398, 'C-PARRIS 80', 'KG', 'SD PIQUE 200 (203 COFFEE BEAN)', 394.34, 190.47, '', 203.87, 'Polo'],
    [3398, 'C-PARRIS 80', 'PC', 'YD LY TIP (HB/101 WHITE)CO – Collar', 692.11, 152.11, '', 540, 'Polo'],
    ['', 'C-PARRIS 80 Total', '', '', 3403.94, 3147.05, '', 256.89, ''],
    [3398, 'H-SKILES 100', 'PC', 'YD LY JACQ (001 BLACK)BO – Bottom', 27.3, 0, '', 27.3, 'Jacket'],
    [3398, 'H-SKILES 100', 'YD', 'LINING (001 BLACK)', 20, 7.5, '', 12.5, 'Jacket'],
    ['', '', '', '', '', '', '', '', ''],
    ['', 'KG balance total', 'KG', '', '', '', '', 203.87, ''],
    ['', 'YD balance total', 'YD', '', '', '', '', 12.5, ''],
    ['', 'Collar balance total', 'PC', '', '', '', '', 540, ''],
    ['', 'Neck balance total', 'PC', '', '', '', '', 0, ''],
    ['', 'Bottom balance total', 'PC', '', '', '', '', 27.3, ''],
  ]);
  assert.deepEqual(g.meta.slice(2).map((m) => m.kind), ['line', 'trim', 'total', 'trim', 'line', 'gap', 'total', 'total', 'total', 'total', 'total']);
});
