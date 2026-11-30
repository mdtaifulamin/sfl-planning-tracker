import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totalRequired, fabricOrderQty, requiredForShipment, weekStart, bucketByWeek } from '../src/lib/fabricCalc.js';

test('totalRequired = required + excess - leftover', () => {
  assert.equal(totalRequired({ required: 759.26, excess: 10, leftover: 5 }), 764.26);
  assert.equal(totalRequired({ required: 100, excess: null, leftover: undefined }), 100);
});

test('fabricOrderQty sums linked colors of one style', () => {
  const lines = [
    { styleName: 'A', colorCode: '002', qty: 1000 }, { styleName: 'A', colorCode: '002', qty: 1841 },
    { styleName: 'A', colorCode: '100', qty: 50 }, { styleName: 'B', colorCode: '002', qty: 9 },
  ];
  assert.equal(fabricOrderQty(['002'], lines, 'A'), 2841);
  assert.equal(fabricOrderQty(['002', '100'], lines, 'A'), 2891);
});

test('requiredForShipment splits total required by qty share', () => {
  assert.equal(requiredForShipment(1140, 2841, 759.26).toFixed(3), '304.666');
  assert.equal(requiredForShipment(10, 0, 50), 0);
});

test('weekStart is the Monday', () => {
  assert.equal(weekStart('2026-12-29'), '2026-12-28');
  assert.equal(weekStart('2027-01-04'), '2027-01-04');
  assert.equal(weekStart('2027-01-10'), '2027-01-04');
});

test('bucketByWeek groups and sorts', () => {
  assert.deepEqual(
    bucketByWeek([{ ihod: '2027-01-07', qty: 5 }, { ihod: '2027-01-05', qty: 3 }, { ihod: '2026-12-29', qty: 2 }]),
    [{ week: '2026-12-28', qty: 2 }, { week: '2027-01-04', qty: 8 }],
  );
});
