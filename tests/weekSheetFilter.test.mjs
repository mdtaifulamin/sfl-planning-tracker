import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterBlock, lineTexts, fabricTexts, LEFT_COLS } from '../src/browser/pages/weekSheet.js';

const lb = (po, qty = 100) => ({ line: { soNo: '3525', poNo: po, destination: 'UK', styleNo: '1', orderQty: qty }, note: { scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '' }, inApp: true });
const fab = (desc, unit = 'KG', extra = {}) => ({ description: desc, material: 'M', unit, fabricQty: 10, received: 5, deliBal: 5, colorQty: 100, cutQty: 0, cutBal: 100, consumption: 1, cuttingStatus: '', expected: null, itemType: 'Polo', parts: [], ...extra });
const block = () => ({ soNo: '3525', styleName: 'PADDY', lines: [lb('49A'), lb('49B', 250)], fabrics: [fab('JERSEY (001 BLACK)'), fab('RIB (001 BLACK)'), fab('COLLAR', 'PC')], total: { orderQty: 350 } });
const F = (col, f) => new Map([[col, { values: null, min: null, max: null, ...f }]]);

test('no filter: the very same block comes back', () => { const b = block(); assert.equal(filterBlock(b, new Map()), b); });

test('a left (line) filter narrows the lines only; every fabric row stays', () => {
  const b = filterBlock(block(), F(2, { values: new Set(['49B']) }));
  assert.deepEqual(b.lines.map((x) => x.line.poNo), ['49B']);
  assert.equal(b.fabrics.length, 3);
  assert.equal(b.total.orderQty, 350, 'totals stay the whole week');
});

test('a right (fabric) filter narrows the fabric rows only; every line stays', () => {
  const b = filterBlock(block(), F(11, { values: new Set(['PC']) }));
  assert.deepEqual(b.fabrics.map((r) => r.description), ['COLLAR']);
  assert.equal(b.lines.length, 2);
});

test('a number range works on a numeric column (Order qty from 200)', () => {
  const b = filterBlock(block(), F(5, { min: 200 }));
  assert.deepEqual(b.lines.map((x) => x.line.poNo), ['49B']);
});

test('a block with no match on the filtered side disappears; the style column filters the whole block', () => {
  assert.equal(filterBlock(block(), F(2, { values: new Set(['nothing']) })), null);
  assert.equal(filterBlock(block(), F(11, { values: new Set(['nothing']) })), null);
  assert.equal(filterBlock(block(), F(1, { values: new Set(['OTHER']) })), null);
  assert.ok(filterBlock(block(), F(1, { values: new Set(['PADDY']) })));
});

test('texts: lines use columns 0-10, fabric rows 11-23 (blank on the left)', () => {
  assert.equal(lineTexts(lb('49A'), { soNo: '3525', styleName: 'PADDY' })[2], '49A');
  const t = fabricTexts(fab('JERSEY (001 BLACK)'));
  assert.equal(t.length, 24);
  assert.equal(t[LEFT_COLS], 'KG');
  assert.equal(t[LEFT_COLS - 1], '');
});
