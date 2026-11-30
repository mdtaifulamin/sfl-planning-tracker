import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillOrder, allocate } from '../src/lib/allocate.js';

const L = (poNo, itemNo, country, ihod, qty, priority = null) => ({ poNo, itemNo, country, ihod, qty, priority, fromSap: false });

test('priority 1 beats an earlier IHOD', () => {
  const out = fillOrder([L('P1', '00010', 'UK', '2026-12-29', 10), L('P2', '00010', 'USA', '2027-01-05', 10, 1)], 'Germany');
  assert.deepEqual(out.map((l) => l.poNo), ['P2', 'P1']);
});

test('same IHOD: last country goes last; ties by PO then item', () => {
  const out = fillOrder([
    L('P2', '00010', 'Germany', '2027-01-05', 1), L('P2', '00030', 'UK', '2027-01-05', 1),
    L('P1', '00020', 'Canada', '2027-01-05', 1), L('P1', '00010', 'USA', '2026-12-29', 1), L('P2', '00020', 'USA', '2027-01-05', 1),
  ], 'Germany');
  assert.deepEqual(out.map((l) => `${l.poNo}/${l.itemNo}`), ['P1/00010', 'P1/00020', 'P2/00020', 'P2/00030', 'P2/00010']);
});

test('lines without priority come after prioritised ones; lower number first', () => {
  const out = fillOrder([L('A', '1', 'UK', '2026-12-01', 1), L('B', '1', 'UK', '2027-01-01', 1, 2), L('C', '1', 'UK', '2027-02-01', 1, 1)], null);
  assert.deepEqual(out.map((l) => l.poNo), ['C', 'B', 'A']);
});

test('allocate fills in order and reports shorts', () => {
  assert.deepEqual(allocate(70, [L('A', '1', 'UK', 'd', 50), L('B', '1', 'UK', 'd', 50)]).map((l) => [l.allocated, l.short]), [[50, 0], [20, 30]]);
  assert.deepEqual(allocate(0, [L('A', '1', 'UK', 'd', 50)]).map((l) => [l.allocated, l.short]), [[0, 50]]);
});

test('surplus stays on the last line', () => {
  assert.deepEqual(allocate(110, [L('A', '1', 'UK', 'd', 50), L('B', '1', 'UK', 'd', 50)]).map((l) => [l.allocated, l.short]), [[50, 0], [60, 0]]);
  assert.deepEqual(allocate(5, []), []);
});
