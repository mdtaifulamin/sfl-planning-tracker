import test from 'node:test';
import assert from 'node:assert/strict';
import { readyToArchive, addMonths } from '../src/lib/readyToArchive.js';

test('addMonths clamps to the end of a shorter month', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-10-31', 1), '2026-11-30');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
});

test('not ready while any PO has no PDF, and the reason says how many', () => {
  const r = readyToArchive({ lastIhod: '2026-01-10', posWithoutPdf: 2, readyManual: false }, '2026-12-01');
  assert.equal(r.ready, false);
  assert.match(r.reason, /2 POs/);
});

test('not ready without ship dates', () => {
  const r = readyToArchive({ lastIhod: null, posWithoutPdf: 0, readyManual: false }, '2026-12-01');
  assert.equal(r.ready, false);
  assert.match(r.reason, /no ship dates/);
});

test('ready exactly one month after the last PDF ship date (boundary)', () => {
  const sub = { lastIhod: '2026-10-31', posWithoutPdf: 0, readyManual: false };
  assert.equal(readyToArchive(sub, '2026-11-29').ready, false);
  assert.equal(readyToArchive(sub, '2026-11-30').ready, true);
  assert.equal(readyToArchive(sub, '2026-11-29').readyOn, '2026-11-30');
});

test('admin can mark an SO ready by hand', () => {
  const r = readyToArchive({ lastIhod: '2026-12-20', posWithoutPdf: 1, readyManual: true }, '2026-12-01');
  assert.equal(r.ready, true);
  assert.match(r.reason, /marked ready by admin/);
});
