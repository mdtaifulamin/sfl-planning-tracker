import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows, loadPdfItems } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parseFabricBooking } from '../src/lib/parseFabricBooking.js';
import { parsePoPdf } from '../src/lib/parsePoPdf.js';
import { groupImport, poRows } from '../src/lib/importRows.js';
import { autoLink } from '../src/lib/autoMatch.js';
import { buildFabricRows, buildShipmentRows } from '../src/lib/views.js';
import { so3525 } from './so3525.mjs';

test('fabric rows: totals and per-week requirement from PO PDF quantities', async () => {
  const { order } = await so3525();
  const { rows, weeks } = buildFabricRows(order);
  const black = rows.find((r) => r.material === '000000001500090040');
  assert.equal(black.styleName, 'PADDY PRO-9102');
  assert.equal(black.orderQty, 2841);
  assert.equal(black.totalReq, 759.26);
  assert.ok(weeks.includes('2026-12-28') && weeks.includes('2027-01-04'));
  assert.equal(black.weeks['2026-12-28'].qty, 1140);
  assert.equal(black.weeks['2026-12-28'].required.toFixed(3), '304.666');
  assert.equal(black.weeks['2027-01-04'].qty, 1701);
  assert.equal(black.unlinked, false);
  assert.equal(rows.find((r) => r.material === '000000001500090041').unlinked, true);   // 493 has no SAP color
});

test('fabric rows: leftover lowers total and week values scale', async () => {
  const { db, order } = await so3525();
  const f = order.styles.flatMap((s) => s.fabrics).find((x) => x.material === '000000001500090040');
  await db.updateFabric(f.id, { leftover: 10 });
  const black = buildFabricRows(await db.getOrder('30003525')).rows.find((r) => r.material === '000000001500090040');
  assert.equal(black.totalReq, 749.26);
  assert.equal(black.weeks['2026-12-28'].required.toFixed(3), (1140 / 2841 * 749.26).toFixed(3));
});

test('fabric rows: without PO PDFs the SAP dates are used and marked', async () => {
  const { order } = await so3525({ pdfs: [] });
  const black = buildFabricRows(order).rows.find((r) => r.material === '000000001500090040');
  assert.equal(black.weeks['2026-12-28'].qty, 1140);
  assert.equal(black.weeks['2026-12-28'].fromSap, true);
});

test('shipment rows: one per PO item + color, sorted by IHOD', async () => {
  const { order } = await so3525({ pdfs: ['po-91.pdf', 'po-94.pdf'] });
  const rows = buildShipmentRows(order);
  const first = rows[0];
  assert.equal(first.ihod, '2026-12-29');
  const ca = rows.find((r) => r.poNo === '4901977291' && r.country === 'Canada' && r.colorCode === '002');
  assert.equal(ca.qty, rows.filter((r) => r.poItemId === ca.poItemId && r.colorCode === '002').reduce((t, r) => t + r.qty, 0));
  assert.equal(ca.price, 12.65);
  assert.equal(ca.styleName, 'PADDY PRO-9102');
  assert.equal(ca.formName, 'Paddy Pro');
  assert.equal(ca.styleNo, '50469102');
  assert.equal(rows.filter((r) => r.poNo === '4901977294').reduce((t, r) => t + r.qty, 0), 12439);
  const dates = rows.map((r) => r.ihod);
  assert.deepEqual(dates, [...dates].sort());
});

test('fabric rows: received, balance and earliest-week-first coverage', async () => {
  const { db, order } = await so3525();
  const f = order.styles.flatMap((s) => s.fabrics).find((x) => x.material === '000000001500090040');   // 002 BLACK KG, 759.26
  await db.saveReceipts([{ fabric_id: f.id, posting_date: '2026-11-28', batch: 'a', movement: '101', qty: 300 },
    { fabric_id: f.id, posting_date: '2026-11-29', batch: 'b', movement: '101', qty: 100 }]);
  const row = buildFabricRows(await db.getOrder('30003525')).rows.find((r) => r.material === '000000001500090040');
  assert.equal(row.received, 400);
  assert.equal(row.balance.toFixed(2), '359.26');
  assert.equal(row.weeks['2026-12-28'].covered.toFixed(3), '304.666');
  assert.equal(row.weeks['2026-12-28'].short, 0);
  assert.equal(row.weeks['2027-01-04'].covered.toFixed(3), '95.334');
  assert.ok(row.weeks['2027-01-04'].short > 359);
});

test('fabric rows: nothing received gives full balance and no coverage', async () => {
  const { order } = await so3525();
  const row = buildFabricRows(order).rows.find((r) => r.material === '000000001500090040');
  assert.equal(row.received, 0);
  assert.equal(row.balance, 759.26);
  assert.equal(row.weeks['2026-12-28'].covered, 0);
});
