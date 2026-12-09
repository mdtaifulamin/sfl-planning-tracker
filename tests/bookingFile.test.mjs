import { test } from 'node:test';
import assert from 'node:assert/strict';
import { styleSummary, bookingRows, bookingGrid } from '../src/lib/bookingFile.js';

const L = (qty, date, price) => ({ qty, delivery_date: date, net_price: price });

test('per style: total qty, earliest ship date, the prices found (largest qty first)', () => {
  const s = styleSummary([{ name: 'CAP 1', lines: [L(100, '2027-02-23', 4.5), L(50, '2027-02-09', 4.8), L(300, '2027-03-01', 4.5)] }]);
  assert.deepEqual(s, [{ style: 'CAP 1', qty: 450, ship: '2027-02-09', prices: [4.5, 4.8] }]);
});

test('compared with the SO before the update: increased, decreased, new and removed styles get a remark', () => {
  const before = styleSummary([{ name: 'A', lines: [L(3966, '2027-02-23', 4.5)] }, { name: 'B', lines: [L(500, '2027-02-02', 5)] }, { name: 'C', lines: [L(10, '2027-02-02', 5)] }, { name: 'D', lines: [L(7, '2027-02-02', 5)] }]);
  const after = styleSummary([{ name: 'A', lines: [L(4966, '2027-02-23', 4.5)] }, { name: 'B', lines: [L(400, '2027-02-02', 5)] }, { name: 'C', lines: [L(10, '2027-02-02', 5)] }, { name: 'E', lines: [L(60, '2027-03-02', 6)] }]);
  const rows = bookingRows(before, after);
  assert.deepEqual(rows.map((r) => [r.style, r.qty, r.change, r.remark]), [
    ['A', 4966, 1000, '1,000 pcs increased (was 3,966)'],
    ['B', 400, -100, '100 pcs decreased (was 500)'],
    ['C', 10, 0, ''],
    ['D', 0, -7, 'Style removed (was 7 pcs)'],
    ['E', 60, 60, 'New style: 60 pcs'],
  ]);
  assert.deepEqual(bookingRows(null, after).map((r) => r.remark), ['', '', '', '']);   // a new SO: nothing to compare
});

test('the sheet: same columns as the booking file; Job No SO-3563; one total; price picked by the planner', () => {
  const rows = bookingRows(null, styleSummary([{ name: 'CAP 1', lines: [L(100, '2027-02-23', 4.5), L(50, '2027-02-09', 4.8)] }, { name: 'CARYL', lines: [L(20, '2027-02-02', 5.4)] }]));
  const g = bookingGrid(rows, { soNo: '30003563', factory: 'SFL-1', receiveDate: '2026-12-07', merchandiser: 'Mr. Arif', itemType: (s) => (s === 'CAP 1' ? 'Cap' : 'Tee'), price: (s) => (s === 'CAP 1' ? 4.8 : 5.4) });
  assert.equal(g.name, 'Booking-3563');
  assert.deepEqual(g.grid[1], ['Job No', 'Factory', 'Buyer', 'Style', 'Merchandiser', 'Gmt Type', 'Order receive date', 'Booking month', 'Solid / Yarn dyed', 'Gmt Qty ', 'Req. Fab', 'Ship dt', 'Price', 'Remarks']);
  assert.deepEqual(g.grid[2], ['SO-3563', 'SFL-1', 'Hugo Boss', 'CAP 1', 'Mr. Arif', 'Cap', '2026-12-07', '', '', 150, '', '2027-02-09', 4.8, '']);
  assert.deepEqual(g.grid[4], ['Total', '', '', '', '', '', '', '', '', 170, '', '', '', '']);
  assert.deepEqual(g.meta.map((m) => m.kind), ['title', 'header', 'line', 'line', 'total']);
});
