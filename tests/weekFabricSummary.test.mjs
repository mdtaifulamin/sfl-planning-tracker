import test from 'node:test';
import assert from 'node:assert/strict';
import { weekFabricSummary } from '../src/lib/weekFabricSummary.js';

const f = (o) => ({ isTrim: false, unit: 'KG', material: 'M1', description: 'SD L/PIQUE 180 (001 BLACK)', fabricQty: 100, received: 60, deliBal: 40, ...o });
const sheet = { blocks: [
  { soNo: '30003398', styleName: 'C-PARRIS 01', fabrics: [
    f({}), f({ material: 'M2', fabricQty: 50, received: 55, deliBal: -5 }),
    f({ isTrim: true, unit: 'PC', material: 'T1', description: 'YD LY JACQ (001 BLACK)CO', fabricQty: 6000, received: 6000, deliBal: 0 }),
    f({ isTrim: true, unit: 'PC', material: 'T2', description: 'YD LY TIP (001 BLACK)CU', fabricQty: 12000, received: 9000, deliBal: 3000 }),
  ] },
  { soNo: '30003421', styleName: 'PADDY', fabrics: [
    f({ fabricQty: 300, received: 100, deliBal: 200 }),
    f({ isTrim: true, unit: 'PC', material: 'T3', description: 'RIB (100 WHITE)NE', fabricQty: 500, received: 0, deliBal: 500 }),
    f({ isTrim: true, unit: 'PC', material: 'T4', description: 'BUTTON 18L', fabricQty: 900, received: 100, deliBal: 800 }),
  ] },
] };

test('main fabric and each trim part get required, received and the balance still to receive', () => {
  const s = weekFabricSummary(sheet);
  const main = s.groups.find((g) => g.key === 'main');
  assert.deepEqual([main.unit, main.required, main.received, main.balance, main.openRows, main.openStyles], ['KG', 450, 215, 240, 2, 2],
    'an over-received fabric (-5) does not reduce another fabric\'s balance');
  const collar = s.groups.find((g) => g.key === 'Collar'), cuff = s.groups.find((g) => g.key === 'Cuff'), neck = s.groups.find((g) => g.key === 'Neck');
  assert.deepEqual([collar.balance, cuff.balance, neck.balance], [0, 3000, 500]);
  assert.equal(cuff.unit, 'PC');
  assert.equal(s.groups.find((g) => g.key === 'other').balance, 800);
  assert.deepEqual(s.groups.map((g) => g.key), ['main', 'Collar', 'Cuff', 'Neck', 'other']);
});

test('collar + neck combined (cuff on its own), and the biggest open balances (fabric and trims apart)', () => {
  const s = weekFabricSummary(sheet, { topN: 3 });
  assert.deepEqual([s.ribs.required, s.ribs.received, s.ribs.balance], [6500, 6000, 500], 'collar 6000/6000 + neck 500/0; the cuff is not in it');
  assert.deepEqual(s.topTrims.map((t) => [t.styleName, t.part, t.balance]), [['C-PARRIS 01', 'Cuff', 3000], ['PADDY', '', 800], ['PADDY', 'Neck', 500]]);
  assert.deepEqual(s.topFabric.map((t) => [t.styleName, t.balance]), [['PADDY', 200], ['C-PARRIS 01', 40]], 'kg and pieces are ranked apart');
});

test('empty week', () => {
  const s = weekFabricSummary({ blocks: [] });
  assert.deepEqual(s.groups, []);
  assert.equal(s.ribs.balance, 0);
});

test('a typed balance adjustment lowers what is still to get', () => {
  const s = weekFabricSummary({ blocks: [{ soNo: '1', styleName: 'A', fabrics: [f({ fabricQty: 100, received: 60, adjust: 30 })] }] });
  assert.equal(s.groups[0].balance, 10);
});

test('different units are never added together: kg and yd main fabric get their own groups and lists', () => {
  const s = weekFabricSummary({ blocks: [{ soNo: '1', styleName: 'CAP 1', fabrics: [
    f({ unit: 'KG', fabricQty: 100, received: 40 }), f({ unit: 'YD', material: 'Y1', description: 'TWILL (100 WHITE)', fabricQty: 500, received: 47 }),
    f({ unit: 'KG', material: 'M3', fabricQty: 10, received: 10 }),
  ] }] });
  const kg = s.groups.find((g) => g.key === 'main' && g.unit === 'KG'), yd = s.groups.find((g) => g.key === 'main' && g.unit === 'YD');
  assert.deepEqual([kg.label, kg.balance, kg.required], ['Main fabric', 60, 110]);
  assert.deepEqual([yd.label, yd.balance, yd.required], ['Main fabric', 453, 500]);
  assert.deepEqual(s.topFabric.map((t) => [t.unit, t.balance]), [['KG', 60]], 'the kg list');
  assert.deepEqual(s.topFabricOther.map((t) => [t.unit, t.balance]), [['YD', 453]], 'other units have their own list');
});

test('a balance under half a unit is not counted as short (no "0 PC · 1 style short")', () => {
  const s = weekFabricSummary({ blocks: [{ soNo: '1', styleName: 'A', fabrics: [f({ isTrim: true, unit: 'PC', description: 'X (001)PL', fabricQty: 100, received: 99.7 })] }] });
  const g = s.groups[0];
  assert.deepEqual([g.balance, g.openRows, g.openStyles], [0, 0, 0]);
  assert.deepEqual(s.topTrims, []);
});
