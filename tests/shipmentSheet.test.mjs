import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekSheet, periodsOf, correctionWrites, adjustWrites } from '../src/lib/shipmentSheet.js';
import { miniOrder } from './helpers.mjs';

const line = (o = {}) => ({ poNo: 'P1', itemNo: '00010', seq: 1, soNo: '30003525', styleName: 'Paddy Pro X', destination: 'AG Sea 10', orderQty: 1000,
  actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });
const none = { lines: [], fabrics: [] };
const sheet = (o = {}) => buildWeekSheet({ lines: [line()], orders: new Map([['30003525', miniOrder({ cutDay: [{ style_id: 's1', color_code: '001', day: '2026-11-20', cut_total: 900 }] })]]),
  notes: none, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: '2026-11-25', ...o });
const fabNote = (o) => ({ poNo: 'P1', itemNo: '00010', seq: 1, fabricId: 'F1', cuttingStatus: '', overrideField: null, overrideValue: null, reason: '', ...o });

test('one line of one style: fabric row numbers and style total', () => {
  const { blocks } = sheet();
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].styleName, 'PADDY PRO');
  const f = blocks[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.received, f.deliBal, f.colorQty, f.cutQty, f.cutBal, f.consumption, f.corrected], [1000, 995, 5, 1000, 900, 100, 12, null]);
  assert.deepEqual(blocks[0].total, { orderQty: 1000, scanQty: 0, shortQty: 0, fabricQty: 1000, received: 995, adjust: 0, deliBal: 5, colorQty: 1000, cutQty: 900, cutBal: 100 });
});

test('trims (Pcs) are listed after fabrics, with no consumption or cut figures, and stay out of the kg totals', () => {
  const o = miniOrder();
  o.styles[0].fabrics.push({ id: 'F0', material: 'M0', description: 'Collar-001', unit: 'PCS', required: 1000, excess: 0, leftover: 0, color_code: '001', expected_delivery: null, fabric_receipts: [] });
  o.styles[0].color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F0' });
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual(b.lines[0].fabrics.map((f) => f.material), ['M1', 'M0']);
  const trim = b.lines[0].fabrics[1];
  assert.deepEqual([trim.isTrim, trim.consumption, trim.colorQty, trim.cutQty, trim.cutBal], [true, null, null, null, null]);
  assert.equal(b.total.fabricQty, 1000);
});

test('a correction changes the balance and the style total, shows the app value and the reason', () => {
  const b = sheet({ notes: { lines: [], fabrics: [fabNote({ overrideField: 'fabricQty', overrideValue: 1200, reason: 'cutting mistake' })] } }).blocks[0];
  const f = b.lines[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.deliBal, f.corrected], [1200, 205, { field: 'fabricQty', appValue: 1000, reason: 'cutting mistake' }]);
  assert.deepEqual([b.total.fabricQty, b.total.deliBal], [1200, 205]);
});

test('a correction of 0 is applied, not ignored', () => {
  const f = sheet({ notes: { lines: [], fabrics: [fabNote({ overrideField: 'received', overrideValue: 0, reason: 'returned' })] } }).blocks[0].lines[0].fabrics[0];
  assert.deepEqual([f.received, f.deliBal, f.corrected.appValue], [0, 1000, 995]);
});

test('typed cutting status and a cut correction show on the row and in the total', () => {
  const b = sheet({ notes: { lines: [], fabrics: [fabNote({ cuttingStatus: 'Cutting ok', overrideField: 'cutQty', overrideValue: 1000, reason: 'r' })] } }).blocks[0];
  assert.deepEqual([b.lines[0].fabrics[0].cuttingStatus, b.lines[0].fabrics[0].cutBal, b.total.cutQty, b.total.cutBal], ['Cutting ok', 0, 1000, 0]);
});

test('a line of an SO that is not in the app has no fabric rows but still counts its order qty', () => {
  const b = buildWeekSheet({ lines: [line()], orders: new Map(), notes: none, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: null }).blocks[0];
  assert.deepEqual([b.lines[0].inApp, b.lines[0].fabrics.length, b.styleName, b.total.orderQty], [false, 0, 'Paddy Pro X', 1000]);
});

