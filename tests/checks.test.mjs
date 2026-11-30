import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows, loadPdfItems } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';
import { findMismatches } from '../src/lib/checks.js';

const ship = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
const price = parsePrices(loadSheetRows('price.xlsx', 'Sheet1'));
const pdfs = await Promise.all(['po-91.pdf', 'po-92.pdf', 'po-93.pdf', 'po-94.pdf', 'po-1183.pdf']
  .map(async (f) => parsePoPdf(await loadPdfItems(f))));

test('SO-3525: PO 4901981183 is missing from the price file', () => {
  const flags = findMismatches({ sapLines: ship, priceLines: price, poDocs: pdfs });
  assert.ok(flags.some((f) => f.kind === 'po_missing_in_price' && f.poNo === '4901981183'));
  assert.equal(flags.filter((f) => f.kind === 'po_missing_pdf').length, 0);
  assert.equal(flags.filter((f) => f.kind === 'po_missing_in_sap').length, 0);
});

test('SO-3525: only PO 4901981183 disagrees (SAP sizes shifted by one vs PDF)', () => {
  const flags = findMismatches({ sapLines: ship, priceLines: price, poDocs: pdfs })
    .filter((f) => f.kind === 'qty_differs' || f.kind === 'date_differs');
  assert.ok(flags.every((f) => f.poNo === '4901981183' && f.kind === 'qty_differs'));
  assert.deepEqual(flags.map((f) => f.size).sort(), ['4XL', '5XL', '6XL', 'L', 'M', 'S', 'XL', 'XS', 'XXL', 'XXXL']);
  const xs = flags.find((f) => f.size === 'XS');
  assert.equal(xs.sap, 4); assert.equal(xs.po, 0);
});

test('a PO without its PDF is flagged', () => {
  const flags = findMismatches({ sapLines: ship, priceLines: price, poDocs: pdfs.slice(0, 4) });
  assert.ok(flags.some((f) => f.kind === 'po_missing_pdf' && f.poNo === '4901981183'));
});

test('a wrong SAP date is flagged as date_differs', () => {
  const bad = ship.map((l) => (l.poNo === '4901977293' && l.colorCode === '001' && l.size === 'M'
    ? { ...l, deliveryDate: '2027-01-14' } : l));
  const flags = findMismatches({ sapLines: bad, priceLines: price, poDocs: pdfs });
  const f = flags.find((x) => x.kind === 'date_differs');
  assert.ok(f);
  assert.equal(f.poNo, '4901977293');
  assert.equal(f.colorCode, '001');
  assert.equal(f.size, 'M');
  assert.equal(flags.filter((x) => x.kind === 'qty_differs' && x.poNo === '4901977293').length, 0);
});

test('a wrong SAP quantity is flagged as qty_differs', () => {
  let done = false;
  const bad = ship.map((l) => {
    if (!done && l.poNo === '4901977294' && l.colorCode === '402' && l.size === 'L') { done = true; return { ...l, qty: l.qty + 5 }; }
    return l;
  });
  const f = findMismatches({ sapLines: bad, priceLines: price, poDocs: pdfs }).find((x) => x.kind === 'qty_differs');
  assert.ok(f);
  assert.equal(f.sap - f.po, 5);
});
