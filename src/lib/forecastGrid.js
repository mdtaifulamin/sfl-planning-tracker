// forecastGrid.js — turns the forecast numbers (forecast.js) into the table of the Forecast tab: column list (2 frozen, base columns, a block per month with
// optional day columns, later, then the planner's extra columns), two header rows, body cells {v: raw value, text: as shown} and a total row.
// The same table feeds the screen and the Excel download. Extra columns: typed text, or a formula over the other columns (formula.js), evaluated per row.
// Depends on: formula. Used by: Forecast tab (pages/forecast.js).

import { parseFormula, evaluateFormula } from './formula.js';

const nf = (d) => new Intl.NumberFormat('en-US', { maximumFractionDigits: d });
const F0 = nf(0), F1 = nf(1), F2 = nf(2);
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const monthTitle = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayLabel = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortSo = (so) => (/^3000\d{4}$/.test(so) ? so.slice(4) : so);

const BASE = [
  { key: 'so', label: 'SO', kind: 'text', get: (r) => shortSo(r.soNo) },
  { key: 'style', label: 'Style', kind: 'text', get: (r) => r.styleName },
  { key: 'unit', label: 'Unit', kind: 'text', get: (r) => r.unit },
  { key: 'orderQty', label: 'Order qty', f: F0 }, { key: 'shipped', label: 'Shipped', f: F0 }, { key: 'short', label: 'Short', f: F0 },
  { key: 'balance', label: 'Balance', f: F0 }, { key: 'price', label: 'Price/pcs', f: F2, total: null },
  { key: 'fabricReq', label: 'Fabric required', f: F1 }, { key: 'fabricRec', label: 'Fabric received', f: F1 }, { key: 'fabricBal', label: 'Fabric balance', f: F1 },
  { key: 'pastDue', label: 'Past due', f: F0 },
];
const MONTH_COLS = [['qty', 'Qty', F0], ['value', 'Value', F0], ['fabReq', 'Fab req', F1], ['fabRec', 'Fab rec', F1], ['fabBal', 'Fab bal', F1]];

const numCell = (v, f, blankZero = false) => ({ v: v ?? null, text: v === null || v === undefined || (blankZero && !v) ? '' : f.format(v) });
const textCell = (v) => ({ v: v ?? '', text: String(v ?? '') });

/**
 * @param {ReturnType<import('./forecast.js').buildForecast>} model
 * @param {{expanded?: Set<string>, extras?: {id:string,name:string,kind:'text'|'formula',formula:string|null}[], cells?: Map<string,string>}} opts  cells keyed "columnId|styleName"
 */
