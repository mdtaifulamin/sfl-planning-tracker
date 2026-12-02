import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEdit, applyLineEdits, groupLines, EDIT_FIELDS } from '../src/lib/lineEdits.js';

const lines = [
  { sap_item: '1', po_no: '49A', color_label: '069(AR 330-170)', color_code: null, delivery_date: '2026-12-22', net_price: 12.7, size: 'S', qty: 10 },
  { sap_item: '2', po_no: '49A', color_label: '069(AR 330-170)', color_code: null, delivery_date: '2026-12-22', net_price: 12.7, size: 'M', qty: 20 },
  { sap_item: '3', po_no: '49A', color_label: '001 BLACK', color_code: '001', delivery_date: '2026-12-22', net_price: 12.7, size: 'S', qty: 5 },
];
const edit = (field, value, extra = {}) => ({ style_id: 's', po_no: '49A', color_label: '069(AR 330-170)', field, value, reason: 'r', ...extra });

test('validateEdit accepts a 3-digit code, an ISO date, a price; rejects the rest', () => {
  assert.equal(validateEdit('color_code', '069'), null);
  assert.equal(validateEdit('color_code', '69'), null);          // padded later
  assert.ok(validateEdit('color_code', 'abc'));
  assert.equal(validateEdit('delivery_date', '2026-12-30'), null);
  assert.ok(validateEdit('delivery_date', '30/12/2026'));
  assert.equal(validateEdit('net_price', '12.65'), null);
  assert.ok(validateEdit('net_price', '-1'));
  assert.ok(validateEdit('net_price', ''));
  assert.ok(validateEdit('qty', '5'), 'only the three fields can be edited');
  assert.deepEqual(EDIT_FIELDS, ['color_code', 'delivery_date', 'net_price']);
});

test('applyLineEdits patches only the matching PO + colour group and remembers the original', () => {
  const out = applyLineEdits(lines, [edit('color_code', '69'), edit('net_price', '13')]);
  assert.equal(out[0].color_code, '069'); assert.equal(out[1].color_code, '069');
  assert.equal(out[0].net_price, 13);
  assert.equal(out[2].color_code, '001'); assert.equal(out[2].net_price, 12.7);
  assert.deepEqual(out[0]._raw, { color_code: null, net_price: 12.7 });
  assert.equal(out[2]._raw, undefined);
  assert.equal(lines[0].color_code, null, 'input untouched');
});

test('applyLineEdits ignores an edit with an invalid value and no edits returns the same rows', () => {
  assert.equal(applyLineEdits(lines, [edit('color_code', 'zzz')])[0].color_code, null);
  assert.equal(applyLineEdits(lines, []).length, 3);
});

test('groupLines gives one row per PO + colour with qty, and mixed dates/prices flagged', () => {
  const rows = applyLineEdits([...lines, { ...lines[1], sap_item: '9', delivery_date: '2026-12-29', size: 'L', qty: 7 }], []);
  const g = groupLines(rows, [edit('delivery_date', '2026-12-30', { color_label: '001 BLACK' })]);
  const a = g.find((x) => x.colorLabel.startsWith('069'));
  assert.equal(a.qty, 37); assert.equal(a.date, null); assert.equal(a.mixedDate, true); assert.equal(a.price, 12.7);
  const b = g.find((x) => x.colorLabel === '001 BLACK');
  assert.equal(b.qty, 5);
  assert.equal(b.edits.length, 1);
});
