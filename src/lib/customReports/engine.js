// customReports/engine.js — turns a report block (recipe) and the rows of a data set into what the screen and Excel show: calculated columns,
// filters, sort, up to 2 group levels with subtotals and a grand total, charts (top 11 + "Others"), KPI figures, the Flow diagram, and the rows
// behind any figure ("How was this made?"). Pure: no screen, no database, never reads the clock when opts.today is given.
// Rules: blank (null, '') is skipped by Count/Avg/Min/Max and shown empty; 0 is a number. DIV0 ("–") is skipped by every total and counted.
// Totals always come from the raw rows (Avg too), so the grand total equals the sum of the groups. A measure with a count-once key counts once
// per key in each total; when groups split such a key, they overlap: the column and its totals are flagged onceSplit and a note says so.
// A Sum over a measure whose unit comes from the row (unit: null) says "mixed units" when the rows' units differ.
// A calculated number column with a division totals as the formula over the totals (Σ cut / Σ qty), leaving out its rows divided by zero, when
// every column it uses can be summed; any other calculated number adds up its row values.
// Depends on: formula, customReports/formulaText, customReports/format. Used by: report viewer, builder, drill drawer, customReports/excel.
import { parseFormula, evaluateFormula, formulaNames, DIV0, localTodayIso } from '../formula.js';
import { resolveColumn, unknownColumnError } from './formulaText.js';
import { formatValue } from './format.js';

export const PREVIEW_LIMIT = 20000;   // above this many rows only a preview is shown
export const PREVIEW_ROWS = 500;
export const CHART_MAX = 12;          // categories in a chart; more → top 11 + "Others"
export const OTHERS = 'Others';
export const OTHERS_KEY = '__others__'; // groupPath of the "Others" bar for drillRows
export const BLANK_LABEL = '(blank)';
/** a total over rows of different units */
export const MIXED = Object.freeze({ mixed: true });
export const AGGS = ['sum', 'count', 'countDistinct', 'avg', 'min', 'max'];

const val = (row, key) => { const v = row[key]; return v === undefined || v === '' ? null : v; };
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const groupId = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
const missing = (what) => `Column missing: ${what} – pick a replacement`;
const rowUnit = (col) => col && col.type === 'N' && (col.unit === null || col.unit === 'row'); // the row's own unit decides
const colKey = (c) => (typeof c === 'string' ? c : c?.key);

// ---------- calculated columns ----------

function hasDivision(node) {
  if (node.k === 'bin') return node.op === '/' || hasDivision(node.l) || hasDivision(node.r);
  if (node.k === 'neg') return hasDivision(node.e);
  if (node.k === 'fn') return node.fn === 'DIVIDE' || node.args.some(hasDivision);
  return false;
}

/**
 * Adds the calculated columns to every row (copies; the data set rows are not changed). Calc columns may use each other in any order.
 * @param {object[]} rows @param {object[]} columns @param {{id,label,formula,fmt?}[]} calc
 * @param {{today?:string, weekStart?:number, onError?:(msg:string)=>void}} [opts] with onError, a broken calc column is left out
 *   (with the ones using it) and reported instead of thrown
 * @returns {{rows:object[], columns:object[]}}
 */
