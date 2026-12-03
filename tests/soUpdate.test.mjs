import test from 'node:test';
import assert from 'node:assert/strict';
import { diffFabrics } from '../src/lib/soUpdate.js';

const saved = [{ sap_name: 'A', fabrics: [{ material: 'M1', required: 100, dia: '30', description: 'SJ (001 BLACK)', unit: 'KG', color_code: '001' }] }, { sap_name: 'B', fabrics: [] }];
const row = (o) => ({ styleName: 'A', material: 'M1', required: 100, dia: '30', description: 'SJ (001 BLACK)', unit: 'KG', colorCode: '001', ...o });

test('same line is unchanged, new material and new style are added', () => {
  const d = diffFabrics(saved, [row({}), row({ material: 'M2' }), row({ styleName: 'B', material: 'M9' })]);
  assert.equal(d.same, 1); assert.equal(d.added.length, 2); assert.equal(d.changed.length, 0);
});
test('a changed required qty or colour code is reported with the fields', () => {
  const d = diffFabrics(saved, [row({ required: 120.5, colorCode: '100' })]);
  assert.deepEqual(d.changed[0].fields, ['required', 'color_code']);
});
test('saved lines missing from the new file are not reported or removed', () => {
  const d = diffFabrics(saved, []);
  assert.deepEqual([d.added.length, d.changed.length, d.same], [0, 0, 0]);
});
test('required compares as numbers (100 vs "100.0")', () => {
  assert.equal(diffFabrics(saved, [row({ required: 100.0 })]).same, 1);
});
