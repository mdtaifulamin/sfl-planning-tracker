// formula.js — a small formula engine for the planner's own forecast columns and for calculated columns of custom reports: numbers, text in
// "quotes", column names in [brackets] (or as one bare word), + - * / & and ( ), comparisons = <> < > <= >=, and the functions SUM IF MIN MAX
// ROUND ABS AVERAGE DIVIDE AND OR NOT IFBLANK ISBLANK TODAY DAYS WEEK MONTH. Works by column name, never by cell address.
// A text value counts as 0 in arithmetic; division by zero gives null (blank) — or, with the option { div0: DIV0 } (custom reports), the DIV0
// marker, shown "–", which then carries through every sum it touches. Comparisons give 1 or 0. & joins text. Mistakes throw plain-language errors.
// Depends on: shipmentWeeks (week of a date). Used by: forecastGrid, Forecast tab, customReports/engine.
import { weekOf } from './shipmentWeeks.js';

/** "divided by zero" marker for custom reports: shown and exported as "–", skipped by totals */
export const DIV0 = Object.freeze({ toString: () => '–', toJSON: () => '–', valueOf: () => NaN });

/** today's date on this computer's own calendar (never UTC), 'YYYY-MM-DD' */
export function localTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const FUNCS = new Set(['SUM', 'IF', 'MIN', 'MAX', 'ROUND', 'ABS', 'AVERAGE', 'DIVIDE', 'AND', 'OR', 'NOT', 'IFBLANK', 'ISBLANK', 'TODAY', 'DAYS', 'WEEK', 'MONTH']);
// how many values the newer functions take: [fewest, most]
const ARITY = { DIVIDE: [2, 2], NOT: [1, 1], IFBLANK: [2, 2], ISBLANK: [1, 1], TODAY: [0, 0], DAYS: [2, 2], WEEK: [1, 1], MONTH: [1, 1], AND: [1, 99], OR: [1, 99] };
const arityText = ([lo, hi]) => (hi === 0 ? 'no values' : lo === hi ? `${lo} value${lo === 1 ? '' : 's'}` : `at least ${lo} value`);

function tokenize(src) {
  const s = String(src ?? '').trim().replace(/^=/, '');
  if (!s.trim()) throw new Error('The formula is empty. Expected something after "=".');
  const out = [];
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    if ((m = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i)))) { out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (c === '[') { const j = s.indexOf(']', i); if (j < 0) throw new Error('A column name is missing its closing "]".'); out.push({ t: 'name', v: s.slice(i + 1, j).trim() }); i = j + 1; continue; }
    if (c === '"') { const j = s.indexOf('"', i + 1); if (j < 0) throw new Error('A text is missing its closing quote.'); out.push({ t: 'str', v: s.slice(i + 1, j) }); i = j + 1; continue; }
    if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)))) { out.push({ t: 'word', v: m[0] }); i += m[0].length; continue; }
    if ((m = /^(<=|>=|<>)/.exec(s.slice(i)))) { out.push({ t: 'op', v: m[0] }); i += 2; continue; }
    if ('+-*/()<>=,&'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`The character "${c}" is not allowed in a formula.`);
  }
  return out;
}

/** @returns {object} syntax tree; throws Error with a plain message */
export function parseFormula(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek()?.t === 'op' && peek().v === v;
  const need = (v, msg) => { if (!isOp(v)) throw new Error(msg); p++; };
  const unfinished = () => new Error('The formula is unfinished: a number, column or bracket is expected here.');

  function comparison() {
    let left = concat();
    while (peek()?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) { const op = toks[p++].v; left = { k: 'bin', op, l: left, r: concat() }; }
    return left;
  }
  function concat() {
    let left = additive();
    while (isOp('&')) { p++; left = { k: 'bin', op: '&', l: left, r: additive() }; }
    return left;
  }
  function additive() {
    let left = term();
    while (isOp('+') || isOp('-')) { const op = toks[p++].v; left = { k: 'bin', op, l: left, r: term() }; }
    return left;
  }
  function term() {
    let left = unary();
    while (isOp('*') || isOp('/')) { const op = toks[p++].v; left = { k: 'bin', op, l: left, r: unary() }; }
    return left;
  }
  function unary() {
    if (isOp('-')) { p++; return { k: 'neg', e: unary() }; }
    if (isOp('+')) { p++; return unary(); }
    return primary();
  }
  function primary() {
    const t = toks[p];
    if (!t) throw unfinished();
    if (t.t === 'num') { p++; return { k: 'num', v: t.v }; }
    if (t.t === 'str') { p++; return { k: 'str', v: t.v }; }
    if (t.t === 'name') { p++; return { k: 'name', v: t.v }; }
    if (t.t === 'word') {
      p++;
      if (isOp('(')) {
        const fn = t.v.toUpperCase();
        if (!FUNCS.has(fn)) throw new Error(`Unknown function ${t.v}. Use ${[...FUNCS].slice(0, -1).join(', ')} or ${[...FUNCS].at(-1)}.`);
        p++;
        const args = [];
        if (!isOp(')')) { do { args.push(comparison()); } while (isOp(',') && ++p); }
        need(')', `The bracket after ${fn} is not closed: expected ")".`);
        const ar = ARITY[fn];
        if (ar && (args.length < ar[0] || args.length > ar[1])) throw new Error(`${fn} needs ${arityText(ar)}.`);
        return { k: 'fn', fn, args };
      }
      return { k: 'name', v: t.v };
    }
    if (t.t === 'op' && t.v === '(') { p++; const e = comparison(); need(')', 'A bracket is not closed: expected ")".'); return e; }
    throw unfinished();
  }
  const tree = comparison();
  if (p < toks.length) throw new Error(`Unexpected "${toks[p].v}" in the formula.`);
  return tree;
}

