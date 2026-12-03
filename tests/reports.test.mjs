import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import XLSX from 'xlsx';
import { fixture } from './helpers.mjs';
import { detectReport } from '../src/lib/reports/detect.js';
import { parseFabricReceived } from '../src/lib/reports/fabricReceived.js';
import { parseCutting } from '../src/lib/reports/cutting.js';
import { parsePrinting } from '../src/lib/reports/printing.js';
import { parseEmbroidery } from '../src/lib/reports/embroidery.js';

const sheets = (f) => {
  const wb = XLSX.read(fs.readFileSync(fixture(f)), { cellDates: true });
  return Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true })]));
};
const find = (recs, so, style, code) => recs.find((r) => r.so === so && r.styleName === style && r.colorCode === code);

test('detectReport recognises the four reports and rejects others', () => {
  assert.equal(detectReport(sheets('fabric-received.xlsx')).kind, 'fabric');
  assert.equal(detectReport(sheets('cutting.xls')).kind, 'cutting');
  assert.equal(detectReport(sheets('printing.xlsx')).kind, 'printing');
  assert.equal(detectReport(sheets('embroidery.xlsx')).kind, 'embroidery');
  assert.equal(detectReport(sheets('ship.xlsx')), null);
});

test('fabric received', () => {
  const recs = parseFabricReceived(detectReport(sheets('fabric-received.xlsx')).grid);
  const mine = recs.filter((r) => r.so === '30003525');
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0], { so: '30003525', styleName: 'PADDY PROX6736', material: '1500080821', description: 'YD SOL 60/2COMP DY (100 WHITE)PL',
    batch: 'M261015689', unit: 'PC', movement: '101', qty: 150, postingDate: '2026-11-29' });
  assert.ok(recs.every((r) => r.material && r.postingDate));          // subtotal rows skipped
});

test('fabric received: every movement keeps the sign SAP gives it (nothing is forced negative)', () => {
  const head = ['Sales order', 'Sales order item', 'STYLE', 'Material', 'Material Description', 'Batch', 'Unit of Entry', 'Qty in unit of entry', 'Movement Type', 'Posting Date'];
  const row = (q, mv) => ['30003525', '1', 'X', '000000001500080821', 'd', 'b', 'KG', q, mv, '29.11.2026'];
  const recs = parseFabricReceived([head, row(12.5, '101'), row(-12.5, '102'), row(30, '301'), row(-5, '301'), row(-2, '302'), row(7, '999')]);
  assert.deepEqual(recs.map((r) => r.qty), [12.5, -12.5, 30, -5, -2, 7]);
  assert.equal(recs[0].material, '1500080821'); assert.equal(recs[0].postingDate, '2026-11-29');
});

test('cutting summary', () => {
  const recs = parseCutting(detectReport(sheets('cutting.xls')).grid);
  const a = find(recs, '3525', 'PADDY PROX6736', '001');
  assert.equal(a.soIsSuffix, true);
  assert.equal(a.day, '2026-11-29');
  assert.equal(a.orderQty, 3815);
  assert.deepEqual(a.values, { cut_total: 1440, sew_input_report: 0 });
  assert.equal(find(recs, '3525', 'PAULE X(4210', '059').values.cut_total, 1764);
  assert.equal(find(recs, '3525', 'PADDY PRO-9102', '103').values.cut_total, 0);        // numeric color 103
  assert.equal(find(recs, '3525', 'PADDY PRO-9102', '100').values.cut_total, 1321);
  assert.ok(!recs.some((r) => /total/i.test(r.styleName ?? '')));
});

test('printing', () => {
  const recs = parsePrinting(detectReport(sheets('printing.xlsx')).grid);
  const b = find(recs, '30003525', 'PADDY PRO-9102', '002');
  assert.equal(b.day, '2026-11-29');
  assert.deepEqual(b.values, { print_in: 765, print_out: 765 });
  assert.equal(b.part, '76182 Moon');
  assert.equal(b.partName, 'Moon');
  assert.deepEqual(find(recs, '30003525', 'PADDY PRO-9102', '100').values, { print_in: 365, print_out: 351 });
  assert.equal(recs.filter((r) => r.colorCode === null).length, 0);
});

test('embroidery', () => {
  const recs = parseEmbroidery(detectReport(sheets('embroidery.xlsx')).grid);
  const c = find(recs, '30003525', 'Paddy Pro 9102', '002');
  assert.equal(c.day, '2026-11-29');
  assert.deepEqual(c.values, { emb_in: 2511, emb_out: 2506 });
  // Front and Back share job no. 76182 — they must stay two parts
  const parts = recs.filter((r) => r.so === '30003525' && r.styleName === 'Paddy Pro 9102' && r.colorCode === '002').map((r) => r.part).sort();
  assert.deepEqual(parts, ['76182 Back', '76182 Front']);
});
