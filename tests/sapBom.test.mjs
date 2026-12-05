import test from 'node:test';
import assert from 'node:assert/strict';
import { isSapBom, parseSapBom, consumptionKey, consumptionMap } from '../src/lib/sapBom.js';
import { classifySheets } from '../src/lib/classifyFile.js';

const HEAD = ['Material', 'Material Description', 'Plnt', 'BOM', 'Created', 'Created by', 'UoM', 'Base quantity', 'UoM', 'BOMcat', 'UoM', 'Quantity', 'UoM', 'Component', 'Material description', 'Item', 'Valid From', 'Chngd On', 'Changed By', 'Chngd On', 'Changed By', 'AltBOM'];
const row = (style, comp, desc, qty, unit, base = 12) => ['2110012558', style, '8120', '04595664', null, 'SFMMT17', 'PC', base, 'PC', 'M', 'PC', qty, unit, comp, desc, '0290', null, null, '', null, '', '1'];
const grid = [HEAD,
  row('DERESO222', '1500082725', 'SD PIQUE 185 SING (001 BLACK)', 3.243, 'KG'),
  row('DERESO222', '1500104152', 'YD LY JACQ 60/2+70D LY Y/S (001 BLACK)CO', 12, 'PC'),
  row('DERESO222', '1500104152', 'YD LY JACQ 60/2+70D LY Y/S (001 BLACK)CO', 12, 'PC'),     // same component twice in one BOM: added up
  row(' C-TAUT 01 ', '000001500100292', 'SD INTERLOCK 220 F-D/M (001 BLACK)', 1.6, 'KG', 6), // base 6 pcs -> per dozen x2
  row('', '1500000001', 'no style', 1, 'KG'),
  row('C-TAUT 01', '', 'no component', 1, 'KG'),
];

test('recognises the SAP BOM export, also from the Upload box', () => {
  assert.equal(isSapBom(grid), true);
  assert.equal(isSapBom([['Material', 'Quantity']]), false);
  assert.deepEqual(classifySheets({ rows: { Sheet1: [] }, grids: { Sheet1: grid } }), { kind: 'sap_bom', label: 'SAP BOM (consumption)', dest: 'consumption' });
});

test('reads consumption per dozen per style + component', () => {
  const { rows, styles, skipped } = parseSapBom(grid);
  assert.deepEqual(styles, ['C-TAUT 01', 'DERESO222']);
  assert.equal(skipped, 2);
  const by = Object.fromEntries(rows.map((r) => [`${r.styleName}|${r.material}`, r]));
  assert.deepEqual(by['DERESO222|1500082725'], { styleName: 'DERESO222', material: '1500082725', description: 'SD PIQUE 185 SING (001 BLACK)', unit: 'KG', qtyPerDozen: 3.243 });
  assert.equal(by['DERESO222|1500104152'].qtyPerDozen, 24);
  assert.equal(by['C-TAUT 01|1500100292'].qtyPerDozen, 3.2, 'leading zeros dropped, base 6 pcs scaled to a dozen');
});

test('lookup key ignores case, spaces and leading zeros', () => {
  assert.equal(consumptionKey(' c-taut 01', '000000001500100292'), 'C-TAUT 01|1500100292');
  const m = consumptionMap([{ style_name: 'C-TAUT 01', material: '1500100292', unit: 'KG', qty_per_dozen: '3.2' }]);
  assert.deepEqual(m.get(consumptionKey('C-Taut 01', '000000001500100292')), { qtyPerDozen: 3.2, unit: 'KG' });
});
