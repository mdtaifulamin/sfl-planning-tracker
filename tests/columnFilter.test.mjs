import test from 'node:test';
import assert from 'node:assert/strict';
import { distinctValues, isNumeric, passes, rowVisible, BLANK, toNumber } from '../src/lib/columnFilter.js';

test('distinctValues counts, sorts text A→Z and puts blanks last', () => {
  const d = distinctValues(['Cap-1', '', 'Derrel', 'Cap-1', ' ']);
  assert.deepEqual(d, [{ key: 'Cap-1', count: 2 }, { key: 'Derrel', count: 1 }, { key: BLANK, count: 2 }]);
});
test('distinctValues sorts numbers numerically, with thousands commas', () => {
  assert.deepEqual(distinctValues(['1,005', '71', '7']).map((x) => x.key), ['7', '71', '1,005']);
});
test('isNumeric needs at least 80% numbers', () => {
  assert.equal(isNumeric(['1', '2,000', '', '3']), true);
  assert.equal(isNumeric(['4901932981', 'X', 'Y']), false);
  assert.equal(isNumeric([]), false);
});
test('passes: empty filter lets everything through', () => { assert.equal(passes('x', null), true); assert.equal(passes('x', { values: null, min: null, max: null }), true); });
test('passes: ticked values, including blanks', () => {
  const f = { values: new Set(['Cap-1', BLANK]), min: null, max: null };
  assert.equal(passes('Cap-1', f), true); assert.equal(passes('', f), true); assert.equal(passes('Derrel', f), false);
});
test('passes: min / max on numbers; text fails a number range', () => {
  const f = { values: null, min: 50, max: 1000 };
  assert.equal(passes('1,005', f), false); assert.equal(passes('71', f), true); assert.equal(passes('7', f), false); assert.equal(passes('abc', f), false);
  assert.equal(passes('71', { values: null, min: 71, max: null }), true);
});
test('rowVisible needs every column filter to pass', () => {
  const filters = new Map([[0, { values: new Set(['A']), min: null, max: null }], [1, { values: null, min: 10, max: null }]]);
  assert.equal(rowVisible(['A', '12'], filters), true);
  assert.equal(rowVisible(['A', '5'], filters), false);
  assert.equal(rowVisible(['B', '12'], filters), false);
  assert.equal(rowVisible([], new Map()), true);
});
test('toNumber', () => { assert.equal(toNumber(' 1,234.5 '), 1234.5); assert.equal(toNumber(''), null); assert.equal(toNumber('x'), null); });
