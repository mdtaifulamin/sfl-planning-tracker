import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows, loadPdfItems } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parseFabricBooking } from '../src/lib/parseFabricBooking.js';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';
import { groupImport, poRows } from '../src/lib/importRows.js';

const sapLines = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
const priceLines = parsePrices(loadSheetRows('price.xlsx', 'Sheet1'));
const fabrics = parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1'));

test('groupImport builds one SO with three styles', () => {
  const g = groupImport({ sapLines, priceLines, fabrics });
  assert.equal(g.so, '30003525');
  assert.deepEqual(g.styles.map((s) => s.sapName).sort(), ['PADDY PRO-9102', 'PADDY PROX6736', 'PAULE X(4210']);
  assert.equal(g.styles.flatMap((s) => s.lines).reduce((t, l) => t + l.qty, 0), 42698);
  assert.deepEqual(g.errors, []);
  const s9102 = g.styles.find((s) => s.sapName === 'PADDY PRO-9102');
  assert.equal(s9102.fabrics.length, 16);
  const line1 = s9102.lines.find((l) => l.sap_item === '1');
  assert.deepEqual(line1, { sap_item: '1', material: '2110014087032', color_label: '002-BLACK', color_code: '002',
    size: 'S', po_no: '4901977291', qty: 186, delivery_date: '2027-01-05', net_price: 12.65 });
  assert.equal(s9102.lines.find((l) => l.po_no === '4901981183').net_price, null);
});

test('groupImport reports mixed SOs and fabrics for unknown styles', () => {
  const g = groupImport({ sapLines: [...sapLines, { ...sapLines[0], so: '30009999' }], priceLines, fabrics: [...fabrics, { ...fabrics[0], styleName: 'NOPE' }] });
  assert.ok(g.errors.some((e) => /more than one SO/i.test(e)));
  assert.ok(g.errors.some((e) => /NOPE/.test(e)));
});

test('poRows applies corrections and keeps the PDF value as read_qty', async () => {
  const doc = parsePoPdf(await loadPdfItems('po-94.pdf'));
  const r = poRows(doc, { '00010|001|S': 120 });
  assert.equal(r.po.po_no, '4901977294');
  assert.equal(r.po.total_qty, 12439);
  assert.equal(r.items.length, 6);
  const cell = r.items[0].qty.find((q) => q.color_code === '001' && q.size === 'S');
  assert.deepEqual(cell, { color_code: '001', color_desc: 'Black', size: 'S', qty: 120, read_qty: 113, price: 10.25 });
  assert.equal(r.items[0].country, 'Germany');
  assert.equal(r.items[0].ihod, '2026-12-29');
});

test('without a price file, lines carry no net_price (so saved prices are not wiped)', () => {
  const g = groupImport({ sapLines, priceLines: [], fabrics });
  assert.ok(g.styles.every((s) => s.lines.every((l) => !('net_price' in l))));
});
