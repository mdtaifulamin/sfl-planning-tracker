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

// ---- report functions (custom reports): DIV0 option, new functions, & join ----
import { DIV0, localTodayIso } from '../src/lib/formula.js';
const row = { qty: 100, cut: 25, zero: 0, blank: null, d1: '2026-12-20', d2: '2026-12-13', name: 'PADDY', text: 'x' };
const lk = (n) => { if (!(n in row)) throw new Error(`Unknown column ${n}`); return row[n]; };
const rv = (src, opts = { div0: DIV0, today: '2026-12-13', weekStart: 1 }) => evaluateFormula(parseFormula(src), lk, opts);

test('DIV0 is a frozen sentinel shown as "–"', () => {
  assert.equal(String(DIV0), '–'); assert.ok(Object.isFrozen(DIV0)); assert.equal(JSON.stringify({ a: DIV0 }), '{"a":"–"}');
});
test('with div0 option: x/0 and DIVIDE(x,0) give DIV0, and DIV0 spreads through arithmetic and functions', () => {
  assert.equal(rv('=[cut]/[zero]'), DIV0); assert.equal(rv('=DIVIDE([cut],[zero])'), DIV0); assert.equal(rv('=DIVIDE([cut],[qty])'), 0.25);
  assert.equal(rv('=DIVIDE([cut],[zero])*100+1'), DIV0); assert.equal(rv('=-DIVIDE(1,0)'), DIV0); assert.equal(rv('=ROUND(1/0,2)'), DIV0);
  assert.equal(rv('=SUM(1,1/0)'), DIV0); assert.equal(rv('=IF(1/0>1,1,2)'), DIV0); assert.equal(rv('=IFBLANK(1/0,5)'), DIV0); assert.equal(rv('=ISBLANK(1/0)'), 0);
});
test('without the option nothing changes for the forecast: /0 and DIVIDE(x,0) are blank', () => {
  assert.equal(evaluateFormula(parseFormula('=[cut]/[zero]'), lk), null);
  assert.equal(evaluateFormula(parseFormula('=DIVIDE([cut],[zero])'), lk), null);
  assert.equal(evaluateFormula(parseFormula('=[cut]/[zero]+1'), lk), null);
});
test('blank, empty text and 0 are different: blank stays blank, 0 is a number', () => {
  assert.equal(rv('=[blank]+1'), null); assert.equal(rv('=[zero]+1'), 1); assert.equal(rv('=ISBLANK([blank])'), 1); assert.equal(rv('=ISBLANK([zero])'), 0);
  assert.equal(rv('=IFBLANK([blank],7)'), 7); assert.equal(rv('=IFBLANK([zero],7)'), 0); assert.equal(rv('=DIVIDE([blank],[qty])'), null);
  assert.equal(evaluateFormula(parseFormula('=ISBLANK([e])'), () => ''), 1);
});
test('AND OR NOT give 1 or 0', () => {
  assert.equal(rv('=AND([qty]>10,[cut]>10)'), 1); assert.equal(rv('=AND([qty]>10,[cut]>30)'), 0); assert.equal(rv('=OR([qty]>1000,[cut]>10)'), 1);
  assert.equal(rv('=OR(0,0)'), 0); assert.equal(rv('=NOT([zero])'), 1); assert.equal(rv('=NOT(5)'), 0); assert.equal(rv('=IF(AND(1,NOT(0)),"y","n")'), 'y');
});
test('TODAY uses opts.today; DAYS(d1,d2) = d1 − d2 in days; WEEK uses the app week start; MONTH gives YYYY-MM', () => {
  assert.equal(rv('=TODAY()'), '2026-12-13'); assert.equal(rv('=DAYS([d1],[d2])'), 7); assert.equal(rv('=DAYS([d2],TODAY())'), 0);
  assert.equal(rv('=DAYS([d1],[blank])'), null); assert.equal(rv('=DAYS("2027-03-01","2027-02-27")'), 2);
  assert.equal(rv('=WEEK([d1])'), '2026-12-14'); assert.equal(rv('=WEEK([d1])', { div0: DIV0, weekStart: 0 }), '2026-12-20'); assert.equal(rv('=WEEK([d2])', { weekStart: 6 }), '2026-12-12');
  assert.equal(rv('=MONTH([d1])'), '2026-12'); assert.equal(rv('=MONTH([blank])'), null); assert.equal(rv('=[d1]<TODAY()'), 0); assert.equal(rv('=[d2]<[d1]'), 1);
});
test('TODAY without opts.today is the local calendar day (not UTC)', () => {
  const d = new Date(); const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.equal(localTodayIso(), local); assert.equal(evaluateFormula(parseFormula('=TODAY()'), lk), local);
});
test('& joins text; blank joins as nothing; numbers join as written', () => {
  assert.equal(rv('=[name]&" / "&[qty]'), 'PADDY / 100'); assert.equal(rv('=[name]&[blank]'), 'PADDY'); assert.equal(rv('=[blank]&[blank]'), null);
  assert.equal(rv('="a"&1+2'), 'a3'); assert.equal(rv('=[name]&"x"="PADDYX"'), 1);
});
test('new functions say plainly when they get the wrong number of values', () => {
  assert.throws(() => parseFormula('=DIVIDE(1)'), /DIVIDE needs 2 values/); assert.throws(() => parseFormula('=TODAY(1)'), /TODAY needs no values/);
  assert.throws(() => parseFormula('=NOT(1,2)'), /NOT needs 1 value/); assert.throws(() => parseFormula('=FOO(1)'), /Unknown function FOO.*DIVIDE/);
  assert.deepEqual(formulaNames(parseFormula('=DIVIDE([k:cut],[k:qty])&TODAY()')), ['k:cut', 'k:qty']);
});
test('IF and IFBLANK only pass on DIV0 from the branch they choose (the usual guard against /0 works)', () => {
  assert.equal(rv('=IF([zero]=0,0,[cut]/[zero])'), 0); assert.equal(rv('=IF([zero]=0,[cut]/[zero],1)'), DIV0); assert.equal(rv('=IFBLANK([qty],1/0)'), 100);
  assert.throws(() => rv('=IF(1,1,[nope])'), /Unknown column/); // every branch is still checked for unknown columns
});
test('in reports anything ÷ 0 is DIV0, even a blank; a blank divisor stays blank', () => {
  assert.equal(rv('=[blank]/[zero]'), DIV0); assert.equal(rv('=DIVIDE([blank],[zero])'), DIV0); assert.equal(rv('=DIVIDE([qty],[blank])'), null); assert.equal(rv('=[qty]/[blank]'), null);
  assert.equal(evaluateFormula(parseFormula('=[blank]/[zero]'), lk), null);
});
