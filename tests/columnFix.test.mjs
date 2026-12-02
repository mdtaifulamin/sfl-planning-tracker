import test from 'node:test';
import assert from 'node:assert/strict';
import { missingColumns, applyColumnMap, guessHeader, mapSignature } from '../src/lib/columnFix.js';
import { parsePrices } from '../src/lib/parsePrices.js';

const price = (qtyHead) => [{ 'Sales Document': '30003378', 'Material Description': 'X', 'Customer Reference': 'P1', 'Sales Document Item': '10', [qtyHead]: '5', 'Net Price': '1,5', 'Delivery Date': '01.01.2027' }];

test('missingColumns names what the parser needs and the file lacks', () => {
  assert.deepEqual(missingColumns('price', price('Order Quantity (Schedule Line)')), []);
  assert.deepEqual(missingColumns('price', price('Schedule Qty')), ['Order Quantity (Schedule Line)']);
  assert.deepEqual(missingColumns('price', [{ ' Net Price ': 1 }]).includes('Net Price'), false, 'stray spaces are tolerated');
});

test('applyColumnMap lets the unchanged parser read a renamed column', () => {
  const rows = price('Schedule Qty');
  assert.throws(() => parsePrices(rows), /Missing column/);
  const fixed = applyColumnMap(rows, { 'Order Quantity (Schedule Line)': 'Schedule Qty' });
  assert.equal(parsePrices(fixed)[0].qty, 5);
  assert.equal(rows[0]['Order Quantity (Schedule Line)'], undefined, 'input untouched');
});

test('guessHeader suggests the most alike heading, or nothing', () => {
  const heads = ['Sales Document', 'Net Price', 'Schedule Qty', 'Delivery Date'];
  assert.equal(guessHeader('Order Quantity (Schedule Line)', heads), 'Schedule Qty');
  assert.equal(guessHeader('Excess Req', heads), '');
});

test('the same layout always gives the same signature, different kinds differ', () => {
  assert.equal(mapSignature('price', ['B ', 'a']), mapSignature('price', ['a', 'B']));
  assert.notEqual(mapSignature('price', ['a']), mapSignature('ship', ['a']));
});