/** @returns {string[]} the column names a formula uses */
export function formulaNames(node) {
  if (node.k === 'name') return [node.v];
  if (node.k === 'bin') return [...formulaNames(node.l), ...formulaNames(node.r)];
  if (node.k === 'neg') return formulaNames(node.e);
  if (node.k === 'fn') return node.args.flatMap(formulaNames);
  return [];
}

const asNum = (v) => { if (v === null || v === undefined || v === '') return 0; const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const round = (n, d = 0) => { const f = 10 ** d; return Math.round((n + Number.EPSILON * Math.sign(n)) * f) / f; };

const isBlank = (v) => v === null || v === undefined || v === '';
const isoDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const dayNo = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
const joinText = (v) => (isBlank(v) ? '' : String(v));

/**
 * @param {object} node from parseFormula
 * @param {(name:string)=>number|string|null} lookup throws for an unknown column
 * @param {{div0?:object, today?:string, weekStart?:number}} [opts] div0: pass DIV0 to get the marker instead of blank for "/ 0" (custom reports);
 *   today: 'YYYY-MM-DD' for TODAY() (default: this computer's day); weekStart: 0 = Sunday … 6 = Saturday for WEEK() (default Monday)
 * @returns {number|string|null|DIV0} null = blank
 */
export function evaluateFormula(node, lookup, opts = {}) {
  const ev = (n) => evaluateFormula(n, lookup, opts);
  const d0 = opts.div0 === DIV0;
  switch (node.k) {
    case 'num': case 'str': return node.v;
    case 'name': return lookup(node.v);
    case 'neg': { const v = ev(node.e); if (v === DIV0) return DIV0; return v === null ? null : -asNum(v); }
    case 'bin': {
      const a = ev(node.l), b = ev(node.r);
      if (a === DIV0 || b === DIV0) return DIV0;
      if (node.op === '&') { const t = joinText(a) + joinText(b); return t === '' ? null : t; }
      if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) {
        const text = typeof a === 'string' && typeof b === 'string';
        const x = text ? a.toLowerCase() : asNum(a), y = text ? b.toLowerCase() : asNum(b);
        return Number({ '=': x === y, '<>': x !== y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y }[node.op]);
      }
      if (d0 && node.op === '/' && b !== null && asNum(b) === 0) return DIV0; // reports: anything ÷ 0 is "–", even a blank
      if (a === null || b === null) return null;
      const x = asNum(a), y = asNum(b);
      if (node.op === '+') return x + y;
      if (node.op === '-') return x - y;
      if (node.op === '*') return x * y;
      return y === 0 ? (d0 ? DIV0 : null) : x / y;
    }
    case 'fn': {
      const args = node.args.map(ev);
      if (node.fn === 'ISBLANK') return Number(isBlank(args[0]));
      if (node.fn === 'IFBLANK') return args[0] === DIV0 ? DIV0 : isBlank(args[0]) ? args[1] : args[0];
      if (node.fn === 'IF') return args[0] === DIV0 ? DIV0 : asNum(args[0]) ? args[1] ?? 0 : args[2] ?? 0; // every branch is worked out (so unknown columns show), one is returned
      if (args.includes(DIV0)) return DIV0;
      const nums = args.filter((a) => a !== null).map(asNum);
      switch (node.fn) {
        case 'SUM': return nums.reduce((t, n) => t + n, 0);
        case 'AVERAGE': return nums.length ? nums.reduce((t, n) => t + n, 0) / nums.length : null;
        case 'MIN': return nums.length ? Math.min(...nums) : null;
        case 'MAX': return nums.length ? Math.max(...nums) : null;
        case 'ABS': return args[0] === null ? null : Math.abs(asNum(args[0]));
        case 'ROUND': return args[0] === null ? null : round(asNum(args[0]), asNum(args[1]));
        case 'DIVIDE': {
          if (isBlank(args[1])) return null;
          const y = asNum(args[1]);
          if (y === 0) return d0 ? DIV0 : null;
          return isBlank(args[0]) ? null : asNum(args[0]) / y;
        }
        case 'AND': return Number(args.every((a) => asNum(a) !== 0));
        case 'OR': return Number(args.some((a) => asNum(a) !== 0));
        case 'NOT': return Number(asNum(args[0]) === 0);
        case 'TODAY': return opts.today ?? localTodayIso();
        case 'DAYS': { const x = isoDay(args[0]), y = isoDay(args[1]); return x && y ? Math.round(dayNo(x) - dayNo(y)) : null; }
        case 'WEEK': { const x = isoDay(args[0]); return x ? weekOf(x, opts.weekStart ?? 1) : null; }
        case 'MONTH': { const x = isoDay(args[0]); return x ? x.slice(0, 7) : null; }
        default: throw new Error(`Unknown function ${node.fn}`);
      }
    }
    default: throw new Error('Unknown formula part');
  }
}

/** @returns {string|null} the error text of a formula (syntax, or an unknown column through `lookup`), or null when it works */
export function checkFormula(src, lookup) {
  try { evaluateFormula(parseFormula(src), lookup); return null; } catch (e) { return e.message; }
}
