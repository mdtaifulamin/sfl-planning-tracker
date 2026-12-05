import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { weekSheetGrid, pendingFabricGrid } from '../src/lib/weekSheetGrid.js';
import { weekSheetLayout, pendingLayout } from '../src/lib/sheetLayout.js';
import { buildWorkbook } from '../src/browser/styledExcel.js';
import { buildWeekSheet } from '../src/lib/shipmentSheet.js';
import { miniOrder } from './helpers.mjs';

const line = (o = {}) => ({ poNo: 'P1', itemNo: '00010', seq: 1, soNo: '30003525', styleName: 'Paddy Pro X', styleNo: '50566736', destination: 'AG Sea 10', orderQty: 1000,
  actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });
const twoStyles = () => {
  const o = miniOrder();
  o.styles[0].fabrics.push({ id: 'F0', material: 'M0', description: 'Collar-001', unit: 'PCS', required: 1000, excess: 0, leftover: 0, color_code: '001', expected_delivery: '2026-12-02', fabric_receipts: [] });
  o.styles[0].color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F0' });
  return o;
};
const sheet = () => buildWeekSheet({ lines: [line(), line({ itemNo: '00020', destination: 'UK' })], orders: new Map([['30003525', twoStyles()]]), notes: { lines: [], fabrics: [] }, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25' });
const info = { period: '2026-12-07', mode: 'week', buyer: 'HUGO BOSS', lines: 2, pcs: 2000 };

test('layout: title, band, header, then lines; SO + Style on every line (not merged); total row last', () => {
  const sh = sheet();
  const L = weekSheetLayout(weekSheetGrid(sh, '2026-12-07', 'week'), info);
  assert.deepEqual(L.rows.slice(0, 3).map((r) => r.kind), ['title', 'band', 'header']);
  assert.equal(L.rows[0].values[0], 'Shipment Schedule — week of 7-Dec-2026 · Buyer: HUGO BOSS · 2 lines · 2,000 pcs');
  assert.deepEqual([L.rows[1].values[0], L.rows[1].values[11]], ['Shipment lines', 'Fabric (one row per fabric, cumulative)']);
  assert.equal(L.rows.at(-1).kind, 'total');
  const kinds = L.rows.slice(3).map((r) => r.kind);
  assert.ok(kinds.includes('trim'), 'the collar (Pcs) row is a trim row');
  const body = L.rows.filter((r) => r.kind === 'line' || r.kind === 'trim');
  assert.ok(body.length >= 2 && body.every((r) => r.values[0] !== '' && r.values[1] !== ''), 'every line and trim row carries SO and Style');
  assert.ok(!L.merges.some(([r1, c1, r2]) => c1 <= 1 && r2 > r1 && r1 > 1), 'no merged cells down the SO / Style columns');
  assert.deepEqual([L.freeze.rows, L.freeze.cols, L.filterRow], [3, 2, 2]);
});

test('layout: Deli. Bal is red while open and green when done; a gap row separates style blocks', () => {
  const sh = sheet();
  const L = weekSheetLayout(weekSheetGrid(sh, '2026-12-07', 'week'), info);
  const fab = L.rows.find((r) => r.kind === 'line');
  assert.equal(fab.values[17], 5);
  assert.equal(fab.tones[17], 'red');
  const two = buildWeekSheet({ lines: [line(), line({ soNo: '30003526', styleName: 'Other' })], orders: new Map([['30003525', miniOrder()]]), notes: { lines: [], fabrics: [] }, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25' });
  const L2 = weekSheetLayout(weekSheetGrid(two, '2026-12-07', 'week'), info);
  assert.equal(L2.rows.filter((r) => r.kind === 'gap').length, 1);
});

test('pending layout: header, rows, a Total row, date column', () => {
  const sh = sheet();
  const L = pendingLayout(pendingFabricGrid(sh, '2026-12-07', 'week', 'Hugo Boss'));
  assert.deepEqual(L.rows.map((r) => r.kind), ['title', 'header', 'line', 'total']);
  assert.equal(L.rows[3].values[3], L.rows[2].values[3]);
  assert.equal(L.colFormats[4], 'date');
});

test('the painted workbook has the look: colors, number formats, frozen panes, filter, landscape print', async () => {
  const sh = sheet();
  const wb = buildWorkbook(ExcelJS, [weekSheetLayout(weekSheetGrid(sh, '2026-12-07', 'week'), info), pendingLayout(pendingFabricGrid(sh, '2026-12-07', 'week', 'Hugo Boss'))]);
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
  const ws = back.getWorksheet('7-Dec');
  assert.equal(ws.getCell('A1').fill.fgColor.argb, 'FF1F4E79');
  assert.equal(ws.getCell('A1').font.color.argb, 'FFFFFFFF');
  assert.equal(ws.getCell('A2').fill.fgColor.argb, 'FF2E75B6');
  assert.equal(ws.getCell('L2').fill.fgColor.argb, 'FF548235');
  assert.equal(ws.getCell('A3').value, 'SO');
  assert.equal(ws.getCell('F4').numFmt, '#,##0');
  assert.equal(ws.getCell('O4').numFmt, '#,##0.00');
  assert.equal(ws.getCell('R4').font.color.argb, 'FFC00000');
  assert.equal(ws.views[0].state, 'frozen');
  assert.deepEqual([ws.views[0].xSplit, ws.views[0].ySplit], [2, 3]);
  assert.ok(!ws.model.merges.some((m) => /^[AB]\d+:[AB]\d+$/.test(m) && !/^[AB]1:/.test(m)), 'SO and Style are not merged');
  assert.ok(ws.getCell('A4').value && ws.getCell('A5').value && ws.getCell('B4').value && ws.getCell('B5').value, 'SO and Style filled on every line');
  assert.equal(ws.getCell('A5').fill.fgColor.argb, ws.getCell('A4').fill.fgColor.argb, 'same grey on every line');
  assert.equal(ws.pageSetup.orientation, 'landscape');
  assert.ok(ws.autoFilter);
  const p = back.getWorksheet('Fabrics');
  assert.ok(p.getCell('A1').value.includes('Hugo Boss'));
});

test('the Excel file has live formulas: Deli. Bal, Cut Bal and the style total row', async () => {
  const sh = sheet();
  const wb = buildWorkbook(ExcelJS, [weekSheetLayout(weekSheetGrid(sh, '2026-12-07', 'week'), info)]);
  const back = new ExcelJS.Workbook(); await back.xlsx.load(await wb.xlsx.writeBuffer());
  const ws = back.getWorksheet('7-Dec');
  const f = (a) => ws.getCell(a).value?.formula;
  assert.equal(f('R4'), 'ROUND(O4-P4-N(Q4),3)', 'Deli. Bal = Fabric QTY - Received - Bal. adj.');
  assert.equal(f('U4'), 'ROUND(S4-T4,3)', 'Cut Bal = Colorwise qty - Cut Qty');
  const total = ws.getColumn(2).values.findIndex((v) => typeof v === 'string' && v.endsWith(' Total'));
  assert.ok(total > 4, 'total row found');
  assert.match(f(`F${total}`), /^SUM\(F4:F\d+\)$/, 'order qty total sums the block');
  assert.match(f(`O${total}`), /^SUM\(O\d+(:O\d+)?(,O\d+(:O\d+)?)*\)$/, 'fabric total sums the kg rows only, not the pieces');
  assert.ok(!f(`O${total}`).includes(`O${total - 1}`) || ws.getCell(`L${total - 1}`).value !== 'PCS', 'the collar (pieces) row is left out of the fabric total');
  assert.equal(f(`U${total}`), `ROUND(S${total}-T${total},3)`);
  // the shown result is still the app's figure
  assert.ok(Number.isFinite(ws.getCell(`F${total}`).value.result));
});

test('a balance adjustment goes to the Excel file: Bal. adj. column and Deli. Bal formula that takes it off', async () => {
  const sh = buildWeekSheet({ lines: [line(), line({ itemNo: '00020', destination: 'UK' })], orders: new Map([['30003525', twoStyles()]]),
    notes: { lines: [], fabrics: [{ poNo: 'P1', itemNo: '00010', seq: 1, fabricId: 'F1', cuttingStatus: '', overrideField: null, overrideValue: null, reason: '', balanceAdjust: 4 }] },
    period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25' });
  const wb = buildWorkbook(ExcelJS, [weekSheetLayout(weekSheetGrid(sh, '2026-12-07', 'week'), info)]);
  const back = new ExcelJS.Workbook(); await back.xlsx.load(await wb.xlsx.writeBuffer());
  const ws = back.getWorksheet('7-Dec');
  assert.equal(ws.getCell('Q3').value, 'Bal. adj.');
  assert.equal(ws.getCell('Q4').value, 4);
  assert.equal(ws.getCell('R4').value.formula, 'ROUND(O4-P4-N(Q4),3)');
  assert.equal(ws.getCell('R4').value.result, ws.getCell('O4').value - ws.getCell('P4').value - 4);
});
