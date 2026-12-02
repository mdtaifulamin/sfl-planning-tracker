import test from 'node:test';
import assert from 'node:assert/strict';
import { isCommonItem } from '../src/lib/commonItems.js';

test('hangtag lines are common to every style', () => {
  assert.equal(isCommonItem('001 · HANGTAG LOOP (001 BLACK) 100%C 3MM'), true);
  assert.equal(isCommonItem('HANG TAG LOOP (001 BLACK)'), true);
  assert.equal(isCommonItem('hang-tag'), true);
});
test('real fabrics and other trims are not', () => {
  assert.equal(isCommonItem('SD PIQUE 200 D/M+S/F (404 SKY CAPTAIN)'), false);
  assert.equal(isCommonItem('SD LY SOL 60/2 Y/S+MER (404 S CAPTAIN)CO'), false);
  assert.equal(isCommonItem(null), false);
});