test('split shipment parts keep their own typed notes; fabric figures are not counted twice in the style total', () => {
  const notes = { lines: [{ poNo: 'P1', itemNo: '00010', seq: 1, scanQty: 10, shortQty: null, tr: 'A', lineNumber: '', remarks: '' }, { poNo: 'P1', itemNo: '00010', seq: 2, scanQty: 20, shortQty: null, tr: 'B', lineNumber: '', remarks: '' }], fabrics: [] };
  const b = sheet({ lines: [line({ orderQty: 600 }), line({ seq: 2, orderQty: 400 })], notes }).blocks[0];
  assert.deepEqual(b.lines.map((l) => l.note.scanQty), [10, 20]);
  assert.deepEqual(b.lines[0].fabrics.map((f) => f.received), b.lines[1].fabrics.map((f) => f.received));
  assert.deepEqual([b.total.orderQty, b.total.scanQty, b.total.received, b.total.fabricQty], [1000, 30, 995, 1000]);
});

test('a PO item with no linked fabric: header row only, no crash', () => {
  const o = miniOrder();
  o.styles[0].color_links = o.styles[0].color_links.filter((l) => l.target_kind !== 'fabric');
  o.styles[0].fabrics = o.styles[0].fabrics.map((f) => ({ ...f, color_code: '999' }));   // no exact-code match either (fabricLinks rule)
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual([b.lines[0].inApp, b.lines[0].fabrics.length], [true, 0]);
});

test('week rule: Friday 11 Dec belongs to Monday 7 Dec, Monday 14 Dec does not', () => {
  const lines = [line({ proposedIhod: '2026-12-11' }), line({ poNo: 'P2', proposedIhod: '2026-12-14' })];
  assert.deepEqual(sheet({ lines }).blocks[0].lines.map((l) => l.line.poNo), ['P1']);
});

test('merchandiser and style id come from the style in the app', () => {
  const o = miniOrder();
  o.styles[0].merchandiser = 'Mr. Khalil';
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  assert.deepEqual([b.merchandiser, b.styleId], ['Mr. Khalil', 's1']);
});

test('a week with no lines gives no blocks and zero totals', () => {
  const s = sheet({ period: '2027-02-01' });
  assert.deepEqual(s.blocks, []);
  assert.equal(s.totals.orderQty, 0);
});

test('periodsOf: sorted, one per week or month, lines without a date left out', () => {
  const lines = [line({ proposedIhod: '2026-12-29' }), line({ proposedIhod: '2026-12-08' }), line({ proposedIhod: null, actualIhod: null }), line({ proposedIhod: '2026-12-09' })];
  assert.deepEqual(periodsOf(lines, 'week', 'proposed'), ['2026-12-07', '2026-12-28']);
  assert.deepEqual(periodsOf(lines, 'month', 'proposed'), ['2026-12']);
});

test('periodsOf and buildWeekSheet follow the chosen week opening day', () => {
  const lines = [line({ proposedIhod: '2026-12-05' }), line({ itemNo: '00020', proposedIhod: '2026-12-11' }), line({ itemNo: '00030', proposedIhod: '2026-12-12' })];
  assert.deepEqual(periodsOf(lines, 'week', 'proposed', 6), ['2026-12-05', '2026-12-12']);          // Saturday weeks
  assert.deepEqual(periodsOf(lines, 'week', 'proposed'), ['2026-11-30', '2026-12-07']);             // Monday weeks (default)
  const sat = buildWeekSheet({ lines, orders: new Map(), notes: none, period: '2026-12-05', mode: 'week', basis: 'proposed', weekStart: 6 });
  assert.equal(sat.blocks.flatMap((b) => b.lines).length, 2, 'Sat 05 and Fri 11 Dec are in the week opening Sat 05 Dec');
});

