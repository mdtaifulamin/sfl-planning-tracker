import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findHeaderRow, guessMapping, headerSignature, missingFields, parseShippedRows } from '../src/lib/shippedFile.js';

const grid = [
  ['Daily shipment report', null, null],
  [null, null, null],
  ['Ship Date', 'S.O. No', 'PO No', 'Style Name', 'Shipped Qty', 'Excess Qty', 'Short Qty'],
  [new Date(Date.UTC(2026, 11, 1)), 'SO-3525', 4901977291, 'Paddy Pro', 1200, 0, 0],
  ['02/12/2026', 3525, '4901977291.0', 'PADDY PRO', '1,300', 20, null],
  [null, null, null, null, null, null, null],
  ['05-Dec-26', null, null, 'Vest', 5, 0, 0],
];

test('finds the header row below a title', () => assert.equal(findHeaderRow(grid), 2));
test('no header row gives -1', () => assert.equal(findHeaderRow([['a', 'b'], [1, 2]]), -1));

test('guesses columns from common spellings', () => {
  const m = guessMapping(grid[2]);
  assert.deepEqual(m, { date: 0, so: 1, po: 2, style: 3, shipped: 4, excess: 5, short: 6 });
});

test('guesses other spellings and never uses one column twice', () => {
  const m = guessMapping(['Invoice Date', 'Purchase Order', 'Article', 'Qty', 'Extra Shipped', 'Short Shipment Qty', 'Delivery Date']);
  assert.equal(m.date, 0); assert.equal(m.po, 1); assert.equal(m.style, 2); assert.equal(m.shipped, 3); assert.equal(m.excess, 4); assert.equal(m.short, 5);
  assert.equal(new Set(Object.values(m).filter((v) => v !== null)).size, Object.values(m).filter((v) => v !== null).length);
});

test('signature depends on the list of headings, not case or spaces', () => {
  assert.equal(headerSignature(['Ship Date', 'PO No']), headerSignature([' ship date', 'po  no ']));
  assert.notEqual(headerSignature(['Ship Date', 'PO No']), headerSignature(['Ship Date', 'PO No', 'Qty']));
});

test('missing required fields are named', () => {
  assert.deepEqual(missingFields({ date: 0, po: null, so: null, style: null, shipped: 4, excess: null, short: null }), ['PO, SO or Style']);
  assert.deepEqual(missingFields({ date: null, po: 1, so: null, style: null, shipped: null, excess: null, short: null }), ['Date', 'Shipped qty']);
  assert.deepEqual(missingFields({ date: 0, po: 1, so: null, style: null, shipped: 2, excess: null, short: null }), []);
});

test('parses rows: dates, SO, PO, thousands separators, blanks', () => {
  const { rows, warnings } = parseShippedRows(grid, 2, guessMapping(grid[2]));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { rowNo: 4, shipDate: '2026-12-01', soNo: '30003525', poNo: '4901977291', fileStyle: 'Paddy Pro', shipped: 1200, excess: 0, short: 0 });
  assert.equal(rows[1].shipDate, '2026-12-02'); assert.equal(rows[1].shipped, 1300); assert.equal(rows[1].poNo, '4901977291'); assert.equal(rows[1].soNo, '30003525'); assert.equal(rows[1].excess, 20);
  assert.equal(rows[2].shipDate, '2026-12-05'); assert.equal(rows[2].poNo, ''); assert.equal(rows[2].fileStyle, 'Vest');
  assert.equal(warnings.length, 0);
});

test('rows without a date or without anything to match are skipped with a warning; all-zero rows are dropped quietly', () => {
  const g = [['Date', 'PO', 'Qty'], [null, 'P1', 5], [new Date(Date.UTC(2026, 11, 1)), null, 5], [new Date(Date.UTC(2026, 11, 1)), 'P1', 0], [new Date(Date.UTC(2026, 11, 1)), 'P1', 7]];
  const { rows, warnings } = parseShippedRows(g, 0, guessMapping(g[0]));
  assert.equal(rows.length, 1); assert.equal(rows[0].shipped, 7);
  assert.equal(warnings.length, 2); assert.match(warnings[0], /Row 2/); assert.match(warnings[1], /Row 3/);
});

test('the real daily shipped sheet: "Order / Po. Number" is the PO, "Shipped Qty.(Pcs)" shipped, "Order Qty.(Pcs)" is nothing', () => {
  const heads = ['Date', ' Buyer', 'SO. No', 'Style', 'Order / Po. Number', 'Order Qty.(Pcs)', 'Shipped Qty.(Pcs)', 'CTN', 'Excess', 'Short', 'Mode of Ship', 'C/Van No.', 'Challan/OBD No.', 'Invoice No'];
  const m = guessMapping(heads);
  assert.deepEqual(m, { date: 0, po: 4, so: 2, style: 3, shipped: 6, excess: 8, short: 9 });
});
