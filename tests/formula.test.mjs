import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFormula, evaluateFormula, formulaNames, checkFormula } from '../src/lib/formula.js';

const vars = { 'Order qty': 1000, Balance: 250, 'Price/pcs': 10.5, Remark: 'x', Zero: 0 };
const look = (name) => { const k = Object.keys(vars).find((x) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === name.toLowerCase().replace(/[^a-z0-9]/g, '')); if (k === undefined) throw new Error(`Unknown column ${name}`); return vars[k]; };
const ev = (src) => evaluateFormula(parseFormula(src), look);

test('arithmetic with precedence, brackets and unary minus', () => {
  assert.equal(ev('=1+2*3'), 7); assert.equal(ev('=(1+2)*3'), 9); assert.equal(ev('=-4+10/4'), -1.5); assert.equal(ev('= 2 * -3'), -6);
});
test('column names in [brackets] or as bare words', () => {
  assert.equal(ev('=[Balance]*[Price/pcs]'), 2625); assert.equal(ev('=balance/orderqty'), 0.25); assert.equal(ev('=[Order qty]-Balance'), 750);
});
test('functions SUM IF MIN MAX ROUND ABS AVERAGE', () => {
  assert.equal(ev('=SUM(1,2,[Balance])'), 253); assert.equal(ev('=IF([Balance]>100,1,0)'), 1); assert.equal(ev('=IF(balance<=100,"low","ok")'), 'ok');
  assert.equal(ev('=MIN(3,1,2)'), 1); assert.equal(ev('=MAX(3,1,2)'), 3); assert.equal(ev('=ROUND(2.567,1)'), 2.6); assert.equal(ev('=ROUND(2.5)'), 3);
  assert.equal(ev('=ABS(-5)'), 5); assert.equal(ev('=AVERAGE(2,4)'), 3);
});
test('comparisons give 1 or 0 and text compares', () => {
  assert.equal(ev('=[Balance]=250'), 1); assert.equal(ev('=[Balance]<>250'), 0); assert.equal(ev('=[Order qty]>=1000'), 1);
});
test('a text column counts as 0 in arithmetic; division by zero is blank (null)', () => {
  assert.equal(ev('=[Remark]+5'), 5); assert.equal(ev('=1/[Zero]'), null); assert.equal(ev('=[Balance]/[Zero]+1'), null);
});
test('the names a formula uses', () => {
  assert.deepEqual(formulaNames(parseFormula('=[Balance]*Price + SUM([Order qty], 1)')).sort(), ['Balance', 'Order qty', 'Price']);
});
test('mistakes are reported in plain words', () => {
  assert.throws(() => parseFormula('=1+'), /unfinished|expected/i);
  assert.throws(() => parseFormula('=(1+2'), /bracket|\)/i);
  assert.throws(() => parseFormula('=FOO(1)'), /unknown function/i);
  assert.throws(() => parseFormula('=1 $ 2'), /character/i);
  assert.throws(() => parseFormula('=[Balance'), /\]/);
  assert.throws(() => parseFormula(''), /empty|expected/i);
  assert.throws(() => ev('=[Nope]+1'), /Unknown column/);
});
test('checkFormula returns the error text or null', () => {
  assert.equal(checkFormula('=1+1', look), null); assert.match(checkFormula('=1+', look), /unfinished|expected/i); assert.match(checkFormula('=[Nope]', look), /Unknown column/);
});