export function applyCalc(rows, columns, calc = [], opts = {}) {
  if (!calc?.length) return { rows, columns };
  const fail = (e) => { if (!opts.onError) throw e; opts.onError(e.message); };
  const calcCols = calc.map((c) => ({ key: c.id, label: c.label || c.id, type: 'N' }));
  const all = [...columns.filter((c) => !calcCols.some((x) => x.key === c.key)), ...calcCols];
  const byId = new Map();
  for (const c of calc) {
    try {
      const tree = parseFormula(c.formula);
      const keyOf = new Map();
      for (const name of formulaNames(tree)) {
        const col = resolveColumn(name, all);
        if (!col) throw unknownColumnError(name, all);
        keyOf.set(name, col.key);
      }
      byId.set(c.id, { c, tree, keyOf, deps: [...new Set(keyOf.values())].filter((k) => calc.some((x) => x.id === k)) });
    } catch (e) { fail(e); }
  }
  // order: each column after the ones it uses; a loop is an error
  const order = [], state = new Map(), bad = new Set();
  const label = (id) => byId.get(id)?.c.label || id;
  const visit = (id, path) => {
    if (state.get(id) === 2) return !bad.has(id);
    if (state.get(id) === 1) {
      const loop = [...path.slice(path.indexOf(id)), id].map(label).join(' → ');
      throw new Error(`Calculated columns refer to each other: ${loop}`);
    }
    const item = byId.get(id);
    if (!item) { bad.add(id); state.set(id, 2); return false; }
    state.set(id, 1);
    let ok = true;
    for (const d of item.deps) if (!visit(d, [...path, id])) ok = false;
    state.set(id, 2);
    if (ok) order.push(item); else bad.add(id);
    return ok;
  };
  for (const c of calc) {
    if (state.get(c.id) === 2) continue;
    try { visit(c.id, []); } catch (e) {
      fail(e);
      for (const [id, s] of state) if (s === 1) { state.set(id, 2); bad.add(id); }
    }
  }
  const evOpts = { div0: DIV0, today: opts.today ?? localTodayIso(), weekStart: opts.weekStart ?? 1 };
  const out = rows.map((r) => {
    const o = { ...r };
    for (const { c, tree, keyOf } of order) o[c.id] = evaluateFormula(tree, (name) => val(o, keyOf.get(name)), evOpts);
    return o;
  });
  const cmap = new Map(all.map((c) => [c.key, c]));
  const metas = [];
  for (const { c, tree, keyOf } of order) {
    let type = 'N';
    for (const r of out) {
      const v = r[c.id];
      if (v === null || v === DIV0) continue;
      if (typeof v === 'string') type = /^\d{4}-\d{2}-\d{2}$/.test(v) ? 'D' : 'T';
      break;
    }
    const refs = [...new Set(keyOf.values())].map((k) => cmap.get(k));
    const meta = { key: c.id, label: c.label || c.id, type, calc: true, formula: c.formula };
    if (c.fmt) meta.fmt = c.fmt;
    if (type === 'N') {
      // formula over the totals only when every column it uses can be summed: [Order qty]*[Price]/12 (Price is Avg/Min/Max only) adds
      // up its row values instead (review C2)
      meta.ratio = hasDivision(tree) && refs.length > 0 && refs.every((x) => x.type === 'N' && (!x.aggs?.length || x.aggs.includes('sum')));
      meta.tree = tree; meta.keyOf = keyOf;
      // made only from count-once measures with the same key → counted once too
      const once = refs[0]?.onceKey;
      if (once && refs.every((x) => x.onceKey === once)) { meta.onceKey = once; if (refs[0].onceLabel) meta.onceLabel = refs[0].onceLabel; }
    }
    metas.push(meta);
    cmap.set(c.id, meta);
  }
  // keep the order the calc list was given in
  metas.sort((a, b) => calc.findIndex((c) => c.id === a.key) - calc.findIndex((c) => c.id === b.key));
  return { rows: out, columns: [...columns.filter((c) => !calcCols.some((x) => x.key === c.key)), ...metas] };
}

// ---------- filters and sort ----------

const dayNo = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000 : null);
const one = (v) => (Array.isArray(v) ? v[0] : v);
const blankWord = (v) => v === null || v === undefined || v === '' || v === '(Blanks)' || v === BLANK_LABEL;

