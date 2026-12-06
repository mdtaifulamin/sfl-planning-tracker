import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixSoNumbers, unknownSoPos } from '../src/lib/soFix.js';

const line = (soNo, poNo) => ({ soNo, poNo, itemNo: '00010', seq: 1, orderQty: 10 });

test('a line whose SO is unknown but whose PO belongs to another SO in the app gets that SO, and remembers the file SO', () => {
  const lines = [line('30003522', '4901986248'), line('30003522', '4901986249'), line('30003398', 'P1'), line('30009999', 'NOWHERE')];
  const known = new Set(['30003552', '30003398']);
  assert.deepEqual(unknownSoPos(lines, known), ['4901986248', '4901986249', 'NOWHERE']);
  const poToSo = new Map([['4901986248', '30003552'], ['4901986249', '30003552']]);
  const { lines: out, fixes } = fixSoNumbers(lines, known, poToSo);
  assert.deepEqual(out.map((l) => [l.soNo, l.fileSoNo ?? null]), [['30003552', '30003522'], ['30003552', '30003522'], ['30003398', null], ['30009999', null]]);
  assert.deepEqual(fixes, [{ fileSoNo: '30003522', soNo: '30003552', poNos: ['4901986248', '4901986249'] }]);
  assert.equal(lines[0].soNo, '30003522', 'the original lines are not changed');
});

test('a known SO is never rewritten, even if its PO also appears under another SO', () => {
  const lines = [line('30003398', 'P1')];
  const { lines: out, fixes } = fixSoNumbers(lines, new Set(['30003398', '30003552']), new Map([['P1', '30003552']]));
  assert.equal(out[0].soNo, '30003398');
  assert.deepEqual(fixes, []);
});