export function forecastTable(model, { expanded = new Set(), extras = [], cells = new Map() } = {}) {
  const cols = BASE.map((c) => ({ ...c, group: null, align: c.kind === 'text' ? 'left' : 'right' }));
  const head0 = [], head1 = [];
  BASE.forEach((c) => head0.push({ label: c.label, colspan: 1, rowspan: 2, key: c.key }));
  for (const m of model.months) {
    const days = expanded.has(m) ? Object.keys(model.totals.byDay).filter((d) => model.totals.byDay[d].month === m).sort() : [];
    const title = monthTitle(m);
    head0.push({ label: title, colspan: days.length + MONTH_COLS.length, rowspan: 1, month: m, open: expanded.has(m) });
    const dl = (d) => (String(model.plot ?? '').startsWith('week') ? `Wk ${dayLabel(d)}` : dayLabel(d));   // week mode: each column is a week, named by its opening day
    for (const d of days) { cols.push({ key: `d:${d}`, label: dl(d), ctx: `${title} ${dl(d)}`, group: m, align: 'right', day: d }); head1.push({ label: dl(d), colspan: 1, rowspan: 1, key: `d:${d}` }); }
    for (const [k, label] of MONTH_COLS) { cols.push({ key: `m:${m}:${k}`, label, ctx: `${title} ${label}`, group: m, align: 'right', month: m, field: k }); head1.push({ label, colspan: 1, rowspan: 1, key: `m:${m}:${k}` }); }
  }
  cols.push({ key: 'later', label: 'Later / no date', align: 'right', group: null });
  head0.push({ label: 'Later / no date', colspan: 1, rowspan: 2, key: 'later' });
  for (const x of extras) {
    cols.push({ key: `x:${x.id}`, label: x.name, align: x.kind === 'text' ? 'left' : 'right', group: null, extra: x });
    head0.push({ label: x.name, colspan: 1, rowspan: 2, key: `x:${x.id}`, extra: true });
  }

  const baseCell = (c, r, isTotal) => {
    if (c.get) return isTotal ? textCell(c.key === 'style' ? 'Total' : '') : textCell(c.get(r));
    if (c.key === 'price') return isTotal ? numCell(null, F2) : numCell(r.price, F2);
    if (c.day) return numCell(r.byDay[c.day]?.qty ?? 0, F0, true);
    if (c.month) return numCell(r.byMonth[c.month][c.field], c.field.startsWith('fab') ? F1 : F0, true);
    if (c.key === 'later') return numCell(r.later, F0);
    const def = BASE.find((b) => b.key === c.key);
    return numCell(r[c.key], def.f);
  };

  const evalRow = (r, baseCells) => {
    const ctx = new Map();
    cols.forEach((c, i) => { if (!c.extra && !c.day) { ctx.set(normName(c.label), baseCells[i]); if (c.ctx) ctx.set(normName(c.ctx), baseCells[i]); } });
    const extraByName = new Map(extras.map((x) => [normName(x.name), x]));
    const memo = new Map(), visiting = new Set();
    const valueOf = (x) => {
      if (memo.has(x.id)) return memo.get(x.id);
      if (x.kind === 'text') { const v = cells.get(`${x.id}|${r.styleName}`) ?? ''; memo.set(x.id, v); return v; }
      if (!x.formula) { memo.set(x.id, null); return null; }
      if (visiting.has(x.id)) throw new Error('Circular reference');
      visiting.add(x.id);
      try {
        const v = evaluateFormula(parseFormula(x.formula), (name) => {
          const n = normName(name);
          if (ctx.has(n)) return ctx.get(n).v;
          if (extraByName.has(n)) return valueOf(extraByName.get(n));
          throw new Error(`Unknown column ${name}`);
        });
        memo.set(x.id, v);
        return v;
      } finally { visiting.delete(x.id); }
    };
    return (x) => {
      try {
        const v = valueOf(x);
        return x.kind === 'text' ? textCell(v) : typeof v === 'string' ? textCell(v) : numCell(v, F2);
      } catch (e) { return { v: null, text: '#ERROR', error: e.message }; }
    };
  };

  const body = model.rows.map((r) => {
    const cellsOf = cols.map((c) => (c.extra ? null : baseCell(c, r, false)));
    const ex = evalRow(r, cellsOf);
    return { styleId: r.styleId, styleName: r.styleName, soNo: r.soNo, cells: cols.map((c, i) => (c.extra ? ex(c.extra) : cellsOf[i])) };
  });
  const total = cols.map((c) => {
    if (c.extra) return c.extra.kind === 'text' ? textCell('') : numCell(null, F2);
    if (c.get) return baseCell(c, null, true);
    if (c.key === 'price') return numCell(null, F2);
    if (c.day) return numCell(model.totals.byDay[c.day]?.qty ?? 0, F0, true);
    return baseCell(c, model.totals, true);
  });
  return { frozen: 2, cols, head: [head0, head1], body, total };
}

/** The rows of the Excel sheet: month names above the first column of each block, then column names, one row per style, totals last. */
export function forecastExcelRows(table) {
  const first = new Map();
  table.cols.forEach((c, i) => { if (c.group && !first.has(c.group)) first.set(c.group, i); });
  const titles = new Map(table.head[0].filter((h) => h.month).map((h) => [h.month, h.label]));
  const row0 = table.cols.map((c, i) => (c.group && first.get(c.group) === i ? titles.get(c.group) : ''));
  const row1 = table.cols.map((c) => c.label);
  const val = (c) => (c.v === null || c.v === undefined ? '' : c.v);
  return [row0, row1, ...table.body.map((r) => r.cells.map(val)), table.total.map(val)];
}

/** A lookup for checking a formula against the first row of the table (names as in formulas: loose, extras included). */
export function formulaLookup(table, rowIdx = 0) {
  const row = table.body[rowIdx];
  const map = new Map();
  table.cols.forEach((c, i) => { if (!c.day) { map.set(normName(c.label), row?.cells[i]?.v ?? 0); if (c.ctx) map.set(normName(c.ctx), row?.cells[i]?.v ?? 0); } });
  return (name) => { const n = normName(name); if (!map.has(n)) throw new Error(`Unknown column ${name}`); return map.get(n); };
}

/** Names a formula may use (for the "insert column" list): every column except days. */
export const formulaColumnNames = (table) => table.cols.filter((c) => !c.day).map((c) => c.ctx ?? c.label);