function comparer(col) {
  if (col?.type === 'N') return (a, b) => Number(a) - Number(b);
  if (col?.type === 'D') return (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  return (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
}
const castFor = (col, v) => (col?.type === 'N' ? (v === null || v === undefined || v === '' ? null : Number(String(v).replace(/,/g, ''))) : v === null || v === undefined ? null : String(v));

function predicate(f, col, opts) {
  const key = f.key, cmp = comparer(col), op = f.op;
  const norm = (v) => (col?.type === 'T' ? String(v).toLowerCase() : col?.type === 'N' ? Number(v) : String(v));
  switch (op) {
    case 'blank': return (r) => val(r, key) === null;
    case 'notblank': return (r) => val(r, key) !== null;
    case 'in': {
      const list = Array.isArray(f.value) ? f.value : f.value === undefined || f.value === null ? [] : [f.value];
      if (!list.length) return null;
      const wantBlank = list.some(blankWord);
      const set = new Set(list.filter((x) => !blankWord(x)).map((x) => norm(castFor(col, x))));
      return (r) => { const v = val(r, key); return v === null ? wantBlank : v !== DIV0 && set.has(norm(v)); };
    }
    case '=': case '<>': {
      const target = castFor(col, one(f.value));
      const eq = (v) => (target === null || (typeof target === 'number' && Number.isNaN(target)) ? v === null : v !== null && v !== DIV0 && cmp(v, target) === 0);
      return op === '=' ? (r) => eq(val(r, key)) : (r) => !eq(val(r, key));
    }
    case '<': case '>': {
      const target = castFor(col, one(f.value));
      if (target === null) return null;
      return (r) => { const v = val(r, key); if (v === null || v === DIV0) return false; const c = cmp(v, target); return op === '<' ? c < 0 : c > 0; };
    }
    case 'between': {
      const [lo, hi] = (Array.isArray(f.value) ? f.value : [f.value, null]).map((x) => castFor(col, x));
      if (lo === null && hi === null) return null;
      return (r) => { const v = val(r, key); return v !== null && v !== DIV0 && (lo === null || cmp(v, lo) >= 0) && (hi === null || cmp(v, hi) <= 0); };
    }
    case 'contains': {
      const t = String(one(f.value) ?? '').toLowerCase();
      if (!t) return null;
      return (r) => { const v = val(r, key); return v !== null && v !== DIV0 && String(v).toLowerCase().includes(t); };
    }
    case 'withinDays': {
      // n ≥ 0: today … today + n; n < 0: today + n … today; [a, b]: today + a … today + b
      const today = dayNo(opts.today ?? localTodayIso());
      let [a, b] = Array.isArray(f.value) ? f.value.map(Number) : Number(f.value) < 0 ? [Number(f.value), 0] : [0, Number(f.value)];
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      if (a > b) [a, b] = [b, a];
      return (r) => { const d = dayNo(val(r, key)); return d !== null && d >= today + a && d <= today + b; };
    }
    default: return null;
  }
}

/**
 * Keeps the rows that pass every filter. A filter on a column that is not there is skipped and reported in opts.warnings.
 * @param {{key,op,value}[]} filters ops: in = <> < > between blank notblank contains withinDays
 * @param {{today?:string, warnings?:string[]}} [opts]
 */
export function filterRows(rows, columns, filters = [], opts = {}) {
  const cmap = new Map(columns.map((c) => [c.key, c]));
  const tests = [];
  for (const f of filters ?? []) {
    if (!f?.key) continue;
    const col = cmap.get(f.key);
    if (!col) { opts.warnings?.push(missing(f.label ?? f.key)); continue; }
    const p = predicate(f, col, opts);
    if (p) tests.push(p);
  }
  return tests.length ? rows.filter((r) => tests.every((t) => t(r))) : rows;
}

/** rows in the asked order (stable); blanks and "–" always last */
export function sortRows(rows, sort = [], columns = []) {
  const cmap = new Map(columns.map((c) => [c.key, c]));
  const keys = (sort ?? []).filter((s) => s?.key && cmap.has(s.key)).map((s) => ({ key: s.key, dir: s.dir === 'desc' ? -1 : 1, cmp: comparer(cmap.get(s.key)) }));
  if (!keys.length) return rows.slice();
  return rows.map((r, i) => [r, i]).sort(([a, ia], [b, ib]) => {
    for (const k of keys) {
      const x = val(a, k.key), y = val(b, k.key);
      const xe = x === null || x === DIV0, ye = y === null || y === DIV0;
      if (xe || ye) { if (xe && ye) continue; return xe ? 1 : -1; }
      const c = k.cmp(x, y);
      if (c) return c * k.dir;
    }
    return ia - ib;
  }).map(([r]) => r);
}

// ---------- totals ----------

/**
 * One total over rows. Skips blank and DIV0; a count-once key counts the measure once per key; Avg from the raw rows.
 * @param {object} column meta (or a key) @param {'sum'|'count'|'countDistinct'|'avg'|'min'|'max'} agg
 * @returns {number|string|null|MIXED}
 */
export function aggregate(rows, column, agg = 'sum') {
  const col = typeof column === 'string' ? { key: column, type: 'N' } : column;
  const key = col.key;
  if (agg === 'countDistinct') {
    const set = new Set();
    for (const r of rows) { const v = val(r, key); if (v !== null && v !== DIV0) set.add(typeof v === 'string' ? v.trim().toLowerCase() : v); }
    return set.size;
  }
  const once = col.onceKey, seen = once ? new Set() : null;
  const units = rowUnit(col) && (agg === 'sum' || agg === 'avg') ? new Set() : null;
  const cmp = comparer(col);
  let n = 0, sum = 0, nums = 0, min = null, max = null;
  for (const r of rows) {
    const v = val(r, key);
    if (v === null || v === DIV0) continue;
    if (seen) { const k = once(r); if (k !== null && k !== undefined) { if (seen.has(k)) continue; seen.add(k); } }
    n++;
    if (units) { const u = val(r, 'unit'); if (u !== null) units.add(String(u).trim().toLowerCase()); }
    const x = typeof v === 'number' ? v : col.type === 'N' ? Number(v) : NaN;
    if (isNum(x)) { sum += x; nums++; }
    const m = isNum(x) ? x : v;
    if (min === null || cmp(m, min) < 0) min = m;
    if (max === null || cmp(m, max) > 0) max = m;
  }
  if (units && units.size > 1) return MIXED;
  switch (agg) {
    case 'count': return n;
    case 'sum': return nums ? sum : null;
    case 'avg': return nums ? sum / nums : null;
    case 'min': return min;
    case 'max': return max;
    default: return null;
  }
}

// the total kind of a column in this block: the asked one if the column allows it, else its default; null = no total
function aggFor(block, col, warnings) {
  const asked = block?.agg?.[col.key];
  const allowed = col.aggs?.length ? col.aggs : null;
  if (asked && AGGS.includes(asked)) {
    if (!allowed || allowed.includes(asked) || asked === 'count' || asked === 'countDistinct') return asked;
    warnings?.push(`${col.label}: ${asked} is not offered – showing ${allowed[0]}`);
    return allowed[0];
  }
  if (col.type !== 'N') return null;
  if (col.calc && col.ratio) return 'ratio';
  return allowed ? allowed[0] : 'sum';
}

// the total of one column over a set of rows, following the block's rules (ratio calc columns recomputed from totals)
function totalOf(rows, col, block, cmap, warnings, seen = new Set()) {
  const agg = aggFor(block, col, warnings);
  if (!agg) return null;
  if (agg !== 'ratio') return aggregate(rows, col, agg);
  if (seen.has(col.key)) return null;
  // rows divided by zero are left out of the totals (footer: "left out of totals"), so they leave both sides of the ratio (review I4)
  const used = rows.filter((r) => r[col.key] !== DIV0);
  if (rows.length && !used.length) return DIV0;
  let mixed = false;
  const v = evaluateFormula(col.tree, (name) => {
    const ref = cmap.get(col.keyOf.get(name));
    const t = ref ? (ref.calc && ref.ratio ? totalOf(used, ref, {}, cmap, null, new Set([...seen, col.key])) : aggregate(used, ref, 'sum')) : null;
    if (t === MIXED) { mixed = true; return null; }
    return t;
  }, { div0: DIV0 });
  return mixed ? MIXED : v;
}

/** true when a count-once key of `col` shows up in two groups of the same level (the groups then share that measure) */
function onceSplitBy(rows, col, groupKeys, agg) {
  if (!col.onceKey || !groupKeys.length || !agg || agg === 'countDistinct' || agg === 'ratio') return false;
  for (let depth = 1; depth <= groupKeys.length; depth++) {
    const groupOf = new Map();
    for (const r of rows) {
      const v = val(r, col.key);
      if (v === null || v === DIV0) continue;
      const k = col.onceKey(r);
      if (k === null || k === undefined) continue;
      const g = groupKeys.slice(0, depth).map((gk) => groupId(val(r, gk))).join('\u0001');
      if (!groupOf.has(k)) groupOf.set(k, g);
      else if (groupOf.get(k) !== g) return true;
    }
  }
  return false;
}

// ---------- shared preparation ----------

function prepare(block, rows, columns, opts, warnings) {
  const c = applyCalc(rows, columns, block?.calc ?? [], { ...opts, onError: (m) => warnings.push(m) });
  const filtered = filterRows(c.rows, c.columns, block?.filters ?? [], { ...opts, warnings });
  return { rows: filtered, columns: c.columns, cmap: new Map(c.columns.map((x) => [x.key, x])) };
}

const uniq = (list) => [...new Set(list)];

function defaultFmt(col, rows) {
  if (col.fmt) return col.fmt;
  if (col.type === 'D') return 'date';
  if (col.type === 'T') return 'text';
  return rows.some((r) => { const v = r[col.key]; return isNum(v) && !Number.isInteger(v); }) ? 'dec2' : 'int';
}

function shownColumns(block, prep, warnings) {
  const listed = (block?.columns ?? []).map((c) => (typeof c === 'string' ? { key: c } : c)).filter((c) => c?.key);
  const picked = [];
  for (const c of listed.length ? listed : prep.columns.filter((x) => !x.calc).map((x) => ({ key: x.key }))) {
    const col = prep.cmap.get(c.key);
    if (!col) { warnings.push(missing(c.label ?? c.key)); continue; }
    if (!picked.some((p) => p.col.key === col.key)) picked.push({ col, over: c });
  }
  for (const col of prep.columns.filter((x) => x.calc)) if (!picked.some((p) => p.col.key === col.key)) picked.push({ col, over: {} });
  return picked;
}

const labelOf = (id, col) => (id === '' ? BLANK_LABEL : col?.type === 'D' ? formatValue(id, 'date') : id);

function groupOrder(ids, col, dir) {
  const cmp = comparer(col);
  return ids.sort((a, b) => {
    if (a === '' || b === '') return a === b ? 0 : a === '' ? 1 : -1;
    return (col?.type === 'N' ? Number(a) - Number(b) : cmp(a, b)) * dir;
  });
}

function bucket(rows, key) {
  const m = new Map();
  for (const r of rows) { const id = groupId(val(r, key)); let list = m.get(id); if (!list) m.set(id, (list = [])); list.push(r); }
  return m;
}

const groupKeysOf = (block, cmap, warnings) => {
  const keys = [];
  for (const g of (block?.group ?? []).slice(0, 2)) { const k = colKey(g); if (!k) continue; if (cmap.has(k)) keys.push(k); else warnings?.push(missing(k)); }
  return keys;
};

// ---------- table ----------

/**
 * The table model of a block: shown columns, body rows with subtotals ('sub') per group and the grand total, counts and warnings.
 * Over 20,000 rows: the first 500 rows only, no totals (preview).
 */
export function runTable(block, rows, columns, opts = {}) {
  const warnings = [];
  const prep = prepare(block, rows, columns, opts, warnings);
  const shown = shownColumns(block, prep, warnings);
  for (const s of block?.sort ?? []) if (s?.key && !prep.cmap.has(s.key)) warnings.push(missing(s.key));
  const sorted = sortRows(prep.rows, block?.sort, prep.columns);
  const groupKeys = groupKeysOf(block, prep.cmap, warnings);
  const pick = (r) => Object.fromEntries(shown.map(({ col }) => [col.key, val(r, col.key)]));
  const totals = (rs) => Object.fromEntries(shown.map(({ col }) => [col.key, groupKeys.includes(col.key) ? null : totalOf(rs, col, block, prep.cmap, null)]));
  shown.forEach(({ col }) => aggFor(block, col, warnings)); // report a not-offered total once
  const level = groupKeys.length;
  const rowCount = sorted.length;
  const div0Rows = sorted.filter((r) => shown.some(({ col }) => r[col.key] === DIV0)).length;
  const preview = rowCount > PREVIEW_LIMIT;
  let body;
  if (preview) {
    body = sorted.slice(0, PREVIEW_ROWS).map((r) => ({ kind: 'row', level: 0, values: pick(r), count: 1 }));
  } else {
    const dirOf = (key) => ((block?.sort ?? []).find((s) => s?.key === key)?.dir === 'desc' ? -1 : 1);
    const build = (rs, depth, path) => {
      if (depth === level) return rs.map((r) => ({ kind: 'row', level, groupPath: path, values: pick(r), count: 1 }));
      const key = groupKeys[depth], col = prep.cmap.get(key);
      const groups = bucket(rs, key);
      const out = [];
      for (const id of groupOrder([...groups.keys()], col, dirOf(key))) {
        const g = groups.get(id), p = [...path, id];
        out.push(...build(g, depth + 1, p));
        out.push({ kind: 'sub', level: depth + 1, label: `Total ${labelOf(id, col)}`, groupPath: p, values: totals(g), count: g.length });
      }
      return out;
    };
    body = build(sorted, 0, []);
    if (block?.grandTotal) body.push({ kind: 'grand', level: 0, label: 'Grand total', groupPath: [], values: totals(sorted), count: rowCount });
  }
  for (const { col, over } of shown) {
    if (body.some((b) => b.kind !== 'row' && b.values[col.key] === MIXED)) warnings.push(`${over.label ?? col.label}: mixed units – group by Unit to see its totals`);
  }
  // a count-once measure whose key falls in more than one group: each group counts it, so the group totals overlap (review I1)
  const notes = [];
  const split = preview ? [] : shown.filter(({ col }) => !groupKeys.includes(col.key) && onceSplitBy(sorted, col, groupKeys, aggFor(block, col, null)));
  for (const { col, over } of split) {
    for (const b of body) if (b.kind !== 'row') b.onceSplit = { ...b.onceSplit, [col.key]: true };
    notes.push(`${over.label ?? col.label}: counted once per ${col.onceLabel ?? 'key'}, so groups overlap (the group totals add up to more than the grand total)`);
  }
  const modelCols = shown.map(({ col, over }) => {
    const m = { key: col.key, label: over.label ?? col.label, type: col.type, fmt: over.fmt ?? defaultFmt(col, sorted) };
    if (col.unit) m.unit = col.unit;
    const agg = aggFor(block, col, null);
    if (agg) m.agg = agg;
    if (col.allocated) m.allocated = true;
    if (col.onceKey) m.once = true;   // counted once per key: its totals are not the sum of its rows (Excel keeps them as values)
    if (col.calc) m.calc = true;
    if (over.width) m.width = over.width;
    if (split.some((x) => x.col.key === col.key)) { m.onceSplit = true; m.onceLabel = col.onceLabel ?? 'key'; }
    return m;
  });
  return { columns: modelCols, body, rowCount, div0Rows, truncated: body.filter((b) => b.kind === 'row').length < rowCount, preview, warnings: uniq(warnings), notes };
}

// ---------- charts ----------

function chartParts(block, rows, columns, opts) {
  const warnings = [];
  const prep = prepare(block, rows, columns, opts, warnings);
  const xKey = block?.chart?.x;
  const xcol = prep.cmap.get(xKey);
  if (!xcol) warnings.push(missing(xKey ?? 'the x axis'));
  const series = [];
  for (const k of block?.chart?.series ?? []) { const c = prep.cmap.get(colKey(k)); if (c) series.push(c); else warnings.push(missing(colKey(k))); }
  if (!xcol) return { prep, xcol, series, ids: [], top: [], rest: [], groups: new Map(), warnings };
  const groups = bucket(prep.rows, xKey);
  const num = (v) => (isNum(v) ? v : 0);
  const first = series[0];
  const size = new Map([...groups].map(([id, g]) => [id, first ? Math.abs(num(totalOf(g, first, block, prep.cmap, null))) : g.length]));
  const byValue = [...groups.keys()].sort((a, b) => size.get(b) - size.get(a) || (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'en', { numeric: true })));
  const ordered = xcol.type === 'D' || xcol.type === 'N' ? groupOrder([...groups.keys()], xcol, 1) : byValue;
  let top = ordered, rest = [];
  if (ordered.length > CHART_MAX) {
    const keep = new Set(byValue.slice(0, CHART_MAX - 1));
    top = ordered.filter((id) => keep.has(id));
    rest = ordered.filter((id) => !keep.has(id));
  }
  return { prep, xcol, series, top, rest, groups, warnings };
}

/** chart model: categories (top 11 + "Others" when more than 12), one value list per series */
export function runChart(block, rows, columns, opts = {}) {
  const { prep, xcol, series, top, rest, groups, warnings } = chartParts(block, rows, columns, opts);
  const others = rest.length > 0;
  const restRows = others ? rest.flatMap((id) => groups.get(id)) : [];
  const keys = [...top, ...(others ? [OTHERS_KEY] : [])];
  const categories = [...top.map((id) => labelOf(id, xcol?.type === 'D' ? null : xcol)), ...(others ? [OTHERS] : [])];
  const num = (v) => (isNum(v) ? v : null);
  const out = series.map((col) => ({
    key: col.key, label: col.label, fmt: defaultFmt(col, prep.rows),
    values: [...top.map((id) => num(totalOf(groups.get(id), col, block, prep.cmap, null))), ...(others ? [num(totalOf(restRows, col, block, prep.cmap, null))] : [])],
  }));
  const units = uniq(series.map((c) => c.unit ?? null));
  const model = { categories, keys, series: out, others, warnings: uniq(warnings) };
  if (units.length === 1 && units[0]) model.unit = units[0];
  return model;
}

// ---------- KPI and flow ----------

/** one figure: { label, value, fmt, count } (count = rows after filters) */
export function runKpi(block, rows, columns, opts = {}) {
  const warnings = [];
  const prep = prepare(block, rows, columns, opts, warnings);
  const key = block?.kpi?.measure;
  const col = prep.cmap.get(key);
  if (!col) { const msg = missing(key ?? 'the measure'); return { label: msg, value: null, fmt: 'int', count: prep.rows.length, warnings: uniq([...warnings, msg]) }; }
  const agg = block.kpi.agg;
  // an asked total is used as is; without one the column's own rule applies (a ratio calc column = formula over the totals)
  const value = agg && AGGS.includes(agg) ? aggregate(prep.rows, col, agg) : totalOf(prep.rows, col, block, prep.cmap, warnings);
  const fmt = block.kpi.fmt ?? (agg === 'count' || agg === 'countDistinct' ? 'int' : defaultFmt(col, prep.rows));
  return { label: block.kpi.label ?? col.label, value, fmt, count: prep.rows.length, warnings: uniq(warnings) };
}

/** Flow stages: [{ key, label, value, pctOfFirst }] — pctOfFirst is a fraction (1 = 100 %), DIV0 when the first stage is 0 */
export function runFlow(block, rows, columns, opts = {}) {
  const warnings = [];
  const prep = prepare(block, rows, columns, opts, warnings);
  const stages = (block?.flow?.stages ?? []).map(colKey).map((k) => prep.cmap.get(k)).filter(Boolean);
  const values = stages.map((col) => totalOf(prep.rows, col, block, prep.cmap, null));
  const base = values[0];
  return stages.map((col, i) => ({
    key: col.key, label: col.label, value: values[i],
    pctOfFirst: base === 0 ? DIV0 : !isNum(values[i]) || !isNum(base) ? null : Math.round((values[i] / base) * 1e9) / 1e9,
  }));
}

// ---------- drill ----------

/**
 * The rows behind a figure ("How was this made?"): a table group (groupPath = the sub row's groupPath), a chart bar (groupPath = [keys[i]],
 * OTHERS_KEY for "Others"), or a KPI / flow (groupPath = []). Calculated columns included, filters applied, in the block's sort order.
 */
export function drillRows(block, rows, columns, groupPath = [], opts = {}) {
  const chartKinds = ['bar', 'stack', 'line', 'pie'];
  if (chartKinds.includes(block?.kind) || (!block?.kind && block?.chart && !block?.group)) {
    const { prep, rest, groups, xcol } = chartParts(block, rows, columns, opts);
    if (!xcol || !groupPath.length) return sortRows(prep.rows, block?.sort, prep.columns);
    const picked = groupPath[0] === OTHERS_KEY ? rest.flatMap((id) => groups.get(id)) : groups.get(groupPath[0]) ?? [];
    return sortRows(picked, block?.sort, prep.columns);
  }
  const warnings = [];
  const prep = prepare(block, rows, columns, opts, warnings);
  const keys = block?.kind === 'kpi' || block?.kind === 'flow' ? [] : groupKeysOf(block, prep.cmap, null);
  const picked = prep.rows.filter((r) => groupPath.every((id, i) => i >= keys.length || groupId(val(r, keys[i])) === id));
  return sortRows(picked, block?.sort, prep.columns);
}
