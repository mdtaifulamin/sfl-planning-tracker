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

test('fabric rows: leftover lowers the total, not the week need (it covers the earliest week instead)', async () => {
  const { db, order } = await so3525();
  const f = order.styles.flatMap((s) => s.fabrics).find((x) => x.material === '000000001500090040');
  await db.updateFabric(f.id, { leftover: 10 });
  const black = buildFabricRows(await db.getOrder('30003525')).rows.find((r) => r.material === '000000001500090040');
  assert.equal(black.totalReq, 749.26);
  assert.equal(black.weeks['2026-12-28'].required.toFixed(3), (1140 / 2841 * 759.26).toFixed(3));
  assert.equal(black.weeks['2026-12-28'].covered.toFixed(3), '10.000', 'the 10 kg leftover covers part of the first week');
});

test('fabric rows: planner-entered excess raises the total', async () => {
  const { db, order } = await so3525();
  const f = order.styles.flatMap((s) => s.fabrics).find((x) => x.material === '000000001500090040');
  await db.updateFabric(f.id, { excess: 20, leftover: 10 });
  const black = buildFabricRows(await db.getOrder('30003525')).rows.find((r) => r.material === '000000001500090040');
  assert.equal(black.excess, 20);
  assert.equal(black.totalReq, 769.26);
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

test('shipment rows: production allocated in fill order, Germany last, SAP rows for POs without PDF', async () => {
  const { db, order } = await so3525({ pdfs: ['po-91.pdf'] });
  const s = order.styles.find((x) => x.sap_name === 'PADDY PRO-9102');
  await db.saveProgress([{ style_id: s.id, color_code: '002', day: '2026-11-29', cut_total: 2616, sew_input_report: 0, print_in: 765, print_out: 765, parts: {} }]);
  await db.setSewInput(s.id, '002', '2026-11-29', 1000, 'manual');
  const rows = buildShipmentRows(await db.getOrder('30003525')).filter((r) => r.styleName === 'PADDY PRO-9102' && r.colorCode === '002');
  const by = (c) => rows.find((r) => r.country === c);
  assert.deepEqual(['Canada', 'USA', 'UK', 'Germany'].map((c) => by(c).cut), [40, 1100, 271, 1205]);
  assert.equal(by('Germany').cutBalance.toFixed(2), (1430 * 1.04 - 1205).toFixed(2));
  assert.deepEqual(['Canada', 'USA', 'UK', 'Germany'].map((c) => by(c).sew), [40, 960, 0, 0]);
  assert.equal(by('Canada').status, 'covered');
  assert.equal(by('USA').status, 'short by 140');
  assert.equal(by('UK').status, 'short by 271');
  assert.equal(by('Canada').printOut, 40);
  const natural = buildShipmentRows(await db.getOrder('30003525')).find((r) => r.poNo === '4901981183');
  assert.equal(natural.fromSap, true);
  assert.equal(natural.qty, 104);
  assert.equal(natural.status, 'not started');
});

test('fabric rows: grouped by color (with its label), multi-color or unlinked trims last, fabrics before pieces, material order inside', async () => {
  const { order } = await so3525();
  const rows = buildFabricRows(order).rows.filter((r) => r.styleName === 'PADDY PRO-9102');
  const groups = rows.map((r) => r.group);
  const colorGroups = groups.filter((g) => g !== 'other');
  assert.deepEqual(colorGroups, [...colorGroups].sort());
  assert.equal(groups.indexOf('other') === -1 || groups.indexOf('other') > groups.lastIndexOf(colorGroups.at(-1)), true);
  assert.equal(rows.find((r) => r.group === '002').groupLabel.startsWith('002'), true);
  const g002 = rows.filter((r) => r.group === '002');
  const kinds = g002.map((r) => /^pcs?$/i.test(r.unit ?? '') ? 'piece' : 'fabric');
  assert.deepEqual(kinds, [...kinds].sort((a, b) => (a === 'piece') - (b === 'piece')));     // kg / meter fabrics first, pieces at the bottom
  const pieces = g002.filter((r, i) => kinds[i] === 'piece').map((r) => r.material);
  assert.deepEqual(pieces, [...pieces].sort());                                            // material order among the pieces
});

test('fabric rows: a fabric linked to several colors is listed under each of them; unlinked ones go to other', async () => {
  const { order } = await so3525();
  const s = order.styles.find((x) => x.sap_name === 'PADDY PRO-9102');
  const f = s.fabrics.find((x) => x.material === '000000001500090040');   // linked to 002
  s.color_links = [...s.color_links, { target_kind: 'fabric', target_ref: f.id, sap_color_code: '100' }];
  const rows = buildFabricRows(order).rows.filter((r) => r.styleName === 'PADDY PRO-9102' && r.id === f.id);
  assert.deepEqual(rows.map((r) => r.group).sort(), ['002', '100']);
  const [a, b] = rows.sort((x, y) => x.group.localeCompare(y.group));      // 002 (2,841 pcs), 100 (1,184 pcs)
  assert.equal(a.orderQty, 2841); assert.equal(b.orderQty, 1184);
  assert.equal(a.totalReq.toFixed(3), (759.26 * 2841 / 4025).toFixed(3));
  assert.equal(b.totalReq.toFixed(3), (759.26 * 1184 / 4025).toFixed(3));
  assert.equal((a.totalReq + b.totalReq).toFixed(2), '759.26');
  assert.equal(a.required + b.required > 0, true);
  assert.equal(a.alsoColors.length, 1);
  assert.equal(Object.values(b.weeks).reduce((t, w) => t + w.qty, 0), 1184);       // weeks only from its own color
});

test('fabric rows: inside a color the kg fabrics come first, the pieces at the bottom (collar, cuff, then other trims)', async () => {
  const { miniOrder } = await import('./helpers.mjs');
  const o = miniOrder();
  const st = o.styles[0];
  const add = (id, material, description, unit) => {
    st.fabrics.push({ id, material, description, unit, required: 100, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [] });
    st.color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: id });
  };
  add('F2', '000000000000000001', 'YD LY JACQ (001 BLACK)CU', 'PC');      // material numbers BELOW the kg fabric, so only the rule can put them last
  add('F3', '000000000000000002', 'YD LY JACQ (001 BLACK)CO', 'PC');
  add('F4', '000000000000000003', 'BUTTON 18L', 'PC');
  add('F5', '000000000000000004', 'SD PIQUE B (001 BLACK)', 'KG');
  const { rows } = buildFabricRows(o);
  assert.deepEqual(rows.map((r) => r.id), ['F1', 'F5', 'F3', 'F2', 'F4']);   // body (most kg per piece), other kg, then Collar, Cuff, other piece
});

