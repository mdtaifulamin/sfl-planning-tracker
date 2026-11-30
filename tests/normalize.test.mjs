import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeNumber, parseDeDate, toIsoDate, normalizeSo } from '../src/lib/normalize.js';

test('parseDeNumber reads German number format', () => {
  assert.equal(parseDeNumber('1.390'), 1390);
  assert.equal(parseDeNumber('140.685,25'), 140685.25);
  assert.equal(parseDeNumber('10,75'), 10.75);
  assert.equal(parseDeNumber(''), null);
  assert.equal(parseDeNumber(null), null);
  assert.equal(parseDeNumber(42), 42);
});

test('parseDeDate converts DD.MM.YYYY to ISO', () => {
  assert.equal(parseDeDate('05.01.2027'), '2027-01-05');
  assert.equal(parseDeDate('nonsense'), null);
});

test('toIsoDate handles Date, Excel serial and text', () => {
  assert.equal(toIsoDate(new Date(Date.UTC(2026, 11, 29))), '2026-12-29');
  assert.equal(toIsoDate(46385), '2026-12-29');
  assert.equal(toIsoDate('29.12.2026'), '2026-12-29');
  assert.equal(toIsoDate('2026-12-29'), '2026-12-29');
  assert.equal(toIsoDate(null), null);
});

test('normalizeSo strips leading zeros', () => {
  assert.equal(normalizeSo('0030003525'), '30003525');
  assert.equal(normalizeSo(30003525), '30003525');
  assert.equal(normalizeSo(3525.0), '3525');
});

import { normalizeSize } from '../src/lib/normalize.js';
test('normalizeSize maps number-style names to letter names', () => {
  assert.equal(normalizeSize('3XL'), 'XXXL');
  assert.equal(normalizeSize('2XL'), 'XXL');
  assert.equal(normalizeSize(' xxxl '), 'XXXL');
  assert.equal(normalizeSize('3XLA'), '3XLA');
  assert.equal(normalizeSize('4XL'), '4XL');
  assert.equal(normalizeSize('M'), 'M');
});

import { compareSizes } from '../src/lib/normalize.js';
test('compareSizes orders sizes the garment way', () => {
  assert.deepEqual(['XXL', 'S', '3XLA', 'XS', 'M', '4XL', 'SA', 'L', 'ZZ', 'XL', 'XXXL'].sort(compareSizes),
    ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '4XL', 'SA', '3XLA', 'ZZ']);
});
