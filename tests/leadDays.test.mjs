import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_TYPES, DEFAULT_ITEMS, leadDaysFor, cleanItems } from '../src/lib/leadDays.js';

test('item types include Dress, Blazer, Sweat Shirt and Tank Top (owner, 6 Dec 2026), Other stays last', () => {
  for (const t of ['Polo', 'Tee', 'Cap', 'Jacket', 'Trouser', 'Short Pant', 'Dress', 'Blazer', 'Sweat Shirt', 'Tank Top']) assert.ok(ITEM_TYPES.includes(t), t);
  assert.equal(ITEM_TYPES.at(-1), 'Other');
  assert.deepEqual(ITEM_TYPES, DEFAULT_ITEMS.map((i) => i.name));
});

test('fabric lead days: Jacket, Trouser and Blazer 15, everything else 10', () => {
  assert.equal(leadDaysFor('Jacket'), 15);
  assert.equal(leadDaysFor('Trouser'), 15);
  assert.equal(leadDaysFor('Blazer'), 15);
  assert.equal(leadDaysFor('Dress'), 10);
  assert.equal(leadDaysFor('Sweat Shirt'), 10);
  assert.equal(leadDaysFor('Tank Top'), 10);
  assert.equal(leadDaysFor(null), 10);
});

test('an admin list of items: its own lead days; an item not in it gets 10', () => {
  const items = [{ name: 'Polo', leadDays: 12 }, { name: 'Coat', leadDays: 20 }];
  assert.equal(leadDaysFor('Coat', items), 20);
  assert.equal(leadDaysFor('Polo', items), 12);
  assert.equal(leadDaysFor('Jacket', items), 10);
});

test('cleanItems: trims names, drops blanks and repeats, lead days 1–90 (else 10), Other kept last', () => {
  const out = cleanItems([{ name: ' Coat ', leadDays: '20' }, { name: '' , leadDays: 5 }, { name: 'coat', leadDays: 3 }, { name: 'Other', leadDays: 10 }, { name: 'Vest', leadDays: 0 }]);
  assert.deepEqual(out, [{ name: 'Coat', leadDays: 20 }, { name: 'Vest', leadDays: 10 }, { name: 'Other', leadDays: 10 }]);
  assert.deepEqual(cleanItems([{ name: 'Coat', leadDays: 20 }]).at(-1), { name: 'Other', leadDays: 10 }, 'Other is always there');
  assert.deepEqual(cleanItems(null), DEFAULT_ITEMS);
  assert.deepEqual(cleanItems([]), DEFAULT_ITEMS);
});
