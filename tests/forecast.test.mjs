import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildForecast, sortForecastRows } from '../src/lib/forecast.js';

// one style, one color, two POs: P1 1,000 pcs due 2026-12-08 (price 10), P2 600 pcs due 2027-01-12 (price 12); fabric F1 1,600 kg, 800 kg received
function order({ p2Ihod = '2027-01-12' } = {}) {
  const item = (id, qty, price, ihod) => ({ id: `i${id}`, item_no: '00010', country: 'Germany', ihod, priority: null, po_item_qty: [{ color_code: '001', qty, price }] });
  return {
    so_no: '30003525', buyer: { last_country: 'Germany' },
    styles: [{
      id: 's1', sap_name: 'PADDY PRO', cut_pct: 4, sew_pct: 3, item_type: 'Polo',
      sap_lines: [{ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-08' }, { po_no: 'P2', color_code: '001', color_label: '001-BLACK', qty: 600, delivery_date: p2Ihod }],
      pos: [{ id: 'p1', po_no: 'P1', po_items: [item(1, 1000, 10, '2026-12-08')] }, { id: 'p2', po_no: 'P2', po_items: [item(2, 600, 12, p2Ihod)] }],
      color_links: [{ target_kind: 'po', sap_color_code: '001', target_ref: 'P1|001' }, { target_kind: 'po', sap_color_code: '001', target_ref: 'P2|001' }, { target_kind: 'fabric', sap_color_code: '001', target_ref: 'F1' }],
      fabrics: [{ id: 'F1', material: 'M1', description: 'SD PIQUE (001 BLACK)', unit: 'KG', required: 1600, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [{ qty: 800, posting_date: '2026-11-20' }] }],
      daily_progress: [],
    }],
  };
}
const file = (o) => ({ rowNo: 2, shipDate: '2026-12-07', poNo: 'P1', soNo: '30003525', fileStyle: 'Paddy Pro', shipped: 0, excess: 0, short: 0, ...o });
const base = { plan: [], aliases: {}, corrections: {}, today: '2026-12-10', from: '2026-12', to: '2027-02' };
const run = (o = {}) => buildForecast({ orders: [order()], shipped: [file({ shipped: 700, excess: 20 })], ...base, ...o });

test('order qty carries excess, balance is what is still open, price is the quantity-weighted average', () => {
  const [r] = run().rows;
  assert.deepEqual([r.styleName, r.soNo], ['PADDY PRO', '30003525']);
  assert.deepEqual([r.orderQty, r.excess, r.shipped, r.short, r.balance], [1620, 20, 700, 0, 920]);
  assert.equal(r.price, 10.75);
});

test('open qty stays in its month even when its date has passed; shipped days count in their month', () => {
  const [r] = run().rows;   // P1 still has 320 open, due 8 Dec; today is 10 Dec and December is in the range
  assert.equal(r.pastDue, 0);
  assert.deepEqual([r.byMonth['2027-01'].qty, r.byMonth['2027-01'].value], [600, 7200]);
  assert.deepEqual([r.byMonth['2026-12'].qty, r.byMonth['2026-12'].value], [1020, 10200]);
  assert.equal(r.byDay['2026-12-08'].qty, 320);
  assert.equal(r.byDay['2026-12-07'].qty, 700);
  assert.equal(r.byDay['2027-01-12'].qty, 600);
  assert.equal(r.later, 0);
});

test('fabric: order totals and months (received fabric covers the earliest shipments first)', () => {
  const [r] = run().rows;
  assert.deepEqual([r.unit, r.fabricReq, r.fabricRec, r.fabricBal], ['KG', 1600, 800, 800]);
  assert.deepEqual([r.byMonth['2027-01'].fabReq, r.byMonth['2027-01'].fabRec, r.byMonth['2027-01'].fabBal], [600, 0, 600]);
  assert.equal(r.byMonth['2026-12'].fabReq, 320, 'P1\'s 320 open pcs (due 8 Dec) stay in December');
});

test('short counts as short, not as open', () => {
  const [r] = run({ shipped: [file({ shipped: 700, short: 300 })] }).rows;
  assert.deepEqual([r.shipped, r.short, r.balance, r.pastDue], [700, 300, 600, 0]);
});

test('shipping more than ordered plus excess raises a flag and never makes a negative balance', () => {
  const out = run({ shipped: [file({ shipped: 1100 })] });
  assert.equal(out.rows[0].balance, 600);
  const f = out.flags.find((x) => x.kind === 'over');
  assert.deepEqual([f.poNo, f.shipped, f.ordered], ['P1', 1100, 1000]);
});

test('open qty far past its date raises a late flag; a recent past date does not', () => {
  assert.ok(run({ today: '2026-12-30' }).flags.some((f) => f.kind === 'late' && f.poNo === 'P1'));
  assert.ok(!run({ today: '2026-12-10' }).flags.some((f) => f.kind === 'late'));
});

test('the buyer plan date (Proposed IHOD) moves a line', () => {
  const plan = [{ poNo: 'P2', itemNo: '00010', seq: 1, orderQty: 600, proposedIhod: '2027-02-16', actualIhod: '2027-01-12' }];
  const [r] = run({ plan }).rows;
  assert.equal(r.byMonth['2027-02'].qty, 600);
  assert.equal(r.byMonth['2027-01'].qty, 0);
});

test('a split shipment in the buyer plan splits the line qty by the plan qty', () => {
  const plan = [{ poNo: 'P2', itemNo: '00010', seq: 1, orderQty: 200, proposedIhod: '2027-01-12' }, { poNo: 'P2', itemNo: '00010', seq: 2, orderQty: 400, proposedIhod: '2027-02-16' }];
  const [r] = run({ plan }).rows;
  assert.deepEqual([r.byMonth['2027-01'].qty, r.byMonth['2027-02'].qty], [200, 400]);
});

test('beyond the range and undated qty go to "later"', () => {
  const [r] = run({ to: '2026-12' }).rows;
  assert.equal(r.later, 600);
});

test('rows matched by style name only (no PO) take the open qty earliest line first', () => {
  const [r] = run({ shipped: [file({ poNo: '', soNo: '', fileStyle: 'paddy pro', shipped: 1100 })] }).rows;
  assert.deepEqual([r.shipped, r.pastDue, r.balance], [1100, 0, 500]);
  assert.equal(r.byMonth['2027-01'].qty, 500);
});

test('a correction replaces the file total of a PO and is flagged as corrected', () => {
  const out = run({ corrections: { P1: { shippedQty: 400, excessQty: null, shortQty: null, reason: 'return counted twice' } } });
  assert.deepEqual([out.rows[0].shipped, out.rows[0].balance], [400, 1220]);
  assert.equal(out.rows[0].pos.find((p) => p.poNo === 'P1').corrected, true);
});

test('unmatched file rows are listed, a different style name on a PO raises a note, totals add up', () => {
  const out = run({ shipped: [file({ shipped: 700 }), file({ poNo: 'ZZ', soNo: '', fileStyle: 'Mystery', shipped: 5 }), file({ shipDate: '2026-12-08', shipped: 10, fileStyle: 'Other name' })] });
  assert.equal(out.unmatched.length, 1); assert.equal(out.unmatched[0].poNo, 'ZZ');
  assert.ok(out.flags.some((f) => f.kind === 'style' && f.poNo === 'P1' && f.fileStyle === 'Other name'));
  assert.equal(out.totals.shipped, 710); assert.equal(out.totals.balance, out.rows.reduce((t, r) => t + r.balance, 0));
  assert.equal(out.totals.byMonth['2026-12'].qty, 710 + 290, 'shipped 710 plus the 290 still open on P1');
});

test('sortForecastRows: by style (default) or SO wise, numbers in numeric order', () => {
  const rows = [{ styleName: 'B', soNo: '30003525' }, { styleName: 'A', soNo: '30003600' }, { styleName: 'C', soNo: '30003525' }, { styleName: 'A', soNo: '30003500' }];
  assert.deepEqual(sortForecastRows(rows).map((r) => `${r.styleName}${r.soNo.slice(-3)}`), ['A500', 'A600', 'B525', 'C525']);
  assert.deepEqual(sortForecastRows(rows, 'so').map((r) => `${r.styleName}${r.soNo.slice(-3)}`), ['A500', 'B525', 'C525', 'A600']);
  assert.notEqual(sortForecastRows(rows), rows, 'a copy');
});

test('a PO counts in the calendar month of its own date, even when its week opened in the month before', () => {
  // Sat 2 Jan 2027 sits in the shipment week of Mon 28 Dec 2026; the forecast still plots it in January
  const [r] = run({ orders: [order({ p2Ihod: '2027-01-02' })] }).rows;
  assert.equal(r.byMonth['2027-01'].qty, 600);
  assert.equal(r.byMonth['2026-12'].qty, 1020);
  assert.equal(r.byDay['2027-01-02'].month, '2027-01');
  const [s] = run({ orders: [order({ p2Ihod: '2027-01-02' })], shipped: [file({ shipDate: '2027-01-01', shipped: 700, excess: 20 })] }).rows;
  assert.equal(s.byMonth['2027-01'].qty, 1300, 'shipped on Fri 1 Jan counts in January too');
});

test('past due only holds open qty dated before the range', () => {
  const [r] = run({ from: '2027-01', to: '2027-02' }).rows;   // 8 Dec is before January and already passed
  assert.equal(r.pastDue, 320);
  assert.equal(r.byMonth['2027-01'].qty, 600);
  const [f] = run({ from: '2027-01', to: '2027-02', today: '2026-12-01' }).rows;   // 8 Dec before the range but not due yet: not past due
  assert.equal(f.pastDue, 0);
});

test('week mode: every qty sits on the opening day of its week and counts in that day\'s month', () => {
  // Sat 2 Jan 2027, week opening Monday -> Mon 28 Dec 2026 (December); P1 shipped and still open (due 8 Dec) -> Mon 7 Dec
  const out = run({ orders: [order({ p2Ihod: '2027-01-02' })], weekStart: 1 });
  const [r] = out.rows;
  assert.equal(r.byMonth['2027-01'].qty, 0);
  assert.equal(r.byMonth['2026-12'].qty, 700 + 320 + 600);
  assert.equal(r.byDay['2026-12-28'].qty, 600);
  assert.equal(r.byDay['2026-12-07'].qty, 700 + 320, 'P1 shipped and open (due Tue 8 Dec) sit on Mon 7 Dec');
  assert.equal(r.byDay['2027-01-02'], undefined);
  assert.equal(out.plot, 'week:1');
});

test('week mode with another opening day, and exact-date mode by default', () => {
  const [sat] = run({ orders: [order({ p2Ihod: '2027-01-02' })], weekStart: 6 }).rows;   // weeks open Saturday: 2 Jan opens its own week
  assert.equal(sat.byDay['2027-01-02'].qty, 600);
  assert.equal(sat.byMonth['2027-01'].qty, 600);
  const out = run({ orders: [order({ p2Ihod: '2027-01-02' })] });
  assert.equal(out.plot, 'date');
  assert.equal(out.rows[0].byDay['2027-01-02'].qty, 600);
});

test('the Shipments file\'s balance adjustment and corrections count in the forecast\'s fabric', () => {
  const key = (o) => ({ poNo: 'P2', itemNo: '00010', seq: 1, fabricId: 'F1', cuttingStatus: '', overrideField: null, overrideValue: null, reason: '', balanceAdjust: null, ...o });
  const adj = run({ notes: { lines: [], fabrics: [key({ balanceAdjust: 100 })] } }).rows[0].byMonth['2027-01'];
  assert.deepEqual([adj.fabReq, adj.fabRec, adj.fabBal], [600, 0, 500], 'the 100 typed off the balance is not needed');
  const fix = run({ notes: { lines: [], fabrics: [key({ overrideField: 'received', overrideValue: 250 })] } }).rows[0].byMonth['2027-01'];
  assert.deepEqual([fix.fabReq, fix.fabRec, fix.fabBal], [600, 250, 350], 'a corrected Received counts');
  const plain = run().rows[0].byMonth['2027-01'];
  assert.equal(plain.fabBal, 600);
});
