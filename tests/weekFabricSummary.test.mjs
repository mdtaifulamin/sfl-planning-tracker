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

test('collar + cuff + neck combined, and the biggest open balances (fabric and trims apart)', () => {
  const s = weekFabricSummary(sheet, { topN: 3 });
  assert.deepEqual([s.ribs.required, s.ribs.received, s.ribs.balance], [18500, 15000, 3500]);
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
