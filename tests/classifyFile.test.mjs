import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySheets, poFromFileName, PLAN_HEADINGS } from '../src/lib/classifyFile.js';

const none = { rows: {}, grids: {} };
test('SAP files are recognised by their headings', () => {
  const ship = { rows: { Sheet1: [{ 'Order Quantity': 1, 'Delivery Date': 'x', PO: 'p' }] }, grids: {} };
  assert.deepEqual(classifySheets(ship), { kind: 'so_ship', label: 'SAP ship-date file', dest: 'import' });
  const price = { rows: { S: [{ 'Net Price': 1, 'Customer Reference': 'p' }] }, grids: {} };
  assert.equal(classifySheets(price).kind, 'so_price');
  const fab = { rows: { S: [{ 'Required Qty': 1, 'Material Description': 'p' }] }, grids: {} };
  assert.equal(classifySheets(fab).kind, 'so_fabric');
});

test('daily reports go to daily uploads', () => {
  const grids = { Sheet1: [['Material Doc', 'Sales Order', 'Posting Date', 'Movement Type']] };
  const got = classifySheets({ rows: {}, grids });
  assert.equal(got.dest, 'daily'); assert.equal(got.kind, 'daily_fabric');
});

test('buyer plan needs all its headings', () => {
  const row = Object.fromEntries(PLAN_HEADINGS.map((h) => [h, 1]));
  assert.equal(classifySheets({ rows: { A: [row] }, grids: {} }).dest, 'shipments');
  const { Destination, ...short } = row;
  assert.equal(classifySheets({ rows: { A: [short] }, grids: {} }), null);
});

test('shipped-quantity file with odd headings is recognised; random sheet is not', () => {
  const grids = { S: [['Daily shipped'], [], ['Dispatch Date', 'Buyer PO', 'Article', 'Qty Shipped']] };
  assert.equal(classifySheets({ rows: {}, grids }).dest, 'shipped');
  assert.equal(classifySheets({ rows: { A: [{ foo: 1 }] }, grids: { A: [['foo', 'bar']] } }), null);
  assert.equal(classifySheets(none), null);
});

test('PO number is read from a PDF file name', () => {
  assert.equal(poFromFileName('Purchase_order_4901980518_H_U_G_O.pdf'), '4901980518');
  assert.equal(poFromFileName('scan 12.pdf'), null);
});