// ───────── cumulative fabric rows: one row per fabric + color for the whole style, not per country ─────────
const twoCountries = () => {
  const o = miniOrder({ cutDay: [{ style_id: 's1', color_code: '001', day: '2026-11-20', cut_total: 1500 }] });
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-08' });
  st.fabrics[0].required = 2000;
  st.pos[0].po_items.push({ id: 'i2', item_no: '00020', country: 'UK', ihod: '2026-12-08', priority: null, po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] });
  return o;
};
const germany = () => line();
const china = () => line({ itemNo: '00020', destination: 'China Sea 20' });

test('two countries with the same color: ONE fabric row with the cumulative numbers', () => {
  const b = sheet({ lines: [germany(), china()], orders: new Map([['30003525', twoCountries()]]) }).blocks[0];
  assert.equal(b.fabrics.length, 1);
  const f = b.fabrics[0];
  assert.deepEqual([f.fabricQty, f.received, f.deliBal, f.colorQty, f.cutQty, f.cutBal, f.consumption], [2000, 995, 1005, 2000, 1500, 500, 12]);
  assert.deepEqual([b.total.fabricQty, b.total.colorQty, b.total.cutQty], [2000, 2000, 1500]);
  assert.equal(b.lines.length, 2);                      // both country lines are still listed
});

test('cumulative row: a correction typed on one country line is part of the cumulative number and keeps the app value', () => {
  const notes = { lines: [], fabrics: [fabNote({ overrideField: 'fabricQty', overrideValue: 1200, reason: 'cutting mistake' })] };
  const f = sheet({ lines: [germany(), china()], orders: new Map([['30003525', twoCountries()]]), notes }).blocks[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.corrected], [2200, { field: 'fabricQty', appValue: 2000, reason: 'cutting mistake' }]);
  assert.deepEqual(f.parts.map((p) => [p.itemNo, p.seq, p.app.fabricQty]), [['00010', 1, 1000], ['00020', 1, 1000]]);
});

test('cumulative row: split parts of one PO item count once; typed cutting status of any part shows', () => {
  const notes = { lines: [], fabrics: [fabNote({ seq: 2, cuttingStatus: 'Cutting ok' })] };
  const f = sheet({ lines: [line({ orderQty: 600 }), line({ seq: 2, orderQty: 400 })], notes }).blocks[0].fabrics[0];
  assert.deepEqual([f.fabricQty, f.received, f.cuttingStatus], [1000, 995, 'Cutting ok']);
});

test('correctionWrites: the typed number is shared between the PO items behind the row (by need), earlier corrections are cleared first', () => {
  const sh = (notes) => sheet({ lines: [germany(), china()], orders: new Map([['30003525', twoCountries()]]), notes }).blocks[0].fabrics[0];
  const w = (x) => ({ poNo: 'P1', seq: 1, fabricId: 'F1', ...x });
  // Fabric QTY typed 2300 over two items that need 1000 each -> 1150 each
  assert.deepEqual(correctionWrites(sh(none), { field: 'fabricQty', value: 2300, reason: 'r' }), [
    w({ itemNo: '00010', values: { overrideField: 'fabricQty', overrideValue: 1150, reason: 'r' } }),
    w({ itemNo: '00020', values: { overrideField: 'fabricQty', overrideValue: 1150, reason: 'r' } })]);
  // an earlier correction on the second item is cleared first; Received typed 500 -> 250 each; the shares always add up to the typed number
  const earlier = { lines: [], fabrics: [fabNote({ itemNo: '00020', overrideField: 'received', overrideValue: 0, reason: 'old' })] };
  assert.deepEqual(correctionWrites(sh(earlier), { field: 'received', value: 500, reason: 'r' }), [
    w({ itemNo: '00020', values: { overrideField: null } }),
    w({ itemNo: '00010', values: { overrideField: 'received', overrideValue: 250, reason: 'r' } }),
    w({ itemNo: '00020', values: { overrideField: 'received', overrideValue: 250, reason: 'r' } })]);
  const odd = correctionWrites(sh(none), { field: 'fabricQty', value: 2001, reason: 'r' }).map((x) => x.values.overrideValue);
  assert.equal(odd[0] + odd[1], 2001);
  // clearing
  assert.deepEqual(correctionWrites(sh(earlier), null), [w({ itemNo: '00020', values: { overrideField: null } })]);
});

