import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchShipped, normStyle } from '../src/lib/shippedMatch.js';

const orders = [
  { so_no: '30003525', styles: [
    { id: 's1', sap_name: 'PADDY PRO', sap_lines: [{ po_no: 'P1' }], pos: [{ po_no: 'P1' }, { po_no: 'P2' }] },
    { id: 's2', sap_name: 'VEST 1190', sap_lines: [{ po_no: 'P3' }], pos: [] }] },
  { so_no: '30003398', styles: [{ id: 's3', sap_name: 'GOAL BODYMAP', sap_lines: [{ po_no: 'P9' }], pos: [] }] },
];
const row = (o) => ({ rowNo: 2, shipDate: '2026-12-01', poNo: '', soNo: '', fileStyle: '', shipped: 10, excess: 0, short: 0, ...o });
const idx = buildIndex(orders);

test('normStyle ignores case, spaces and punctuation', () => assert.equal(normStyle(' Paddy-Pro_1 '), 'paddypro1'));

test('index knows every PO of every style (SAP and PDF)', () => {
  assert.equal(idx.poMap.get('P2').styleName, 'PADDY PRO');
  assert.equal(idx.poMap.get('P3').soNo, '30003525');
  assert.equal(idx.poMap.get('P9').styleId, 's3');
});

test('PO match wins; a different style name in the file only raises a note', () => {
  const [a, b] = matchShipped([row({ poNo: 'P1', fileStyle: 'Paddy Pro' }), row({ poNo: 'P1', fileStyle: 'Something else' })], idx);
  assert.deepEqual([a.by, a.match.styleId, a.styleDiffers], ['po', 's1', false]);
  assert.deepEqual([b.by, b.match.styleId, b.styleDiffers], ['po', 's1', true]);
});

test('without a known PO: SO plus a similar style name', () => {
  const [a] = matchShipped([row({ poNo: 'NOPE', soNo: '30003525', fileStyle: 'vest' })], idx);
  assert.deepEqual([a.by, a.match.styleId], ['so+style', 's2']);
});

test('alias chosen by the planner is used, then exact style name', () => {
  const rows = matchShipped([row({ fileStyle: 'GB Goal' }), row({ fileStyle: 'goal bodymap' }), row({ fileStyle: 'unknown' })], idx, { [normStyle('GB Goal')]: 'GOAL BODYMAP' });
  assert.deepEqual(rows.map((r) => r.by), ['alias', 'style', null]);
  assert.equal(rows[0].match.styleId, 's3'); assert.equal(rows[1].match.styleId, 's3'); assert.equal(rows[2].match, null);
});

test('a PO that is not in the app and has no style stays unmatched', () => {
  const [a] = matchShipped([row({ poNo: 'ZZ' })], idx);
  assert.equal(a.match, null);
});

test('a row of an SO that is not in the app (other buyer) is foreign, not unmatched; SO in the app with an unknown style stays unmatched', () => {
  const [a, b, c] = matchShipped([
    row({ soNo: '30003292', fileStyle: 'MW0MW46844' }),
    row({ soNo: '30003525', fileStyle: 'ZZZ UNKNOWN' }),
    row({ soNo: '30003292', poNo: 'P9', fileStyle: 'x' }),
  ], idx);
  assert.deepEqual([a.match, a.by, a.foreign], [null, 'other', true]);
  assert.deepEqual([b.match, b.foreign], [null, false]);
  assert.equal(c.match.styleId, 's3', 'a PO of ours still matches even if the SO column says otherwise');
});
