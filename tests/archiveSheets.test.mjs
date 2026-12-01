import test from 'node:test';
import assert from 'node:assert/strict';
import { so3525 } from './so3525.mjs';
import { archiveSheets, ordersSheet } from '../src/lib/archiveSheets.js';
import { buildFabricRows, buildShipmentRows } from '../src/lib/views.js';

const NAMES = ['Fabric', 'Shipment & production', 'PO items', 'Fabric received', 'Production history', 'Color links', 'Checks & corrections', 'Change log'];

test('archive workbook has the agreed sheets in order, each starting with a header row', async () => {
  const { order } = await so3525();
  const sheets = archiveSheets(order, []);
  assert.deepEqual(Object.keys(sheets), NAMES);
  for (const n of NAMES) { assert.ok(Array.isArray(sheets[n]) && sheets[n].length >= 1, n); assert.ok(sheets[n][0].every((c) => typeof c === 'string'), `${n} header`); }
});

test('Fabric and Shipment sheets have one data row per screen row', async () => {
  const { order } = await so3525();
  const sheets = archiveSheets(order, []);
  assert.equal(sheets.Fabric.length - 1, buildFabricRows(order).rows.length);
  assert.ok(sheets.Fabric[0].includes('Total req'));
  assert.equal(sheets['Shipment & production'].length - 1, buildShipmentRows(order).length);
});

test('PO items sheet lists every PO item + color + size with its quantity', async () => {
  const { order } = await so3525();
  const sheet = archiveSheets(order, [])['PO items'];
  assert.deepEqual(sheet[0].slice(0, 7), ['PO', 'Item', 'Country', 'IHOD', 'Color', 'Size', 'Qty']);
  const expected = order.styles.flatMap((s) => s.pos).flatMap((p) => p.po_items).flatMap((i) => i.po_item_qty).length;
  assert.equal(sheet.length - 1, expected);
});

test('empty parts still give a header-only sheet; change log rows are carried over', async () => {
  const { order } = await so3525({ pdfs: [] });
  const log = [{ at: '2026-12-01T10:00:00Z', table_name: 'fabrics', action: 'update', user_id: 'u1', row_id: 'r1', old: { excess: 0 }, new: { excess: 20 } },
    { at: '2026-12-01T10:05:00Z', table_name: 'fabrics', action: 'update', user_id: 'u1', row_id: 'r1', old: { excess: 20 }, new: { excess: 25 } }];
  const sheets = archiveSheets(order, log);
  assert.equal(sheets['Fabric received'].length, 1);
  assert.equal(sheets['PO items'].length, 1);
  assert.equal(sheets['Change log'].length, 3);
});

test('orders sheet lists each SO with its ready status', () => {
  const sheet = ordersSheet([{ so_no: '30003525', buyer: 'HUGO BOSS', styles: 'A, B', total_qty: 100, nearest_ihod: '2026-12-01', last_ihod: '2027-01-10', ready: false, readyReason: '1 PO still needs a PO PDF' }]);
  assert.deepEqual(sheet[0], ['SO', 'Buyer', 'Styles', 'Total qty', 'Nearest IHOD', 'Last IHOD', 'Ready to archive', 'Why']);
  assert.deepEqual(sheet[1], ['30003525', 'HUGO BOSS', 'A, B', 100, '2026-12-01', '2027-01-10', 'No', '1 PO still needs a PO PDF']);
});
