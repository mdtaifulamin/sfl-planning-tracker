import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffPlans } from '../src/lib/shipmentDiff.js';

const line = (o = {}) => ({ poNo: '4901977294', itemNo: '00010', seq: 1, orderQty: 100, actualIhod: '2026-12-08', proposedIhod: '2026-12-08', exfactoryDate: null, ...o });

test('moved Proposed IHOD is one change with old and new value', () => {
  const ch = diffPlans([line()], [line({ proposedIhod: '2027-01-04' })]);
  assert.deepEqual(ch, [{ poNo: '4901977294', itemNo: '00010', seq: 1, field: 'proposedIhod', oldValue: '2026-12-08', newValue: '2027-01-04' }]);
});

test('changed qty, actual IHOD and ex-factory date are reported', () => {
  const ch = diffPlans([line()], [line({ orderQty: 90, actualIhod: '2026-12-15', exfactoryDate: '2026-12-03' })]);
  assert.deepEqual(ch.map((c) => [c.field, c.oldValue, c.newValue]),
    [['actualIhod', '2026-12-08', '2026-12-15'], ['exfactoryDate', '', '2026-12-03'], ['orderQty', '100', '90']]);
});

test('new line is added, dropped line is removed, split shipments match by seq', () => {
  const prev = [line(), line({ seq: 2, orderQty: 153 })];
  const next = [line(), line({ poNo: '4901999999', itemNo: '00020' })];
  const ch = diffPlans(prev, next);
  assert.deepEqual(ch.map((c) => [c.poNo, c.itemNo, c.seq, c.field]), [['4901999999', '00020', 1, 'added'], ['4901977294', '00010', 2, 'removed']]);
});

test('identical files and the very first upload report nothing', () => {
  assert.deepEqual(diffPlans([line()], [line()]), []);
  assert.deepEqual(diffPlans([], [line(), line({ seq: 2 })]), []);
});
