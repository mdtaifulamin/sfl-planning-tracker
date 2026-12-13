import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineFabricFacts, lineCutFacts, isTrim } from '../src/lib/lineFacts.js';
import { miniOrder } from './helpers.mjs';

const cut = (n, day = '2026-11-20') => [{ style_id: 's1', color_code: '001', day, cut_total: n }];

test('one fabric of one line: quantities, received and cut as of a day', () => {
  const facts = lineFabricFacts(miniOrder({ cutDay: cut(900) }), '2026-11-25').get('P1|00010');
  assert.equal(facts.length, 1);
  assert.deepEqual({ ...facts[0], expected: undefined, expectedFrom: undefined }, { fabricId: 'F1', material: 'M1', description: 'SD PIQUE (001 BLACK)', unit: 'KG', isTrim: false, color: '001', role: 'body',
    colorQty: 1000, fabricQty: 1000, received: 995, cutQty: 900, expected: undefined, expectedFrom: undefined, itemType: 'Polo', sapCons: null, bookingCons: 12, consUsed: 'booking' });
});

test('as of a day before any receipt or cutting day: received 0, cut 0', () => {
  const [f] = lineFabricFacts(miniOrder({ cutDay: cut(900) }), '2026-01-01').get('P1|00010');
  assert.deepEqual([f.received, f.cutQty], [0, 0]);
});

test('received fabric covers the earliest line first', () => {
  const o = miniOrder({ received: [{ qty: 400, posting_date: '2026-11-20' }] });
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-22' });
  st.fabrics[0].required = 2000;
  st.pos[0].po_items.push({ id: 'i2', item_no: '00020', country: 'UK', ihod: '2026-12-22', priority: null, po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] });
  const m = lineFabricFacts(o, '2026-11-25');
  assert.equal(m.get('P1|00010')[0].received, 400);
  assert.equal(m.get('P1|00020')[0].received, 0);
});

test('a fabric linked to two colors gives a fact per color, split by each color\'s share', () => {
  const o = miniOrder();
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '002', color_label: '002-WHITE', qty: 500, delivery_date: '2026-12-08' });
  st.pos[0].po_items[0].po_item_qty.push({ color_code: '002', color_desc: 'White', size: 'M', qty: 500, price: 10 });
  st.color_links.push({ target_kind: 'po', sap_color_code: '002', target_ref: 'P1|002' }, { target_kind: 'fabric', sap_color_code: '002', target_ref: 'F1' });
  st.fabrics[0].required = 1500;
  const facts = lineFabricFacts(o, null).get('P1|00010');
  assert.deepEqual(facts.map((f) => [f.color, f.colorQty, f.fabricQty]), [['001', 1000, 1000], ['002', 500, 500]]);
});

test('line cut facts: order qty, cut qty and cutting allowance per PO item', () => {
  const c = lineCutFacts(miniOrder({ cutDay: cut(800) }), null).get('P1|00010');
  assert.deepEqual([c.qty, c.cut, c.cutPct], [1000, 800, 4]);
});

test('isTrim: Pc and Pcs are trims, Kg is not', () => {
  assert.deepEqual(['Pcs', 'PC', 'piece', 'Kg', '', null].map(isTrim), [true, true, true, false, false, false]);
});

test('SAP and booking both there: the bigger fabric need wins (owner, 6 Dec 2026)', () => {
  const o = miniOrder();
  o.styles[0].sap_consumption = [{ style_name: 'PADDY PRO', material: 'M1', qty_per_dozen: 9.6, unit: 'KG' }];   // booking says 12 kg/dz
  const [f] = lineFabricFacts(o, null).get('P1|00010');
  assert.equal(f.fabricQty, 1000, 'booking (12 kg/dz → 1000 kg) is bigger than SAP (9.6 → 800)');
  assert.equal(f.sapCons, 9.6);
  assert.equal(f.consUsed, 'booking');
  const hi = miniOrder();
  hi.styles[0].sap_consumption = [{ style_name: 'PADDY PRO', material: 'M1', qty_per_dozen: 14.4, unit: 'KG' }];
  const [g] = lineFabricFacts(hi, null).get('P1|00010');
  assert.equal(g.fabricQty, 1200, 'SAP (14.4 kg/dz → 1200 kg) is bigger than the booking');
  assert.equal(g.consUsed, 'sap');
  const [plain] = lineFabricFacts(miniOrder(), null).get('P1|00010');
  assert.equal(plain.fabricQty, 1000, 'without SAP consumption: the booking share');
  assert.equal(plain.sapCons, null);
  assert.equal(plain.consUsed, 'booking');
});

test('leftover in stock covers shipment lines like received fabric, and does not shrink a line\'s fabric need (same rule as the Fabric screen)', () => {
  const o = miniOrder();
  o.styles[0].fabrics[0].leftover = 500;
  const [f] = lineFabricFacts(o, null).get('P1|00010');
  assert.equal(f.fabricQty, 1000, 'the need stays required x share');
  assert.equal(f.received, 1000, '995 received + 500 leftover cover the whole 1000');
  const s = miniOrder();
  s.styles[0].fabrics[0].leftover = 500;
  s.styles[0].sap_consumption = [{ style_name: 'PADDY PRO', material: 'M1', qty_per_dozen: 12, unit: 'KG' }];
  s.styles[0].fabrics[0].fabric_receipts = [];
  const [g] = lineFabricFacts(s, null).get('P1|00010');
  assert.deepEqual([g.fabricQty, g.received], [1000, 500], 'with SAP consumption too: nothing received, the 500 kg leftover covers part');
});

test('SAP delivery-date lines of one PO (no PDF) each keep their own cut qty (review C3: the later date overwrote the earlier)', () => {
  const o = miniOrder({ cutDay: cut(500) });
  o.styles[0].pos = [];
  o.styles[0].color_links = [{ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F1' }];
  o.styles[0].sap_lines = [
    { po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 461, delivery_date: '2026-12-29' },
    { po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 723, delivery_date: '2027-01-05' },
  ];
  const facts = lineFabricFacts(o, null).get('P1|');
  assert.deepEqual(facts.map((f) => [f.colorQty, f.cutQty]), [[461, 461], [723, 39]], 'cut split in fill order: 461 + 39 = 500');
  assert.equal(lineCutFacts(o, null).get('P1|').cut, 500, 'the per-PO cut total was already right');
});
