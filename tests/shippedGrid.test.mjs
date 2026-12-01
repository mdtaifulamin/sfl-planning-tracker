import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shippedDayGrid, shippedExcelRows, monthsOf } from '../src/lib/shippedGrid.js';

const m = (o) => ({ shipDate: '2026-12-01', poNo: 'P1', soNo: '', fileStyle: '', shipped: 0, excess: 0, short: 0, match: { styleId: 's1', styleName: 'PADDY PRO', soNo: '30003525' }, by: 'po', styleDiffers: false, ...o });
const rows = [m({ shipped: 100 }), m({ shipDate: '2026-12-02', shipped: 50, excess: 5 }), m({ poNo: 'P2', shipped: 7, short: 2 }),
  m({ poNo: 'ZZ', fileStyle: 'Mystery', match: null, by: null, shipped: 9 }), m({ shipDate: '2027-01-03', shipped: 1 })];

test('months in the file, oldest first', () => assert.deepEqual(monthsOf(rows), ['2026-12', '2027-01']));

test('a month grid: every calendar day, style rows with PO rows under them, unmatched last', () => {
  const g = shippedDayGrid(rows, '2026-12', 'shipped');
  assert.equal(g.days.length, 31); assert.equal(g.days[0], '2026-12-01');
  assert.deepEqual(g.rows.map((r) => [r.level, r.label]), [['style', 'PADDY PRO'], ['po', 'P1'], ['po', 'P2'], ['style', 'Not matched'], ['po', 'ZZ']]);
  const style = g.rows[0];
  assert.deepEqual([style.byDay['2026-12-01'], style.byDay['2026-12-02'], style.total], [107, 50, 157]);
  assert.equal(g.rows[1].total, 150); assert.equal(g.rows[2].total, 7);
  assert.equal(g.total.total, 166); assert.equal(g.total.byDay['2026-12-01'], 116);
});

test('the metric picks shipped, excess or short', () => {
  assert.equal(shippedDayGrid(rows, '2026-12', 'excess').total.total, 5);
  assert.equal(shippedDayGrid(rows, '2026-12', 'short').total.total, 2);
});

test('Excel rows: heading, one row per grid row, totals last', () => {
  const x = shippedExcelRows(shippedDayGrid(rows, '2026-12', 'shipped'));
  assert.deepEqual(x[0].slice(0, 4), ['Style', 'PO', 1, 2]); assert.equal(x[0].at(-1), 'Total');
  assert.deepEqual(x[1].slice(0, 2), ['PADDY PRO', '']); assert.deepEqual(x[2].slice(0, 2), ['PADDY PRO', 'P1']);
  assert.equal(x.at(-1)[0], 'Total'); assert.equal(x.at(-1).at(-1), 166);
});
