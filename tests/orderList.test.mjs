import test from 'node:test';
import assert from 'node:assert/strict';
import { sortOrders, filterOrders, neighbours, shortStyles } from '../src/lib/orderList.js';

const orders = [
  { so_no: '30003430', buyer: 'HUGO BOSS', styles: 'ALLY-ME, BOSS W', total_qty: 153733, nearest_ihod: '2026-10-20', open_flags: 1131 },
  { so_no: '30003398', buyer: 'HUGO BOSS', styles: 'C-PARLEY 15APAC, DANSHORTS', total_qty: 461300, nearest_ihod: '2026-09-09', open_flags: 41 },
  { so_no: '30003538', buyer: 'HUGO BOSS', styles: 'C-PARRIS 80', total_qty: 26218, nearest_ihod: null, open_flags: 0 },
];
const so = (l) => l.map((o) => o.so_no);

test('default sort is by SO number, ascending', () => assert.deepEqual(so(sortOrders(orders)), ['30003398', '30003430', '30003538']));
test('descending reverses it', () => assert.deepEqual(so(sortOrders(orders, 'so', 'desc')), ['30003538', '30003430', '30003398']));
test('sort by nearest IHOD puts no-date last, and desc puts it first', () => {
  assert.deepEqual(so(sortOrders(orders, 'ihod')), ['30003398', '30003430', '30003538']);
  assert.deepEqual(so(sortOrders(orders, 'ihod', 'desc')), ['30003538', '30003430', '30003398']);
});
test('sort by total qty and flags is numeric', () => {
  assert.deepEqual(so(sortOrders(orders, 'total', 'desc')), ['30003398', '30003430', '30003538']);
  assert.deepEqual(so(sortOrders(orders, 'flags', 'desc')), ['30003430', '30003398', '30003538']);
});
test('sorting does not change the input', () => { const copy = so(orders); sortOrders(orders, 'total'); assert.deepEqual(so(orders), copy); });
test('filter matches SO number, style and several words', () => {
  assert.deepEqual(so(filterOrders(orders, '3538')), ['30003538']);
  assert.deepEqual(so(filterOrders(orders, 'danshorts parley')), ['30003398']);
  assert.equal(filterOrders(orders, '').length, 3);
  assert.equal(filterOrders(orders, 'nothing here').length, 0);
});
test('neighbours follow SO number order', () => {
  assert.deepEqual(neighbours(orders, '30003430'), { prev: '30003398', next: '30003538' });
  assert.deepEqual(neighbours(orders, '30003398'), { prev: null, next: '30003430' });
  assert.deepEqual(neighbours(orders, '30003538'), { prev: '30003430', next: null });
  assert.deepEqual(neighbours(orders, 'X'), { prev: null, next: null });
});
test('shortStyles hides the tail and counts it', () => {
  assert.deepEqual(shortStyles('A, B, C, D, E, F', 4), { shown: 'A, B, C, D', more: 2 });
  assert.deepEqual(shortStyles('A, B', 4), { shown: 'A, B', more: 0 });
  assert.deepEqual(shortStyles(null), { shown: '', more: 0 });
});
