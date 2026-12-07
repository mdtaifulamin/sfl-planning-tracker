import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchProgress, matchReceipts, groupUnmatched } from '../src/lib/dailyMatch.js';

const ctx = { orders: [
  { soNo: '30003525', soId: 'so1', styles: [{ id: 's1', sapName: 'PADDY PRO-9102' }, { id: 's2', sapName: 'PAULE X(4210' }],
    aliases: [], fabrics: [{ id: 'f1', styleId: 's1', material: '000000001500080821' }] },
] };
const rec = (o) => ({ source: 'embroidery', day: '2026-11-29', so: '30003525', soIsSuffix: false, colorCode: '001', part: '1', partName: null, orderQty: 1, values: { emb_in: 1, emb_out: 1 }, ...o });

test('style names match ignoring case, spaces and punctuation', () => {
  const r = matchProgress([rec({ styleName: 'Paddy Pro 9102' })], ctx);
  assert.equal(r.matched[0].styleId, 's1');
  assert.equal(r.matched[0].soId, 'so1');
});

test('unknown style is asked, not guessed', () => {
  const r = matchProgress([rec({ styleName: 'Paule X ' }), rec({ styleName: 'Paule X ', colorCode: '002' })], ctx);
  assert.equal(r.matched.length, 0);
  assert.deepEqual(r.unknownStyles, [{ source: 'embroidery', soNo: '30003525', soId: 'so1', alias: 'Paule X', styleOptions: ctx.orders[0].styles }]);
  const withAlias = { orders: [{ ...ctx.orders[0], aliases: [{ source: 'embroidery', alias: 'Paule X', styleId: 's2' }] }] };
  assert.equal(matchProgress([rec({ styleName: 'Paule X ' })], withAlias).matched[0].styleId, 's2');
});

test('rows of SOs not in the app are ignored and counted', () => {
  const r = matchProgress([rec({ so: '30009999', styleName: 'X' })], ctx);
  assert.equal(r.ignored, 1); assert.equal(r.matched.length, 0);
});

test('cutting SO suffix matches the one SO ending with it', () => {
  assert.equal(matchProgress([rec({ source: 'cutting', so: '3525', soIsSuffix: true, styleName: 'PADDY PRO-9102' })], ctx).matched[0].soId, 'so1');
});

test('ambiguous SO suffix is not matched', () => {
  const two = { orders: [ctx.orders[0], { ...ctx.orders[0], soNo: '30013525', soId: 'so2' }] };
  const r = matchProgress([rec({ source: 'cutting', so: '3525', soIsSuffix: true, styleName: 'PADDY PRO-9102' })], two);
  assert.equal(r.matched.length, 0); assert.equal(r.ignored, 1);
});

test('receipts match a fabric by SO + material ignoring leading zeros', () => {
  const r = matchReceipts([{ so: '30003525', styleName: 'PADDY PROX6736', material: '1500080821', qty: 150, postingDate: '2026-11-29', batch: 'b', movement: '101' },
    { so: '30003525', styleName: 'x', material: '999', qty: 1, postingDate: '2026-11-29', batch: 'b', movement: '101' }], ctx);
  assert.equal(r.matched.length, 1);
  assert.equal(r.matched[0].fabricId, 'f1');
  assert.equal(r.unmatchedMaterials, 1);
});

test('two styles of one SO with the same fabric material: a receipt goes to the style named in the report', () => {
  const two = { orders: [{ soNo: '30003398', soId: 'o', aliases: [],
    styles: [{ id: 'sP', sapName: 'PLPS DKR BLOCK' }, { id: 'sT', sapName: 'TSPS DKR BLOCK' }],
    fabrics: [{ id: 'fP', styleId: 'sP', material: '1500118419' }, { id: 'fT', styleId: 'sT', material: '1500118419' }] }] };
  const rec = (styleName) => ({ so: '30003398', styleName, material: '1500118419', qty: 10, postingDate: '2026-11-10', batch: 'b', movement: '101' });
  const r = matchReceipts([rec('TSPS DKR BLOCK'), rec('PLPS DKR BLOCK'), rec('SOMETHING ELSE'), rec('SOMETHING ELSE')], two);
  assert.deepEqual(r.matched.map((m) => m.fabricId), ['fT', 'fP']);
  assert.deepEqual(r.matched[0].siblingIds, ['fP']);
  // an unknown style name on a shared material is asked once (no more guessing the first style), and those receipts wait
  assert.deepEqual(r.unknownStyles.map((u) => [u.source, u.soNo, u.alias, u.styleOptions.map((x) => x.id)]), [['fabric', '30003398', 'SOMETHING ELSE', ['sP', 'sT']]]);
  assert.equal(r.waiting, 2);
  // once the planner has chosen, the answer (saved as an alias for fabric receipts) is used every time
  const remembered = { orders: [{ ...two.orders[0], aliases: [{ source: 'fabric', alias: 'SOMETHING ELSE', styleId: 'sT' }] }] };
  const r2 = matchReceipts([rec('SOMETHING ELSE')], remembered);
  assert.deepEqual([r2.matched.map((m) => m.fabricId), r2.unknownStyles.length], [['fT'], 0]);
});

test('a material only one style books needs no style name: the report style text is not asked about', () => {
  const one = { orders: [{ soNo: '30003398', soId: 'o', aliases: [], styles: [{ id: 'sP', sapName: 'PLPS DKR BLOCK' }], fabrics: [{ id: 'fP', styleId: 'sP', material: '1500118419' }] }] };
  const r = matchReceipts([{ so: '30003398', styleName: 'whatever', material: '1500118419', qty: 1, postingDate: '2026-11-10', batch: 'b', movement: '101' }], one);
  assert.deepEqual([r.matched.length, r.unknownStyles.length], [1, 0]);
});

test('receipts whose material is not booked are listed, grouped by SO + style + material', () => {
  const rec = (m, q) => ({ so: '30003525', styleName: 'S', material: m, description: `d${m}`, unit: 'KG', qty: q, postingDate: '2026-11-29', batch: 'b', movement: '101' });
  const r = matchReceipts([rec('999', 5), rec('999', 2.5), rec('888', 1), rec('1500080821', 9)], ctx);
  assert.equal(r.unmatched.length, 3);
  const g = groupUnmatched(r.unmatched);
  assert.deepEqual(g.map((x) => [x.material, x.lines, x.qty]), [['888', 1, 1], ['999', 2, 7.5]]);
});
