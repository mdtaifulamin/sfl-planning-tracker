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

test('fabric booking without a Grey Material column (SO-3538 layout) is still recognised and parsed', async () => {
  const { detectExcelKind } = await import('../src/lib/detectKind.js');
  const { parseFabricBooking } = await import('../src/lib/parseFabricBooking.js');
  const rows = [{ SO: '0030003538', 'SO Item': '1', Style: 'C-PARRIS 80', Material: '000000001500095351',
    'Material Description': 'SD PIQUE 200 F/S+D/M (001 BLACK)', Dia: '175', UN: 'KG',
    'Required Qty': 857.164, 'Excess Req': 0, 'Total Req Qty': 857.164 }];
  assert.equal(detectExcelKind(rows), 'fabric');
  const [f] = parseFabricBooking(rows);
  assert.equal(f.greyMaterial, '');
  assert.equal(f.colorCode, '001');
  assert.equal(f.required, 857.164);
});
