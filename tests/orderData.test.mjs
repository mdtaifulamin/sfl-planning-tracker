import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows, loadPdfItems } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parseFabricBooking } from '../src/lib/parseFabricBooking.js';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';
import { groupImport, poRows } from '../src/lib/importRows.js';
import { orderToParsed } from '../src/lib/orderData.js';
import { findMismatches } from '../src/lib/checks.js';
import { createDemoDb } from '../src/browser/dbDemo.js';

test('saved order converts back to parsed shapes; checks give the same flags', async () => {
  const sapLines = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
  const priceLines = parsePrices(loadSheetRows('price.xlsx', 'Sheet1'));
  const fabrics = parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1'));
  const db = createDemoDb();
  await db.signIn('a@b', 'x');
  await db.saveImport(groupImport({ sapLines, priceLines, fabrics }));
  let order = await db.getOrder('30003525');
  const doc = parsePoPdf(await loadPdfItems('po-94.pdf'));
  const style = order.styles.find((s) => s.sap_name === 'PADDY PROX6736');
  await db.savePo(style.id, poRows(doc));
  order = await db.getOrder('30003525');

  const p = orderToParsed(order);
  assert.equal(p.sapLines.length, 304);
  assert.equal(p.poDocs.length, 1);
  assert.equal(p.poDocs[0].items.length, 6);
  assert.deepEqual(p.poDocs[0].items[0].colors[0].sizes, { S: 113, M: 135, L: 346, XL: 329, XXL: 225, XXXL: 153 });
  const flags = findMismatches(p);
  assert.ok(flags.some((f) => f.kind === 'po_missing_in_price' && f.poNo === '4901981183'));
  assert.equal(flags.filter((f) => f.kind === 'qty_differs' && f.poNo === '4901977294').length, 0);
});
