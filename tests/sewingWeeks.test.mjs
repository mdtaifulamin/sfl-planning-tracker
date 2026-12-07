import test from 'node:test';
import assert from 'node:assert/strict';
import { inputBalance, weeksOf, weekQty, weekLines, nextMark } from '../src/lib/sewingWeeks.js';

const rows = [
  { styleName: 'A', colorCode: '001', qty: 100, ihod: '2026-12-29' },   // Tue → Monday 28 Dec
  { styleName: 'A', colorCode: '001', qty: 50, ihod: '2026-12-31' },    // same week
  { styleName: 'A', colorCode: '001', qty: 70, ihod: '2027-01-04' },
  { styleName: 'A', colorCode: '002', qty: 30, ihod: '2027-01-04' },
  { styleName: 'B', colorCode: '001', qty: 9, ihod: null },
];
test('input balance is order qty with the 3% allowance minus input', () => {
  assert.equal(inputBalance(1000, 400, 3), 630);
  assert.equal(inputBalance(1000, 0), 1030);
  assert.equal(inputBalance(1000, 1100, 3), -70);
  assert.ok(Math.abs(inputBalance(2771, 0, 3) - 2854.13) < 0.001);
});
test('weeksOf lists each shipment Monday once, sorted, ignoring lines without a date', () => {
  assert.deepEqual(weeksOf(rows), ['2026-12-28', '2027-01-04']);
});
test('weekQty adds a colour\'s lines per week and only for that style and colour', () => {
  assert.deepEqual(weekQty(rows, 'A', '001'), { '2026-12-28': 150, '2027-01-04': 70 });
  assert.deepEqual(weekQty(rows, 'A', '002'), { '2027-01-04': 30 });
  assert.deepEqual(weekQty(rows, 'B', '001'), {});
});
test('nextMark cycles none → ok → not → none', () => {
  assert.equal(nextMark(null), 'ok'); assert.equal(nextMark('ok'), 'not'); assert.equal(nextMark('not'), null); assert.equal(nextMark(undefined), 'ok');
});

test('weekLines lists PO last 3 digits, country and qty per week; same PO + country is added up', () => {
  const r = [
    { styleName: 'A', colorCode: '001', poNo: '4901909269', country: 'USA', qty: 1000, ihod: '2026-12-21' },
    { styleName: 'A', colorCode: '001', poNo: '4901909269', country: 'Canada', qty: 300, ihod: '2026-12-21' },
    { styleName: 'A', colorCode: '001', poNo: '4901909269', country: 'Canada', qty: 50, ihod: '2026-12-22' },
    { styleName: 'A', colorCode: '001', poNo: '4901908111', country: null, qty: 7, ihod: '2026-12-21' },
    { styleName: 'A', colorCode: '002', poNo: '4901909269', country: 'USA', qty: 9, ihod: '2026-12-21' },
  ];
  assert.deepEqual(weekLines(r, 'A', '001'), { '2026-12-21': [
    { po: '4901908111', po3: '111', country: '', qty: 7 },
    { po: '4901909269', po3: '269', country: 'Canada', qty: 350 },
    { po: '4901909269', po3: '269', country: 'USA', qty: 1000 },
  ] });
  assert.deepEqual(weekLines(r, 'A', '003'), {});
});

import { fabricsForColor } from '../src/lib/sewingWeeks.js';
test('fabricsForColor: the fabrics then trims of one style + colour with required, received and balance; other colours left out', () => {
  const rows = [
    { styleName: 'A', group: '286', description: 'LABEL', unit: 'PC', totalReq: 50, received: 0, balance: 50 },
    { styleName: 'A', group: '286', description: 'POP (286)', unit: 'YD', totalReq: 120.4, received: 100, balance: 20.4 },
    { styleName: 'A', group: '404', description: 'POP (404)', unit: 'YD', totalReq: 80, received: 90, balance: 0 },
    { styleName: 'B', group: '286', description: 'TWILL (286)', unit: 'YD', totalReq: 10, received: 0, balance: 10 },
  ];
  assert.deepEqual(fabricsForColor(rows, 'A', '286'), [
    { description: 'POP (286)', unit: 'YD', required: 120.4, received: 100, balance: 20.4, isTrim: false },
    { description: 'LABEL', unit: 'PC', required: 50, received: 0, balance: 50, isTrim: true }]);
  assert.deepEqual(fabricsForColor(rows, 'A', '999'), []);
});