test('fabric rows: in each color the kg fabric with the most fabric per piece is the Body, other kg fabrics are trim fabrics (piping, tape), pieces are pieces', async () => {
  const { miniOrder } = await import('./helpers.mjs');
  const o = miniOrder();
  const st = o.styles[0];
  const add = (id, material, description, unit, required) => {
    st.fabrics.push({ id, material, description, unit, required, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [] });
    st.color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: id });
  };
  add('F6', '000000000000000001', 'SD SJ PIPING (001 BLACK)', 'KG', 20);   // 0.02 kg per piece (1,000 pcs): lower material number but not the body
  add('F7', '000000000000000002', 'YD LY JACQ (001 BLACK)CU', 'PC', 1000);
  const { rows } = buildFabricRows(o);
  assert.deepEqual(rows.map((r) => [r.id, r.role]), [['F1', 'body'], ['F6', 'trimFabric'], ['F7', 'piece']]);
  assert.equal(rows[0].perPiece, 1);
  assert.equal(rows[1].perPiece, 0.02);
});

test('fabric rows: the Body is chosen per color, and a lone kg fabric is the Body', async () => {
  const { miniOrder } = await import('./helpers.mjs');
  const { rows } = buildFabricRows(miniOrder());
  assert.deepEqual(rows.map((r) => r.role), ['body']);
});

test('fabric rows: a week needs (required + excess) x its share; leftover in stock covers the earliest weeks like received fabric', async () => {
  const { order } = await so3525();
  const f = order.styles.flatMap((s) => s.fabrics).find((x) => x.material === '000000001500090040');   // 002 BLACK KG, total 759.26
  f.leftover = 600;
  const row = buildFabricRows(order).rows.find((r) => r.material === '000000001500090040');
  assert.equal(row.balance.toFixed(2), '159.26');
  const gross = Number(f.required) + Number(f.excess);
  assert.equal(row.weeks['2026-12-28'].required.toFixed(3), (1140 / 2841 * gross).toFixed(3), 'leftover does not shrink the week need');
  assert.equal(row.weeks['2026-12-28'].short, 0, 'the 600 kg leftover covers the first week');
  assert.equal(row.weeks['2027-01-04'].short.toFixed(2), '159.26', 'what is still short adds up to the balance');
});

