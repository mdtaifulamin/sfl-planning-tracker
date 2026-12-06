import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, monthOf, weekBasisDate } from '../src/lib/shipmentWeeks.js';
import { leadDaysFor, ITEM_TYPES } from '../src/lib/leadDays.js';

test('weekOf (default Monday start): Monday–Sunday all belong to that Monday', () => {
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

test('leadDaysFor: 15 for Jacket, Trouser (and Blazer), 10 for everything else', () => {
  assert.equal(leadDaysFor('Jacket'), 15);
  assert.equal(leadDaysFor('Trouser'), 15);
  for (const t of ['Polo', 'Tee', 'Cap', 'Short Pant', 'Other', undefined, null]) assert.equal(leadDaysFor(t), 10);
  assert.deepEqual(ITEM_TYPES, ['Polo', 'Tee', 'Cap', 'Jacket', 'Trouser', 'Short Pant', 'Dress', 'Blazer', 'Sweat Shirt', 'Tank Top', 'Other']);
});

test('weekOf with a chosen opening day: the week is named by its opening day', () => {
  // Saturday start (6): Sat 05 Dec – Fri 11 Dec 2026 is the week of 05 Dec
  assert.equal(weekOf('2026-12-05', 6), '2026-12-05');
  assert.equal(weekOf('2026-12-07', 6), '2026-12-05');
  assert.equal(weekOf('2026-12-11', 6), '2026-12-05');
  assert.equal(weekOf('2026-12-12', 6), '2026-12-12');
  // Sunday start (0)
  assert.equal(weekOf('2026-12-06', 0), '2026-12-06');
  assert.equal(weekOf('2026-12-12', 0), '2026-12-06');
  // Monday (1) is the default
  assert.equal(weekOf('2026-12-13', 1), weekOf('2026-12-13'));
  // a bad value falls back to Monday
  assert.equal(weekOf('2026-12-13', 9), '2026-12-07');
});

test('monthOf with a chosen opening day: a week counts in the month it opens in', () => {
  assert.equal(monthOf('2027-01-01', 6), '2026-12');   // Fri 01 Jan 2027 is in the week opening Sat 26 Dec 2026
  assert.equal(monthOf('2027-01-02', 6), '2027-01');
  assert.equal(monthOf('2027-01-01'), '2026-12');      // Monday start: week of Mon 28 Dec
});
