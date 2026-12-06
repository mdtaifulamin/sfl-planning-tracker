import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_TYPES, leadDaysFor } from '../src/lib/leadDays.js';

test('item types include Dress and Blazer (owner, 6 Dec 2026), Other stays last', () => {
  for (const t of ['Polo', 'Tee', 'Cap', 'Jacket', 'Trouser', 'Short Pant', 'Dress', 'Blazer', 'Sweat Shirt']) assert.ok(ITEM_TYPES.includes(t), t);
  assert.equal(ITEM_TYPES.at(-1), 'Other');
});

test('fabric lead days: Jacket, Trouser and Blazer 15, everything else 10', () => {
  assert.equal(leadDaysFor('Jacket'), 15);
  assert.equal(leadDaysFor('Trouser'), 15);
  assert.equal(leadDaysFor('Blazer'), 15);
  assert.equal(leadDaysFor('Dress'), 10);
  assert.equal(leadDaysFor('Sweat Shirt'), 10);
  assert.equal(leadDaysFor('Polo'), 10);
  assert.equal(leadDaysFor(null), 10);
});
