import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSheetRows } from './helpers.mjs';
import { detectExcelKind } from '../src/lib/detectKind.js';

test('recognises each SO file by its headers', () => {
  assert.equal(detectExcelKind(loadSheetRows('ship.xlsx', 'Sheet1')), 'ship');
  assert.equal(detectExcelKind(loadSheetRows('price.xlsx', 'Sheet1')), 'price');
  assert.equal(detectExcelKind(loadSheetRows('fabric.xlsx', 'Sheet1')), 'fabric');
  assert.equal(detectExcelKind([{ Foo: 1 }]), null);
});
