import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.HTMLInputElement ??= class { get value() { return ''; } set value(v) {} };
const { friendlyDate } = await import('../src/browser/dateFormat.js');

test('dates read "05 Dec 2026"', () => {
  assert.equal(friendlyDate('2026-12-05'), '05 Dec 2026');
  assert.equal(friendlyDate('2027-01-31'), '31 Jan 2027');
  assert.equal(friendlyDate(''), '');
  assert.equal(friendlyDate('2026-13-01'), '');
  assert.equal(friendlyDate(null), '');
});
