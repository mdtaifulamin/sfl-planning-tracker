import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows, sum } from './helpers.mjs';
import { parseShipDates } from '../src/lib/parseShipDates.js';
import { parsePrices } from '../src/lib/parsePrices.js';
import { parseFabricBooking } from '../src/lib/parseFabricBooking.js';

test('parseShipDates reads SO-3525 ship-date file', () => {
  const ship = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
  assert.equal(ship.length, 304);
  assert.equal(sum(ship), 42698);
  assert.equal(sum(ship.filter((l) => l.poNo === '4901981183')), 104);
  assert.deepEqual(ship[0], {
    so: '30003525', styleName: 'PADDY PRO-9102', sapItem: '1', material: '2110014087032',
    colorLabel: '002-BLACK', colorCode: '002', size: 'S', poNo: '4901977291', qty: 186, deliveryDate: '2027-01-05',
  });
});

test('parsePrices reads SO-3525 price file', () => {
  const price = parsePrices(loadSheetRows('price.xlsx', 'Sheet1'));
  assert.equal(price.length, 295);
  assert.equal(price[0].netPrice, 12.65);
  assert.equal(price[0].poNo, '4901977291');
  assert.equal(price[0].deliveryDate, '2027-01-05');
});

test('parseFabricBooking reads SO-3525 booking', () => {
  const fab = parseFabricBooking(loadSheetRows('fabric.xlsx', 'Sheet1'));
  assert.equal(fab.length, 83);
  assert.equal(fab.filter((f) => f.colorCode === null).length, 3);
  const navy = fab.find((f) => f.material === '000000001500074373');
  assert.equal(navy.required, 543.589);
  assert.equal(navy.unit, 'KG');
  assert.equal(navy.colorCode, '402');
  assert.equal(fab[0].so, '30003525');
  assert.equal(fab[0].styleName, 'PADDY PRO-9102');
});

test('missing column is reported by name', () => {
  assert.throws(() => parseFabricBooking([{ SO: '1' }]), /Missing column: Style/);
  assert.throws(() => parseShipDates([{ Style: 'x' }]), /Missing column/);
  assert.throws(() => parsePrices([{ Plant: 'x' }]), /Missing column/);
});

test('SAP sizes are normalized (3XL -> XXXL)', () => {
  const ship = parseShipDates(loadSheetRows('ship.xlsx', 'Sheet1'));
  assert.ok(!ship.some((l) => l.size === '3XL'));
});