const sharedFabric = () => {          // ONE fabric (F1) linked to two colors; each color has its own PO item
  const o = miniOrder({ cutDay: [{ style_id: 's1', color_code: '001', day: '2026-11-20', cut_total: 900 }, { style_id: 's1', color_code: '002', day: '2026-11-20', cut_total: 400 }] });
  const st = o.styles[0];
  st.sap_lines.push({ po_no: 'P1', color_code: '002', color_label: '002-WHITE', qty: 500, delivery_date: '2026-12-08' });
  st.pos[0].po_items.push({ id: 'i2', item_no: '00020', country: 'UK', ihod: '2026-12-08', priority: null, po_item_qty: [{ color_code: '002', color_desc: 'White', size: 'M', qty: 500, price: 10 }] });
  st.color_links.push({ target_kind: 'po', sap_color_code: '002', target_ref: 'P1|002' }, { target_kind: 'fabric', sap_color_code: '002', target_ref: 'F1' });
  st.fabrics[0].required = 1500;
  return o;
};

test('the same fabric shared by two colors of one style is ONE row with the cumulative numbers (not one row per color)', () => {
  const b = sheet({ lines: [line(), line({ itemNo: '00020', orderQty: 500 })], orders: new Map([['30003525', sharedFabric()]]) }).blocks[0];
  assert.equal(b.fabrics.length, 1);
  const f = b.fabrics[0];
  assert.deepEqual([f.fabricQty, f.colorQty, f.cutQty], [1500, 1500, 1300]);
  assert.equal(f.received, 995);
  assert.deepEqual([b.total.fabricQty, b.total.colorQty, b.total.cutQty], [1500, 1500, 1300]);   // totals do not change
});

test('two fabric lines with the same material and description under one style merge into one row', () => {
  const o = sharedFabric();
  o.styles[0].fabrics.push({ ...o.styles[0].fabrics[0], id: 'F9', required: 300, fabric_receipts: [] });
  o.styles[0].color_links.push({ target_kind: 'fabric', sap_color_code: '001', target_ref: 'F9' });
  const b = sheet({ lines: [line(), line({ itemNo: '00020', orderQty: 500 })], orders: new Map([['30003525', o]]) }).blocks[0];
  assert.equal(b.fabrics.length, 1);
  assert.ok(b.fabrics[0].fabricQty > 1500);
});

test('a typed delivery range: from – to on the row; a single date has no "from", a bad range is ignored', () => {
  const at = (from, to) => { const o = miniOrder({ cutDay: [] }); Object.assign(o.styles[0].fabrics[0], { expected_from: from, expected_delivery: to });
    const { blocks } = buildWeekSheet({ lines: [line()], orders: new Map([['30003525', o]]), notes: none, period: '2026-12-07', mode: 'week', basis: 'proposed', asOf: null });
    return [blocks[0].fabrics[0].expectedFrom, blocks[0].fabrics[0].expected]; };
  assert.deepEqual(at('2026-12-10', '2026-12-15'), ['2026-12-10', '2026-12-15']);
  assert.deepEqual(at(null, '2026-12-15'), [null, '2026-12-15']);
  assert.deepEqual(at('2026-12-15', '2026-12-15'), ['2026-12-15', '2026-12-15'], 'same day: both boxes show it');
  assert.deepEqual(at('2026-12-20', '2026-12-15'), [null, '2026-12-15'], 'from after to is ignored');
});

test('a balance adjustment takes its qty off Deli. Bal (row and totals) without changing Fabric QTY or Received', () => {
  const b = sheet({ notes: { lines: [], fabrics: [fabNote({ balanceAdjust: 4 })] } }).blocks[0];
  const f = b.fabrics[0];
  assert.deepEqual([f.fabricQty, f.received, f.adjust, f.deliBal], [1000, 995, 4, 1]);
  assert.deepEqual([b.total.adjust, b.total.deliBal], [4, 1]);
  const neg = sheet({ notes: { lines: [], fabrics: [fabNote({ balanceAdjust: -10 })] } }).blocks[0].fabrics[0];
  assert.equal(neg.deliBal, 15, 'a negative adjustment adds to the balance');
});

