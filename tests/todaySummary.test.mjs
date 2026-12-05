import test from 'node:test';
import assert from 'node:assert/strict';
import { todaySummary } from '../src/lib/todaySummary.js';

const fab = (o) => ({ isTrim: false, unit: 'KG', description: 'SD PIQUE (001 BLACK)', fabricQty: 100, received: 100, adjust: 0, ...o });
const block = (o) => ({ soNo: '30003398', styleName: 'A', inApp: true, allOk: false, lines: [{ line: { poNo: 'P1', itemNo: '00010', soNo: '30003398', styleName: 'A' } }], total: { orderQty: 500 }, fabrics: [fab({})], ...o });
const sheet = { blocks: [
  block({ styleName: 'OK STYLE', allOk: true, total: { orderQty: 300 } }),
  block({ styleName: 'SHORT', total: { orderQty: 1000 }, fabrics: [fab({ fabricQty: 400, received: 150 }), fab({ isTrim: true, unit: 'PC', description: 'RIB (001)CO', fabricQty: 900, received: 100 })],
    lines: [{ line: { poNo: 'P2', itemNo: '00010', soNo: '30003398', styleName: 'SHORT' } }, { line: { poNo: 'P2', itemNo: '00020', soNo: '30003398', styleName: 'SHORT' } }] }),
  block({ styleName: 'QUIET', total: { orderQty: 200 } }),
  block({ soNo: '', styleName: 'NOT IN APP', inApp: false, fabrics: [], total: { orderQty: 50 } }),
] };
const risks = [{ l: { poNo: 'P2', itemNo: '00010', soNo: '30003398', styleName: 'SHORT' }, risk: { atRisk: true, details: ['Fabric open'] } },
  { l: { poNo: 'P2', itemNo: '00020', soNo: '30003398', styleName: 'SHORT' }, risk: { atRisk: false, details: [] } }];

test('the week at a glance: pieces, styles marked OK, lines at risk', () => {
  const t = todaySummary(sheet, risks);
  assert.deepEqual([t.pcs, t.styleCount, t.okCount, t.riskLines], [1550, 4, 1, 1]);
});

test('styles needing attention come first: at risk, then most fabric short; OK styles are listed apart', () => {
  const t = todaySummary(sheet, risks);
  assert.deepEqual(t.attention.map((s) => s.styleName), ['SHORT', 'QUIET', 'NOT IN APP']);
  const s = t.attention[0];
  assert.deepEqual([s.pcs, s.riskLines, s.short], [1000, 1, [{ unit: 'KG', qty: 250 }, { unit: 'PC', qty: 800 }]]);
  assert.deepEqual(s.why, ['Fabric open']);
  assert.deepEqual(t.ok.map((s) => s.styleName), ['OK STYLE']);
  assert.equal(t.attention[2].inApp, false);
});
