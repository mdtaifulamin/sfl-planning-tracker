import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLineSewing, colourSewTotal, weekMark, lineId, itemKey } from '../src/lib/sewingLines.js';

const row = (o = {}) => ({ styleId: 's1', colorCode: '001', poNo: '49', itemNo: '10', qty: 100, cut: 100, sew: 40, sewBalance: 63, status: 'short by 60', ihod: '2026-12-21', ...o });
const rows = () => [row(), row({ itemNo: '20', sew: 60, status: 'short by 40' }), row({ colorCode: '118', sew: 5 })];

test('without typed figures the automatic split stays, notes are only attached', () => {
  const out = applyLineSewing(rows(), [{ styleId: 's1', colorCode: '001', poNo: '49', itemNo: '10', sewInput: null, remarks1: 'x', remarks2: null, mark: 'ok' }]);
  assert.deepEqual(out.map((r) => r.sew), [40, 60, 5]);
  assert.equal(out[0].note.remarks1, 'x');
  assert.equal(out[0].sewManual, false);
});

test('typed figures replace the split for that colour only; blank lines count 0; balance and status follow', () => {
  const out = applyLineSewing(rows(), [{ styleId: 's1', colorCode: '001', poNo: '49', itemNo: '10', sewInput: 100 }], () => 3);
  assert.deepEqual(out.map((r) => r.sew), [100, 0, 5], 'other colour untouched');
  assert.equal(out[0].status, 'covered');
  assert.equal(out[1].status, 'short by 100');
  assert.equal(out[0].sewBalance, 103 - 100);
  assert.equal(colourSewTotal(out, 's1', '001'), 100);
});

test('a line that has not started cutting stays "not started"', () => {
  const out = applyLineSewing([row({ cut: 0 })], [{ styleId: 's1', colorCode: '001', poNo: '49', itemNo: '10', sewInput: 10 }]);
  assert.equal(out[0].status, 'not started');
});

test('week mark: from line marks when any, else the stored week mark', () => {
  const n = (itemNo, mark) => ({ styleId: 's1', colorCode: '001', poNo: '49', itemNo, mark });
  const mk = (notes) => applyLineSewing(rows(), notes);
  assert.equal(weekMark(mk([]), 's1', '001', '2026-12-21', 'ok'), 'ok', 'no line marks → stored week mark');
  assert.equal(weekMark(mk([n('10', 'ok'), n('20', 'ok')]), 's1', '001', '2026-12-21', null), 'ok');
  assert.equal(weekMark(mk([n('10', 'ok')]), 's1', '001', '2026-12-21', null), 'part');
  assert.equal(weekMark(mk([n('10', 'ok'), n('20', 'not')]), 's1', '001', '2026-12-21', null), 'not');
  assert.equal(weekMark(mk([n('10', 'ok')]), 's1', '001', '2026-12-28', null), null, 'another week');
});

test('lineId ignores a missing item number', () => assert.equal(lineId('s', '001', '49', null), 's|001|49|'));

test('a SAP-only PO has one line per delivery date: the date is the item part, so lines of one PO stay apart', () => {
  const a = row({ itemNo: null, ihod: '2026-12-21' }), b = row({ itemNo: null, ihod: '2026-12-28' });
  assert.equal(itemKey(a), '@2026-12-21');
  const out = applyLineSewing([a, b], [{ styleId: 's1', colorCode: '001', poNo: '49', itemNo: '@2026-12-21', sewInput: 30 }]);
  assert.deepEqual(out.map((r) => r.sew), [30, 0]);
});
