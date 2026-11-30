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
import { createDemoDb } from '../src/browser/dbDemo.js';

async function so3525({ pdfs = ['po-91.pdf'], link = true } = {}) {
  const db = createDemoDb();
  await db.signIn('a@b', 'x');
  await db.saveImport(groupImport({
    sapLines: parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1')),
    priceLines: parsePrices(loadSheetRows('price.xlsx', 'Sheet1')),
    fabrics: parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1')),
  }));
  let order = await db.getOrder('30003525');
  for (const f of pdfs) {
    const doc = parsePoPdf(await loadPdfItems(f));
    const style = order.styles.find((s) => s.sap_lines.some((l) => l.po_no === doc.poNo));
    await db.savePo(style.id, poRows(doc));
  }
  order = await db.getOrder('30003525');
  if (link) {
    for (const s of order.styles) {
      const sapColors = [...new Set(s.sap_lines.map((l) => l.color_code))].map((code) => ({ code }));
      const poColors = s.pos.flatMap((p) => [...new Set(p.po_items.flatMap((i) => i.po_item_qty.map((q) => q.color_code)))].map((code) => ({ id: `${p.po_no}|${code}`, code })));
      await db.saveColorLinks(s.id, autoLink({ sapColors, fabrics: s.fabrics.map((f) => ({ id: f.id, colorCode: f.color_code })), poColors }).links);
    }
  }
  return { db, order: await db.getOrder('30003525') };
}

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
