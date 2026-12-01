import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shipmentRisk } from '../src/lib/shipmentRisk.js';

// One style, one color (001), one PO (P1) with one PDF item (00010, IHOD 2026-12-08), 1,000 pcs.
// Fabric F1 needs 1,000 kg; receipts 995 kg on 11-20 and 5 kg more on 11-30 (so 5 kg is still open on 11-25).
function order({ itemType, cutDay = [], expected = null, received = [{ qty: 995, posting_date: '2026-11-20' }, { qty: 5, posting_date: '2026-11-30' }] } = {}) {
  return {
    so_no: '30003525', buyer: { last_country: 'Germany' },
    styles: [{
      id: 's1', sap_name: 'PADDY PRO', cut_pct: 4, sew_pct: 3, item_type: itemType,
      sap_lines: [{ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-08' }],
      pos: [{ id: 'p1', po_no: 'P1', po_items: [{ id: 'i1', item_no: '00010', country: 'Germany', ihod: '2026-12-08', priority: null,
        po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] }] }],
      color_links: [{ target_kind: 'po', sap_color_code: '001', target_ref: 'P1|001' }, { target_kind: 'fabric', sap_color_code: '001', target_ref: 'F1' }],
      fabrics: [{ id: 'F1', material: 'M1', description: 'SD PIQUE (001 BLACK)', unit: 'KG', required: 1000, excess: 0, leftover: 0, color_code: '001',
        expected_delivery: expected, fabric_receipts: received }],
      daily_progress: cutDay,
    }],
  };
}
const line = (o = {}) => ({ poNo: 'P1', itemNo: '00010', seq: 1, soNo: '30003525', orderQty: 1000, actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });
const cut = (n, day = '2026-11-20') => [{ style_id: 's1', color_code: '001', day, cut_total: n }];

test('line of an SO that is not in the app takes no part in risk', () => {
  assert.deepEqual(shipmentRisk(line(), null, null, '2026-11-25'), { inApp: false, atRisk: false, flags: { fabricOpen: false, fabricLate: false, cutBehind: false }, deadline: '2026-11-28', details: [] });
});

test('open fabric balance: flagged, deadline is 10 days before the Proposed IHOD for a Polo', () => {
  const r = shipmentRisk(line(), order({ cutDay: cut(1000) }), '2026-11-25', '2026-11-25');
  assert.equal(r.deadline, '2026-11-28');
  assert.equal(r.flags.fabricOpen, true);
  assert.equal(r.flags.fabricLate, false);         // nothing expected yet, deadline not passed
  assert.equal(r.atRisk, true);
  assert.match(r.details.join(' '), /M1|SD PIQUE/);
});

test('fabric delivery later than the deadline is late; earlier is not', () => {
  assert.equal(shipmentRisk(line(), order({ cutDay: cut(1000), expected: '2026-12-01' }), '2026-11-25', '2026-11-25').flags.fabricLate, true);
  assert.equal(shipmentRisk(line(), order({ cutDay: cut(1000), expected: '2026-11-27' }), '2026-11-25', '2026-11-25').flags.fabricLate, false);
});

test('fabric still open after the deadline has passed is late', () => {
  const r = shipmentRisk(line(), order({ cutDay: cut(1000), received: [{ qty: 990, posting_date: '2026-11-20' }] }), '2026-11-29', '2026-11-29');
  assert.equal(r.flags.fabricLate, true);
});

test('fully received fabric: no fabric flags', () => {
  const r = shipmentRisk(line(), order({ cutDay: cut(1000) }), '2026-11-30', '2026-11-30');
  assert.deepEqual([r.flags.fabricOpen, r.flags.fabricLate], [false, false]);
});

test('Jacket and Trouser need fabric 15 days before', () => {
  assert.equal(shipmentRisk(line(), order({ itemType: 'Jacket' }), '2026-11-30', '2026-11-30').deadline, '2026-11-23');
  assert.equal(shipmentRisk(line(), order({ itemType: 'Trouser' }), '2026-11-30', '2026-11-30').deadline, '2026-11-23');
});

test('cut behind order qty: only inside 14 days and beyond the 4% cutting allowance', () => {
  const o = (n) => order({ cutDay: cut(n), received: [{ qty: 1000, posting_date: '2026-11-01' }] });
  assert.equal(shipmentRisk(line(), o(800), '2026-11-30', '2026-11-30').flags.cutBehind, true);    // 8 days left, 200 short
  assert.equal(shipmentRisk(line(), o(800), '2026-11-10', '2026-11-10').flags.cutBehind, false);   // 28 days left
  assert.equal(shipmentRisk(line(), o(980), '2026-11-30', '2026-11-30').flags.cutBehind, false);   // 20 short is inside 4% (40)
});

test('as-of date before any receipt or cutting day: balances equal need, cut 0, no error', () => {
  const r = shipmentRisk(line(), order({ cutDay: cut(1000) }), '2026-01-01', '2026-11-30');
  assert.equal(r.inApp, true);
  assert.equal(r.flags.fabricOpen, true);
  assert.equal(r.flags.cutBehind, true);
});

test('received fabric covers the earliest shipment first', () => {
  const o = order({ cutDay: cut(1000), received: [{ qty: 400, posting_date: '2026-11-20' }] });
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-22' });
  st.fabrics[0].required = 2000;
  st.pos[0].po_items.push({ id: 'i2', item_no: '00020', country: 'UK', ihod: '2026-12-22', priority: null, po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] });
  const early = shipmentRisk(line(), o, '2026-11-25', '2026-11-25');
  const lateLine = shipmentRisk(line({ itemNo: '00020', proposedIhod: '2026-12-22' }), o, '2026-11-25', '2026-11-25');
  assert.equal(early.flags.fabricOpen, true);       // 400 of 1,000 kg covered
  assert.match(lateLine.details.join(' '), /1000|1,000/); // nothing left for the later item: 1,000 kg open
});

test('PO that is not in the app (even though its SO is) is not shown as OK', () => {
  const r = shipmentRisk(line({ poNo: 'P-UNKNOWN' }), order({ cutDay: cut(1000) }), null, '2026-11-25');
  assert.equal(r.inApp, false);
  assert.equal(r.atRisk, false);
});
