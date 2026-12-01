import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekSheet, periodsOf } from '../src/lib/shipmentSheet.js';
import { miniOrder } from './helpers.mjs';

const line = (o = {}) => ({ poNo: 'P1', itemNo: '00010', seq: 1, soNo: '30003525', styleName: 'Paddy Pro X', destination: 'AG Sea 10', orderQty: 1000,
  actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });
const none = { lines: [], fabrics: [] };
const sheet = (o = {}) => buildWeekSheet({ lines: [line()], orders: new Map([['30003525', miniOrder({ cutDay: [{ style_id: 's1', color_code: '001', day: '2026-11-20', cut_total: 900 }] })]]),
  notes: none, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25', ...o });
const fabNote = (o) => ({ poNo: 'P1', itemNo: '00010', seq: 1, fabricId: 'F1', cuttingStatus: '', overrideField: null, overrideValue: null, reason: '', ...o });

test('one line of one style: fabric row numbers and style total', () => {
  const { blocks } = sheet();
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].styleName, 'PADDY PRO');
  const f = blocks[0].lines[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.received, f.deliBal, f.colorQty, f.cutQty, f.cutBal, f.consumption, f.corrected], [1000, 995, 5, 1000, 900, 100, 12, null]);
  assert.deepEqual(blocks[0].total, { orderQty: 1000, scanQty: 0, shortQty: 0, fabricQty: 1000, received: 995, deliBal: 5, colorQty: 1000, cutQty: 900, cutBal: 100 });
});

test('trims (Pcs) are listed after fabrics, with no consumption or cut figures, and stay out of the kg totals', () => {
  const o = miniOrder();
  o.styles[0].fabrics.push({ id: 'F0', material: 'M0', description: 'Collar-001', unit: 'PCS', required: 1000, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [] });
  o.styles[0].color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F0' });
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual(b.lines[0].fabrics.map((f) => f.material), ['M1', 'M0']);
  const trim = b.lines[0].fabrics[1];
  assert.deepEqual([trim.isTrim, trim.consumption, trim.colorQty, trim.cutQty, trim.cutBal], [true, null, null, null, null]);
  assert.equal(b.total.fabricQty, 1000);
});

test('a correction changes the balance and the style total, shows the app value and the reason', () => {
  const b = sheet({ notes: { lines: [], fabrics: [fabNote({ overrideField: 'fabricQty', overrideValue: 1200, reason: 'cutting mistake' })] } }).blocks[0];
  const f = b.lines[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.deliBal, f.corrected], [1200, 205, { field: 'fabricQty', appValue: 1000, reason: 'cutting mistake' }]);
  assert.deepEqual([b.total.fabricQty, b.total.deliBal], [1200, 205]);
});

test('a correction of 0 is applied, not ignored', () => {
  const f = sheet({ notes: { lines: [], fabrics: [fabNote({ overrideField: 'received', overrideValue: 0, reason: 'returned' })] } }).blocks[0].lines[0].fabrics[0];
  assert.deepEqual([f.received, f.deliBal, f.corrected.appValue], [0, 1000, 995]);
});

test('typed cutting status and a cut correction show on the row and in the total', () => {
  const b = sheet({ notes: { lines: [], fabrics: [fabNote({ cuttingStatus: 'Cutting ok', overrideField: 'cutQty', overrideValue: 1000, reason: 'r' })] } }).blocks[0];
  assert.deepEqual([b.lines[0].fabrics[0].cuttingStatus, b.lines[0].fabrics[0].cutBal, b.total.cutQty, b.total.cutBal], ['Cutting ok', 0, 1000, 0]);
});

test('a line of an SO that is not in the app has no fabric rows but still counts its order qty', () => {
  const b = buildWeekSheet({ lines: [line()], orders: new Map(), notes: none, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: null }).blocks[0];
  assert.deepEqual([b.lines[0].inApp, b.lines[0].fabrics.length, b.styleName, b.total.orderQty], [false, 0, 'Paddy Pro X', 1000]);
});

test('split shipment parts keep their own typed notes; fabric figures are not counted twice in the style total', () => {
  const notes = { lines: [{ poNo: 'P1', itemNo: '00010', seq: 1, scanQty: 10, shortQty: null, tr: 'A', lineNumber: '', remarks: '' }, { poNo: 'P1', itemNo: '00010', seq: 2, scanQty: 20, shortQty: null, tr: 'B', lineNumber: '', remarks: '' }], fabrics: [] };
  const b = sheet({ lines: [line({ orderQty: 600 }), line({ seq: 2, orderQty: 400 })], notes }).blocks[0];
  assert.deepEqual(b.lines.map((l) => l.note.scanQty), [10, 20]);
  assert.deepEqual(b.lines[0].fabrics.map((f) => f.received), b.lines[1].fabrics.map((f) => f.received));
  assert.deepEqual([b.total.orderQty, b.total.scanQty, b.total.received, b.total.fabricQty], [1000, 30, 995, 1000]);
});

test('a PO item with no linked fabric: header row only, no crash', () => {
  const o = miniOrder();
  o.styles[0].color_links = o.styles[0].color_links.filter((l) => l.target_kind !== 'fabric');
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual([b.lines[0].inApp, b.lines[0].fabrics.length], [true, 0]);
});

test('week rule: Friday 11 Dec belongs to Monday 7 Dec, Monday 14 Dec does not', () => {
  const lines = [line({ proposedIhod: '2026-12-11' }), line({ poNo: 'P2', proposedIhod: '2026-12-14' })];
  assert.deepEqual(sheet({ lines }).blocks[0].lines.map((l) => l.line.poNo), ['P1']);
});

test('merchandiser and style id come from the style in the app', () => {
  const o = miniOrder();
  o.styles[0].merchandiser = 'Mr. Khalil';
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual([b.merchandiser, b.styleId], ['Mr. Khalil', 's1']);
});

test('a week with no lines gives no blocks and zero totals', () => {
  const s = sheet({ period: '2027-02-01' });
  assert.deepEqual(s.blocks, []);
  assert.equal(s.totals.orderQty, 0);
});

test('periodsOf: sorted, one per week or month, lines without a date left out', () => {
  const lines = [line({ proposedIhod: '2026-12-29' }), line({ proposedIhod: '2026-12-08' }), line({ proposedIhod: null, actualIhod: null }), line({ proposedIhod: '2026-12-09' })];
  assert.deepEqual(periodsOf(lines, 'week', 'proposed'), ['2026-12-07', '2026-12-28']);
  assert.deepEqual(periodsOf(lines, 'month', 'proposed'), ['2026-12']);
});
