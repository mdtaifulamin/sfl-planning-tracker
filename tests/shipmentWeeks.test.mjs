import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, monthOf, weekBasisDate } from '../src/lib/shipmentWeeks.js';
import { leadDaysFor, ITEM_TYPES } from '../src/lib/leadDays.js';

test('weekOf: Mon-Thu belong to that Monday, Fri-Sun to the Monday before', () => {
  assert.equal(weekOf('2026-12-07'), '2026-12-07');   // Monday
  assert.equal(weekOf('2026-12-10'), '2026-12-07');   // Thursday
  assert.equal(weekOf('2026-12-11'), '2026-12-07');   // Friday
  assert.equal(weekOf('2026-12-13'), '2026-12-07');   // Sunday
  assert.equal(weekOf('2026-12-14'), '2026-12-14');   // next Monday
});

test('weekOf: empty date gives null', () => {
  assert.equal(weekOf(null), null);
  assert.equal(weekOf(''), null);
});

test('monthOf is the month of the shipment Monday', () => {
  assert.equal(monthOf('2027-01-01'), '2026-12');     // Friday -> Monday 28 Dec
  assert.equal(monthOf('2026-12-31'), '2026-12');     // Thursday -> Monday 28 Dec
  assert.equal(monthOf('2027-01-04'), '2027-01');
  assert.equal(monthOf(null), null);
});

test('weekBasisDate: proposed falls back to actual, both empty gives null', () => {
  assert.equal(weekBasisDate({ proposedIhod: '2026-12-07', actualIhod: '2026-12-01' }, 'proposed'), '2026-12-07');
  assert.equal(weekBasisDate({ proposedIhod: null, actualIhod: '2026-12-29' }, 'proposed'), '2026-12-29');
  assert.equal(weekBasisDate({ proposedIhod: null, actualIhod: null }, 'proposed'), null);
  assert.equal(weekBasisDate({ proposedIhod: '2026-12-07', actualIhod: '2026-12-01' }, 'actual'), '2026-12-01');
  assert.equal(weekBasisDate({ proposedIhod: '2026-12-07', exfactoryDate: '2026-12-03' }, 'exfactory'), '2026-12-03');
  assert.equal(weekBasisDate({ proposedIhod: '2026-12-07', exfactoryDate: null }, 'exfactory'), '2026-12-07');
});

test('leadDaysFor: 15 for Jacket and Trouser, 10 for everything else', () => {
  assert.equal(leadDaysFor('Jacket'), 15);
  assert.equal(leadDaysFor('Trouser'), 15);
  for (const t of ['Polo', 'Tee', 'Cap', 'Short Pant', 'Other', undefined, null]) assert.equal(leadDaysFor(t), 10);
  assert.deepEqual(ITEM_TYPES, ['Polo', 'Tee', 'Cap', 'Jacket', 'Trouser', 'Short Pant', 'Other']);
});
