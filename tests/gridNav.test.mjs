import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveSelection, rangeOf, rangeText } from '../src/lib/gridNav.js';

const size = { rows: 4, cols: 5 };
const at = (r, c) => ({ ar: r, ac: c, r, c });

test('arrows move one cell and stop at the edges', () => {
  assert.deepEqual(moveSelection(at(1, 1), 'ArrowRight', {}, size), at(1, 2));
  assert.deepEqual(moveSelection(at(0, 0), 'ArrowUp', {}, size), at(0, 0));
  assert.deepEqual(moveSelection(at(3, 4), 'ArrowDown', {}, size), at(3, 4));
  assert.deepEqual(moveSelection(at(2, 0), 'ArrowLeft', {}, size), at(2, 0));
});
test('Shift+arrow extends from the anchor', () => {
  const s = moveSelection(moveSelection(at(1, 1), 'ArrowDown', { shift: true }, size), 'ArrowRight', { shift: true }, size);
  assert.deepEqual(s, { ar: 1, ac: 1, r: 2, c: 2 });
  assert.deepEqual(rangeOf(s), { r0: 1, r1: 2, c0: 1, c1: 2 });
  assert.deepEqual(moveSelection(s, 'ArrowLeft', {}, size), at(2, 1));
});
test('Tab goes right and wraps to the next row; Shift+Tab goes back', () => {
  assert.deepEqual(moveSelection(at(0, 4), 'Tab', {}, size), at(1, 0));
  assert.deepEqual(moveSelection(at(1, 0), 'Tab', { shift: true }, size), at(0, 4));
  assert.deepEqual(moveSelection(at(3, 4), 'Tab', {}, size), at(3, 4));
});
test('Enter goes down, Shift+Enter up', () => {
  assert.deepEqual(moveSelection(at(1, 2), 'Enter', {}, size), at(2, 2));
  assert.deepEqual(moveSelection(at(1, 2), 'Enter', { shift: true }, size), at(0, 2));
});
test('Home, End, Ctrl+Home, Ctrl+End, PageDown', () => {
  assert.deepEqual(moveSelection(at(2, 3), 'Home', {}, size), at(2, 0));
  assert.deepEqual(moveSelection(at(2, 3), 'End', {}, size), at(2, 4));
  assert.deepEqual(moveSelection(at(2, 3), 'Home', { ctrl: true }, size), at(0, 0));
  assert.deepEqual(moveSelection(at(1, 1), 'End', { ctrl: true }, size), at(3, 4));
  assert.deepEqual(moveSelection(at(0, 1), 'PageDown', {}, size), at(3, 1));
});
test('an unknown key leaves the selection alone (null)', () => assert.equal(moveSelection(at(1, 1), 'a', {}, size), null));
test('copy text is tab separated rows', () => {
  const cells = [['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']];
  assert.equal(rangeText(cells, { r0: 0, r1: 1, c0: 1, c1: 2 }), 'b\tc\ne\tf');
});