test('adjustWrites shares a typed adjustment over the PO items behind the row by their Fabric QTY; null clears it', () => {
  const row = { parts: [
    { poNo: 'P1', itemNo: '00010', seq: 1, fabricId: 'F1', counted: true, app: { fabricQty: 300 }, adjust: 0 },
    { poNo: 'P1', itemNo: '00020', seq: 1, fabricId: 'F1', counted: true, app: { fabricQty: 100 }, adjust: 5 },
    { poNo: 'P1', itemNo: '00020', seq: 2, fabricId: 'F1', counted: false, app: { fabricQty: 0 }, adjust: 0 },
  ] };
  assert.deepEqual(adjustWrites(row, 49).map((w) => [w.itemNo, w.values.balanceAdjust]), [['00010', 36.75], ['00020', 12.25]]);
  assert.deepEqual(adjustWrites(row, null).map((w) => [w.itemNo, w.values.balanceAdjust]), [['00020', null]], 'only parts that hold one are cleared');
});

test('a style is "all OK" for the period only when every one of its lines is marked OK', () => {
  const two = { lines: [line(), line({ itemNo: '00020', destination: 'UK' })] };
  const note = (itemNo, styleOk) => ({ poNo: 'P1', itemNo, seq: 1, scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '', styleOk });
  assert.equal(sheet({ ...two, notes: { lines: [], fabrics: [] } }).blocks[0].allOk, false);
  assert.equal(sheet({ ...two, notes: { lines: [note('00010', true)], fabrics: [] } }).blocks[0].allOk, false, 'one line still open');
  assert.equal(sheet({ ...two, notes: { lines: [note('00010', true), note('00020', true)], fabrics: [] } }).blocks[0].allOk, true);
});

test('fabric rows: body fabrics by colour first, then trim fabrics, then pieces (Collar, Cuff, Placket, Neck, Bottom, others); a Cut Qty only on body rows', () => {
  const o = miniOrder();
  const st = o.styles[0];
  const add = (id, description, unit, required, code) => {
    st.fabrics.push({ id, material: `M${id}`, description, unit, required, excess: 0, leftover: 0, color_code: code, expected_delivery: null, fabric_receipts: [] });
    st.color_links.push({ target_kind: 'fabric', sap_color_code: code, target_ref: id });
  };
  add('T001', 'S/J (001 BLACK)', 'KG', 5, '001');
  add('BO', 'TIP (001 BLACK)BO', 'PC', 100, '001');
  add('PL', 'TIP (001 BLACK)PL', 'PC', 100, '001');
  add('CU', 'TIP (001 BLACK)CU', 'PC', 100, '001');
  add('NE', 'TIP (001 BLACK)NE', 'PC', 100, '001');
  add('CO', 'TIP (001 BLACK)CO', 'PC', 100, '001');
  const b = sheet({ orders: new Map([['30003525', o]]) }).blocks[0];
  const order = b.fabrics.map((r) => r.description.replace(/^.*\(/, '('));
  const body001 = b.fabrics.findIndex((r) => r.fabricId === st.fabrics[0].id), trim = b.fabrics.findIndex((r) => r.fabricId === 'T001');
  assert.ok(body001 === 0 && trim === 1, order.join(' | '));
  assert.deepEqual(b.fabrics.slice(trim + 1).map((r) => r.fabricId), ['CO', 'CU', 'PL', 'NE', 'BO'], order.join(' | '));
  assert.equal(b.fabrics[trim].cutQty, null);   // trim fabric: no Cut Qty box
  assert.equal(b.fabrics[trim].cutBal, null);
  assert.notEqual(b.fabrics[body001].cutQty, null);
});