// ───────── the formatted Excel look (painted by browser/styledExcel.js)
const NAVY = 'FF1F4E79', MONTH_FILL = ['FF2E75B6', 'FF548235'], MONTH_TINT = ['FFDDEBF7', 'FFE2EFDA'], GREY_DARK = 'FF595959', GREY_TINT = 'FFEDEDED';
const colLetter = (i) => { let n = i + 1, s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const FORMAT_OF = (c) => {
  if (c.get) return '';
  if (c.extra) return c.extra.kind === 'text' ? '' : 'dec2';
  if (c.key === 'price') return 'dec2';
  if (c.key.startsWith('fabric') || c.field?.startsWith('fab')) return 'dec1';
  return 'int';
};

/**
 * The forecast as a formatted sheet: title, a coloured band (one colour per month), column names, one row per style (zebra stripes),
 * a total row with live SUM formulas. Plain data; styledExcel.js paints it.
 * @param {ReturnType<typeof forecastTable>} table @param {{from:string,to:string}} info
 */
export function forecastLayout(table, { from, to }) {
  const width = table.cols.length;
  const title = [`Shipment forecast — ${monthTitle(from)} to ${monthTitle(to)} · ${table.body.length} styles`, ...Array(width - 1).fill('')];
  const band = Array(width).fill(''), bandFills = Array(width).fill(NAVY), headFills = Array(width).fill(GREY_TINT);
  const merges = [[0, 0, 0, width - 1]];
  const monthOrder = [...new Set(table.cols.filter((c) => c.group).map((c) => c.group))];
  const starts = [];
  let baseEnd = table.cols.findIndex((c) => c.group);
  if (baseEnd < 0) baseEnd = width;
  band[2] = 'Order, shipped and fabric'; if (baseEnd - 1 > 2) merges.push([1, 2, 1, baseEnd - 1]);
  table.cols.forEach((c, i) => {
    if (c.group) {
      const mi = monthOrder.indexOf(c.group) % 2;
      bandFills[i] = MONTH_FILL[mi]; headFills[i] = MONTH_TINT[mi];
      if (table.cols[i - 1]?.group !== c.group) {
        starts.push(i);
        const last = table.cols.reduce((t, x, j) => (x.group === c.group ? j : t), i);
        band[i] = table.head[0].find((hc) => hc.month === c.group)?.label ?? c.group;
        if (last > i) merges.push([1, i, 1, last]);
      }
    } else if (i >= baseEnd) { bandFills[i] = GREY_DARK; if (c.key === 'later') starts.push(i); }
    else if (i > 1) { headFills[i] = 'FFF2F2F2'; }
  });
  starts.push(...[2].filter((i) => i < width));
  const header = table.cols.map((c) => (c.day ? c.label : c.label));
  const rows = [{ kind: 'title', values: title }, { kind: 'band', values: band, fills: bandFills }, { kind: 'header', values: header, fills: headFills }];
  const val = (c) => (c.v === null || c.v === undefined ? '' : c.v);
  table.body.forEach((r, i) => rows.push({ kind: 'line', zebra: i % 2 === 1, values: r.cells.map(val), tones: [] }));
  const first = 4, last = 3 + table.body.length;     // Excel rows of the first and last style
  const formulas = {};
  const totalValues = table.total.map((c, i) => {
    const col = table.cols[i];
    if (col.get) return col.key === 'style' ? 'Total' : '';
    const v = val(c);
    if (typeof v !== 'number' || col.extra || col.key === 'price' || !table.body.length) return v;
    const sum = table.body.reduce((t, r) => t + (Number(r.cells[i].v) || 0), 0);
    if (Math.abs(sum - v) < 1e-6 * Math.max(1, Math.abs(v))) formulas[i] = { formula: `SUM(${colLetter(i)}${first}:${colLetter(i)}${last})`, result: v };
    return v;
  });
  rows.push({ kind: 'total', values: totalValues, formulas });
  const widths = table.cols.map((c) => (c.key === 'so' ? 7 : c.key === 'style' ? 26 : c.key === 'unit' ? 6 : c.day ? 9 : c.extra ? 18 : c.field === 'value' ? 12 : c.key.startsWith('fabric') ? 12 : 11));
  return {
    name: 'Forecast', rows, merges, colFormats: table.cols.map(FORMAT_OF), widths, groupStarts: starts,
    freeze: { rows: 3, cols: 2 }, filterRow: 2, splitCol: null,
    print: { landscape: true, repeatRows: [1, 3], fitWidth: true },
  };
}

/** @param {any[][]} byPo header row first (the "Shipped by PO" list) */
export function shippedByPoLayout(byPo) {
  const [header, ...body] = byPo;
  const rows = [{ kind: 'title', values: ['Shipped by PO', ...Array(header.length - 1).fill('')] }, { kind: 'header', values: [...header] },
    ...body.map((values, i) => ({ kind: 'line', zebra: i % 2 === 1, values: [...values], tones: [] }))];
  return { name: 'Shipped by PO', rows, merges: [[0, 0, 0, header.length - 1]], colFormats: ['', '', '', 'int', 'int', 'int', 'int', 'int', '', ''], widths: [26, 8, 14, 11, 10, 10, 10, 10, 10, 40],
    freeze: { rows: 2, cols: 0 }, filterRow: 1, splitCol: null, print: { landscape: true, repeatRows: [1, 2], fitWidth: true } };
}