const plainWeek = ({ order }) => buildFabricRows(order).rows.find((r) => r.material === '000000001500090040').weeks['2026-12-28'].required;

test('fabric rows: SAP consumption sets each week\'s need and is shown next to the booking consumption', async () => {
  const { order } = await so3525();
  const style = order.styles.find((s) => s.fabrics.some((x) => x.material === '000000001500090040'));
  style.sap_consumption = [{ style_name: style.sap_name, material: '1500090040', qty_per_dozen: 3, unit: 'KG' }];
  const row = buildFabricRows(order).rows.find((r) => r.material === '000000001500090040');
  assert.equal(row.sapCons, 3);
  // the bigger need wins: here the booking share is bigger than 3 kg/dz x 1140 pcs / 12 = 285
  const bookingNeed = plainWeek(await so3525());
  assert.ok(bookingNeed > 285);
  assert.equal(row.weeks['2026-12-28'].required, bookingNeed);
  assert.equal(row.consUsed, 'booking');
  const big = (await so3525()).order;
  big.styles.find((s) => s.sap_name === style.sap_name).sap_consumption = [{ style_name: style.sap_name, material: '1500090040', qty_per_dozen: 20, unit: 'KG' }];
  const bigRow = buildFabricRows(big).rows.find((r) => r.material === '000000001500090040');
  assert.equal(bigRow.weeks['2026-12-28'].required, 1900, '20 kg/dz x 1140 / 12 is bigger than the booking share');
  assert.equal(bigRow.consUsed, 'sap');
  assert.equal(row.bookingCons.toFixed(3), (row.required / row.orderQty * 12).toFixed(3));
  assert.equal(row.consDiffPct, Math.round(((row.bookingCons - 3) / 3) * 1000) / 10);
  const plain = buildFabricRows((await so3525()).order).rows.find((r) => r.material === '000000001500090040');
  assert.equal(plain.sapCons, null);
});

test('fabric rows: leftover stock does not change which fabric is the Body (the need per piece decides, before leftover)', async () => {
  const { miniOrder } = await import('./helpers.mjs');
  const o = miniOrder();
  const st = o.styles[0];
  st.fabrics[0].leftover = st.fabrics[0].required;          // the body's whole need is covered by leftover: its Total is 0
  st.fabrics.push({ id: 'F8', material: '000000000000000001', description: 'SD S/J 140 (001 BLACK)', unit: 'KG', required: 8, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [] });
  st.color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F8' });
  const { rows } = buildFabricRows(o);
  assert.deepEqual(rows.map((r) => [r.id, r.role]), [['F1', 'body'], ['F8', 'trimFabric']]);
});

test('fabric rows: a fabric linked to 2 colours keeps excess / leftover whole; the shares and totalReq of its slices add up to the fabric', async () => {
  const { db, order } = await so3525();
  const s = order.styles.find((x) => x.fabrics.some((f) => f.material === '000000001500090040'));
  const f = s.fabrics.find((x) => x.material === '000000001500090040');
  await db.updateFabric(f.id, { excess: 20, leftover: 10 });
  const links = s.color_links.map((l) => ({ sapColorCode: l.sap_color_code, targetKind: l.target_kind, targetId: l.target_ref, auto: l.auto }));
  await db.saveColorLinks(s.id, [...links, { sapColorCode: '100', targetKind: 'fabric', targetId: f.id, auto: false }]);
  const slices = buildFabricRows(await db.getOrder('30003525')).rows.filter((r) => r.id === f.id);
  assert.equal(slices.length, 2);
  assert.ok(slices.every((r) => r.excess === 20 && r.leftover === 10), 'the whole figures stay (the Fabric screen edits them)');
  assert.ok(slices.every((r) => r.share > 0 && r.share < 1));
  const sum = (k) => slices.reduce((t, r) => t + r[k], 0);
  assert.ok(Math.abs(sum('excessShare') - 20) < 1e-9);
  assert.ok(Math.abs(sum('leftoverShare') - 10) < 1e-9);
  assert.ok(Math.abs(sum('totalReq') - (759.26 + 20 - 10)) < 1e-9);
  for (const r of slices) assert.ok(Math.abs(r.excessShare - 20 * r.share) < 1e-9 && Math.abs(r.leftoverShare - 10 * r.share) < 1e-9);
});
