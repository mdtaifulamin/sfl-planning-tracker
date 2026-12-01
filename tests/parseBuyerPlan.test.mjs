import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBuyerPlan } from '../src/lib/parseBuyerPlan.js';
import { loadSheetRows } from './helpers.mjs';

const row = (o = {}) => ({
  SEASON: 'S27SU Bulk', 'SO NO': 'SO-3525', 'PO No': '4901977294.0', Destination: 'CAN Sea 50', 'Style No': 50566736, 'Style Name': 'Paddy Pro X',
  'Order Qty': 120, 'Actual IHOD': 46364, 'Proposed IHOD': 46364, 'Ex-factory date': null, 'TR & SHO NO': null, Remarks: null, Comments: null, ...o,
});

test('one line: SO, PO, item, dates and text are normalised', () => {
  const { lines, warnings } = parseBuyerPlan([row({ 'Ex-factory date': 46359, 'TR & SHO NO': 'VB-0000004729', Remarks: 'SCVC LCL ' })]);
  assert.deepEqual(warnings, []);
  assert.deepEqual(lines[0], {
    seq: 1, soNo: '30003525', poNo: '4901977294', itemNo: '00050', season: 'S27SU Bulk', styleNo: '50566736', styleName: 'Paddy Pro X',
    destination: 'CAN Sea 50', orderQty: 120, actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: '2026-12-03',
    trShoNo: 'VB-0000004729', buyerRemarks: 'SCVC LCL', buyerComments: '',
  });
});

test('item number is the last word of Destination, even with a terminal word before it', () => {
  const { lines } = parseBuyerPlan([row({ Destination: 'AG Sea Ticino 10' }), row({ Destination: 'United Kingdom Sea 20', 'PO No': 4901977295 })]);
  assert.deepEqual(lines.map((l) => [l.poNo, l.itemNo]), [['4901977294', '00010'], ['4901977295', '00020']]);
});

test('dates may arrive as Date objects; empty ex-factory is null', () => {
  const { lines } = parseBuyerPlan([row({ 'Proposed IHOD': new Date(Date.UTC(2026, 11, 14)) })]);
  assert.equal(lines[0].proposedIhod, '2026-12-14');
  assert.equal(lines[0].exfactoryDate, null);
});

test('same PO + item twice (split shipment) keeps both rows with seq 1 and 2 in file order', () => {
  const { lines } = parseBuyerPlan([
    row({ 'PO No': '4901938851.0', Destination: 'H.Kong Sea 40', 'Order Qty': 1348, 'Ex-factory date': 46359 }),
    row({ 'PO No': '4901938851.0', Destination: 'China Sea 20', 'Order Qty': 2183 }),
    row({ 'PO No': '4901938851.0', Destination: 'H.Kong Sea 40', 'Order Qty': 153, 'Proposed IHOD': 46364 }),
  ]);
  assert.deepEqual(lines.map((l) => [l.itemNo, l.seq, l.orderQty]), [['00040', 1, 1348], ['00020', 1, 2183], ['00040', 2, 153]]);
});

test('a row without a PO is skipped with a warning; missing column throws', () => {
  const { lines, warnings } = parseBuyerPlan([row(), row({ 'PO No': null })]);
  assert.equal(lines.length, 1);
  assert.match(warnings[0], /row 3/i);
  const bad = [row()].map(({ 'Proposed IHOD': _p, ...r }) => r);
  assert.throws(() => parseBuyerPlan(bad), /Missing column: Proposed IHOD/);
});

test('owner files: December plan has 1,700 lines incl. the split pair; 24-Nov file has 144 unique lines', () => {
  const dec = parseBuyerPlan(loadSheetRows('ex-factory-plan.xls'));
  assert.equal(dec.lines.length, 1700);
  const pair = dec.lines.filter((l) => l.poNo === '4901938851' && l.itemNo === '00040');
  assert.deepEqual(pair.map((l) => [l.seq, l.orderQty]), [[1, 1348], [2, 153]]);
  const nov = parseBuyerPlan(loadSheetRows('shipment-file-24nov.xls', 'Data'));
  assert.equal(nov.lines.length, 144);
  assert.equal(new Set(nov.lines.map((l) => `${l.poNo}|${l.itemNo}|${l.seq}`)).size, 144);
});
