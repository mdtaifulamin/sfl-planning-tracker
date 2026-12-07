import { test } from 'node:test';
import assert from 'node:assert/strict';
import { so3525 } from './so3525.mjs';
import { shipLinesForColor } from '../src/lib/shipLines.js';
import { buildFabricRows } from '../src/lib/views.js';

const style = (order, name) => order.styles.find((s) => s.sap_name === name);
const sum = (ls) => ls.reduce((t, l) => t + l.qty, 0);

test('mixed PDF and SAP POs are not double counted', async () => {
  const { order } = await so3525({ pdfs: ['po-91.pdf'] });
  const s = style(order, 'PADDY PRO-9102');
  const black = shipLinesForColor(s, '002');
  assert.equal(sum(black), 2841);
  assert.ok(black.every((l) => !l.fromSap));
  assert.equal(black.filter((l) => l.country === 'Canada').length, 1);
  const natural = shipLinesForColor(s, '103');
  assert.deepEqual(natural.map((l) => [l.poNo, l.qty, l.fromSap, l.ihod]), [['4901981183', 104, true, '2027-02-02']]);
});

test('PDF quantities win over SAP once the PDF is saved', async () => {
  const { order, db } = await so3525({ pdfs: ['po-1183.pdf'] });
  const s = style(order, 'PADDY PRO-9102');
  const lines = shipLinesForColor(s, '103');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].fromSap, false);
  assert.equal(lines[0].country, 'UK');
  // planner correction on the PDF is what counts
  const cell = s.pos[0].po_items[0].po_item_qty.find((q) => q.size === 'S');
  await db.savePo(s.id, { po: { po_no: '4901981183' }, items: [{ item_no: '00010', address: 'x', country: 'UK', ihod: '2027-02-02',
    qty: s.pos[0].po_items[0].po_item_qty.map((q) => ({ color_code: q.color_code, color_desc: q.color_desc, size: q.size, price: q.price, read_qty: q.read_qty, qty: q === cell ? 10 : q.qty })) }] });
  const s2 = style(await db.getOrder('30003525'), 'PADDY PRO-9102');
  assert.equal(sum(shipLinesForColor(s2, '103')), 110);
});

test('fabric order qty follows the ship lines', async () => {
  const { order } = await so3525({ pdfs: ['po-1183.pdf'] });
  const row = buildFabricRows(order).rows.find((r) => r.material === '000000001500088791');   // (103 WHITE) KG
  assert.equal(row.orderQty, 104);
});

test('a PO whose PDF came after the colours were linked: its colours with the same code as SAP count without linking again', () => {
  const pdf = (poNo, codes) => ({ po_no: poNo, po_items: [{ id: `${poNo}-i`, item_no: '00010', country: 'Germany', ihod: '2027-02-01', po_item_qty: codes.map(([c, q]) => ({ color_code: c, size: 'M', qty: q })) }] });
  const s = {
    pos: [pdf('OLD', [['103', 50]]), pdf('NEW', [['103', 20], ['335', 7]]), pdf('MANUAL', [['W1', 9]])],
    sap_lines: [{ po_no: 'OLD', color_code: '103', qty: 50, delivery_date: '2027-01-01' }, { po_no: 'NEW', color_code: '103', qty: 20, delivery_date: '2027-02-01' },
      { po_no: 'NEW', color_code: '335', qty: 7, delivery_date: '2027-02-01' }, { po_no: 'MANUAL', color_code: '103', qty: 9, delivery_date: '2027-03-01' }],
    color_links: [{ target_kind: 'po', sap_color_code: '103', target_ref: 'OLD|103' }, { target_kind: 'po', sap_color_code: '103', target_ref: 'MANUAL|W1' }],
  };
  const lines = shipLinesForColor(s, '103');
  assert.deepEqual(lines.map((l) => [l.poNo, l.itemNo, l.qty, l.fromSap]), [['MANUAL', '00010', 9, false], ['NEW', '00010', 20, false], ['OLD', '00010', 50, false]]);
  assert.deepEqual(shipLinesForColor(s, '335').map((l) => [l.poNo, l.qty, l.fromSap]), [['NEW', 7, false]]);
});
