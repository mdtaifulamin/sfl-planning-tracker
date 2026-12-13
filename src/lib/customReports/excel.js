// excel.js — the Excel download of a custom report, as plain layouts for styledWorkbookBlob (src/browser/styledExcel.js; layout shape as in
// src/lib/sheetLayout.js). One sheet per table block — the same cells as the screen model (group rows folded with outline levels, subtotals
// bold, grand total, the screen's number formats, DIV0 written as a grey '–', header row frozen) — plus a "Summary" sheet with the KPI values,
// each chart's numbers and each Flow's stages. Subtotals and the grand total of Sum / Avg / Count / Min / Max columns are SUBTOTAL formulas over
// their own rows (cached result = the screen figure), so SUBTOTAL skips the inner subtotals and a column sum never doubles; count-once,
// count-distinct and ratio totals stay values. Formats match the screen: "05 Dec 2026", "50%" / "55.5%". Every sheet starts with the report name, the tab, the filters in words and "Data as of …",
// and ends with "Downloaded by <name>, <date time> · Square Fashions planning tracker".
// Depends on: src/lib/customReports/chartMath.js (category / number text). Used by: the report viewer's Excel button (src/browser/reports/).

import { categoryText } from './chartMath.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const TAB_LABELS = { today: 'Today', orders: 'Orders', preproduction: 'Pre-production', received: 'Fabric received', store: 'Store stock', shipments: 'Shipments file', forecast: 'Forecast', shipped: 'Daily shipped', daily: 'Daily uploads' };
const KIND_NAMES = { bar: 'Bar chart', stack: 'Stacked bar chart', line: 'Line chart', pie: 'Donut chart', flow: 'Flow', kpi: 'KPI', table: 'Table' };
const CHART_KINDS = new Set(['bar', 'stack', 'line', 'pie']);
const isDiv0 = (v) => v !== null && typeof v === 'object' && String(v) === '–';
const isMixed = (v) => v !== null && typeof v === 'object' && v.mixed === true;
const pad = (n) => String(n).padStart(2, '0');
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const XL_FMT = { int: 'int', dec1: 'dec1', dec2: 'dec2', pct: 'pct', date: 'dateLong', text: '' };
/** the screen shows a per cent with 0 or 1 decimal ("50%", "55.5%"): the Excel format of one value follows it */
const pctFmt = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.round(v * 1000) % 10 !== 0 ? 'pct1' : 'pct0');
/** SUBTOTAL function numbers of the engine's totals (they skip text such as '–', blanks and other SUBTOTAL cells, as the engine does) */
const SUBTOTAL_FN = { sum: 9, avg: 1, min: 5, max: 4 };
const colLetter = (i) => { let n = i + 1, t = ''; while (n) { const m = (n - 1) % 26; t = String.fromCharCode(65 + m) + t; n = Math.floor((n - 1) / 26); } return t; };
/** the SUBTOTAL function of a model column, or null when its total must stay a value (count distinct, ratio, counted once, calc text) */
function subtotalFn(c) {
  if (c.once || !c.agg) return null;
  if (c.agg === 'count') return c.type === 'N' ? 2 : 3;
  return c.type === 'N' ? SUBTOTAL_FN[c.agg] ?? null : null;
}
/** for each body entry that is a total: the first and last body index of the rows it adds up (its group, or everything for the grand total) */
function totalRanges(body) {
  const out = new Map();
  const first = new Map();   // group path (and each of its prefixes) → the body index where that group starts
  body.forEach((e, i) => {
    const p = e.groupPath ?? [];
    for (let d = 1; d <= p.length; d++) { const k = p.slice(0, d).join('\u0001'); if (!first.has(k)) first.set(k, i); }
    if (e.kind === 'sub') out.set(i, [first.get(p.join('\u0001')), i - 1]);
    if (e.kind === 'grand') out.set(i, [0, i - 1]);
  });
  return out;
}

/** '13-Dec 14:20' (local time) — the stamp under the report title */
export function stampTime(when) {
  const d = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()}-${MON[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** '13-Dec-2026 14:20' (local time) — the download time in the footer */
export function footerTime(when) {
  const d = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()}-${MON[d.getMonth()]}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** "Data as of 13-Dec 14:20 · 1,284 rows · 2 filters" */
export function stampText(asOf, rowCount, filterCount = 0) {
  const parts = [`Data as of ${stampTime(asOf) || '–'}`];
  if (typeof rowCount === 'number') parts.push(`${fmtInt(rowCount)} ${rowCount === 1 ? 'row' : 'rows'}`);
  if (filterCount) parts.push(`${filterCount} ${filterCount === 1 ? 'filter' : 'filters'}`);
  return parts.join(' · ');
}
/** "Downloaded by Rahim, 13-Dec-2026 14:20 · Square Fashions planning tracker" */
export const footerText = (userName, now) => `Downloaded by ${userName || 'unknown user'}, ${footerTime(now ?? new Date())} · Square Fashions planning tracker`;

// ---------- filters in words ----------

const valueWords = (v, type) => {
  if (v === null || v === undefined || v === '') return '(blank)';
  if (type === 'D' || /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return categoryText(v);
  return String(v);
};
/** one filter as words, e.g. "Country is UK or PK", "Ship week from 7-Dec-26 to 28-Dec-26", "IHOD within 14 days" */
export function filterInWords(f, columns = []) {
  const col = columns.find((c) => c.key === f.key);
  const L = col?.label ?? f.key;
  const t = col?.type;
  const list = Array.isArray(f.value) ? f.value : [f.value];
  const one = valueWords(list[0], t);
  switch (f.op) {
    case 'in': {
      const shown = list.slice(0, 5).map((v) => valueWords(v, t));
      if (!list.length) return `${L} is (nothing picked)`;
      return `${L} is ${shown.join(' or ')}${list.length > 5 ? ` or ${list.length - 5} more` : ''}`;
    }
    case '=': return `${L} is ${one}`;
    case '<>': return `${L} is not ${one}`;
    case '<': return `${L} ${t === 'D' ? 'before' : 'less than'} ${one}`;
    case '>': return `${L} ${t === 'D' ? 'after' : 'more than'} ${one}`;
    case 'between': return `${L} from ${valueWords(list[0], t)} to ${valueWords(list[1], t)}`;
    case 'blank': return `${L} is blank`;
    case 'notblank': return `${L} is not blank`;
    case 'contains': return `${L} contains "${list[0] ?? ''}"`;
    case 'withinDays': return `${L} within ${list[0]} days of today`;
    default: return `${L} ${f.op} ${one}`;
  }
}
/** all of a block's filters as one line: "Country is UK; Ship week from …" or "none" */
export const filtersInWords = (filters, columns) => (filters?.length ? filters.map((f) => filterInWords(f, columns)).join('; ') : 'none');

// ---------- cells ----------

/** a model value as an Excel cell: numbers and ISO dates stay, blank → '', DIV0 → grey '–', mixed units → grey text */
export function cellValue(v) {
  if (isDiv0(v)) return { value: '–', tone: 'grey' };
  if (isMixed(v)) return { value: 'mixed units', tone: 'grey' };
  if (v === null || v === undefined) return { value: '' };
  if (typeof v === 'number' || typeof v === 'string') return { value: v };
  if (typeof v === 'boolean') return { value: v ? 'Yes' : 'No' };
  return { value: String(v) };
}
const fmtOfColumn = (c) => (c.fmt ? XL_FMT[c.fmt] ?? '' : c.type === 'N' ? 'dec2' : c.type === 'D' ? 'dateLong' : '');
const widthOf = (c) => (c.width ? Math.max(6, Math.min(60, Math.round(c.width / 7))) : c.type === 'T' ? 18 : c.type === 'D' ? 11 : 12);

/** the Excel row kind of a model body row */
const KIND = { row: 'line', sub: 'sub', grand: 'total' };

/** outline level so Excel can fold groups: detail rows sit under every group, a subtotal one level above its own rows, the grand total at 0 */
export function outlineOf(entry, groupCount) {
  if (!groupCount || entry.kind === 'grand') return 0;
  if (entry.kind === 'row') return groupCount;
  const depth = entry.groupPath?.length ?? entry.level ?? 1;
  return Math.max(0, Math.min(groupCount, depth) - 1);
}

/** a block's title for headings and sheet names */
export const blockTitle = (block, n) => block.title?.trim() || `${KIND_NAMES[block.kind] ?? 'Block'} ${n}`;

const unwrap = (r) => (r && typeof r === 'object' && ('model' in r || 'error' in r) ? r : { model: r });
const head = (report, info, width, subtitle) => {
  const blank = () => Array(width).fill('');
  const line = (kind, text) => { const v = blank(); v[0] = text; return { kind, values: v }; };
  return { blank, line, title: line('title', subtitle ? `${report.title} – ${subtitle}` : report.title) };
};
const mergeRows = (rows, width) => (width > 1 ? rows.map((r, i) => [r, i]).filter(([r]) => r.kind === 'title' || r.kind === 'info').map(([, i]) => [i, 0, i, width - 1]) : []);

/**
 * One table block as a sheet.
 * @param result { model (runTable), columns? (all column meta, for filter words), error? }
 */
export function tableLayout(report, block, result, info = {}, name = 'Table') {
  const { model, columns: allCols, error } = unwrap(result);
  const cols = model?.columns ?? [];
  const width = Math.max(1, cols.length);
  const H = head(report, info, width, block.title?.trim() || null);
  const rows = [H.title];
  rows.push(H.line('info', `Tab: ${info.tabLabel ?? TAB_LABELS[report.tab] ?? report.tab ?? ''}`));
  rows.push(H.line('info', `Filters: ${filtersInWords(block.filters, allCols ?? cols)}`));
  rows.push(H.line('info', stampText(info.asOf ?? result?.asOf, model?.rowCount, block.filters?.length ?? 0)));
  if (error || !model) {
    rows.push(H.line('info', `Could not build this table: ${error?.message ?? error ?? 'no data'}`));
  } else if (model.preview) {
    const n = model.body.filter((b) => b.kind === 'row').length;
    rows.push(H.line('info', `Preview: first ${fmtInt(n)} ${n === 1 ? 'row' : 'rows'} – totals hidden`));
  }
  rows.push({ kind: 'gap', values: H.blank() });
  const headerAt = rows.length;
  rows.push({ kind: 'header', values: cols.length ? cols.map((c) => c.label ?? c.key) : [''] });
  const colFormats = cols.map(fmtOfColumn);
  const groups = Math.min(2, block.group?.length ?? 0);
  const body = model?.body ?? [];
  const firstBodyRow = rows.length + 1;   // 1-based sheet row of body[0]
  const ranges = totalRanges(body);
  const fns = cols.map(subtotalFn);
  body.forEach((entry, k) => {
    const fmts = [];
    const tones = [];
    const values = cols.map((c, i) => {
      let v = entry.values?.[c.key];
      if (i === 0 && entry.kind !== 'row' && (v === null || v === undefined || v === '') && entry.label) v = entry.label;
      const cell = cellValue(v);
      if (cell.tone) tones[i] = cell.tone;
      if (typeof cell.value === 'number' && (colFormats[i] === 'dateLong' || colFormats[i] === '')) fmts[i] = 'int';   // a count of a text / date column
      if (typeof cell.value === 'string' && colFormats[i] === 'dateLong' && !/^\d{4}-\d{2}-\d{2}$/.test(cell.value)) fmts[i] = '';  // a label in a date column
      if (colFormats[i] === 'pct' && typeof cell.value === 'number') fmts[i] = pctFmt(cell.value);
      return cell.value;
    });
    const row = { kind: KIND[entry.kind] ?? 'line', values, tones };
    const range = ranges.get(k);
    if (range && range[1] >= range[0]) {
      cols.forEach((c, i) => {
        if (!fns[i] || typeof values[i] !== 'number' || (i === 0 && entry.label && values[i] === entry.label)) return;
        const L = colLetter(i);
        (row.formulas ??= {})[i] = { formula: `SUBTOTAL(${fns[i]},${L}${firstBodyRow + range[0]}:${L}${firstBodyRow + range[1]})`, result: values[i] };
      });
    }
    if (fmts.length) row.fmts = fmts;
    const outline = outlineOf(entry, groups);
    if (outline) row.outline = outline;
    rows.push(row);
  });
  rows.push({ kind: 'gap', values: H.blank() });
  if (model?.div0Rows) rows.push(H.line('info', `${fmtInt(model.div0Rows)} ${model.div0Rows === 1 ? 'row' : 'rows'} divided by zero (shown as –, left out of totals)`));
  for (const n of model?.notes ?? []) rows.push(H.line('info', `ⓘ ${n}`));
  for (const w of model?.warnings ?? []) rows.push(H.line('info', w));
  rows.push(H.line('info', footerText(info.userName, info.now)));
  const firstW = Math.max(widthOf(cols[0] ?? { type: 'T' }), ...(model?.body ?? []).filter((b) => b.kind !== 'row' && b.label).map((b) => Math.min(40, String(b.label).length + 2)));
  return {
    name, rows, merges: mergeRows(rows, width), colFormats: cols.length ? colFormats : [''],
    widths: cols.length ? cols.map((c, i) => (i === 0 ? firstW : widthOf(c))) : [40],
    freeze: { rows: headerAt + 1, cols: 0 }, filterRow: groups ? null : headerAt, splitCol: null, plain: true,
    print: { landscape: cols.length > 6, repeatRows: [headerAt + 1, headerAt + 1], fitWidth: true },
  };
}

const guessFmt = (values) => (values.every((v) => typeof v !== 'number' || Number.isInteger(v)) ? 'int' : 'dec2');

/** the Summary sheet: KPI values, then each chart's numbers (categories down, series across), then each Flow's stages */
export function summaryLayout(report, items, info = {}) {
  const width = Math.max(3, ...items.filter((it) => CHART_KINDS.has(it.block.kind)).map((it) => 1 + (unwrap(it.result).model?.series?.length ?? 0)));
  const H = head(report, info, width, 'Summary');
  const rows = [H.title];
  rows.push(H.line('info', `Tab: ${info.tabLabel ?? TAB_LABELS[report.tab] ?? report.tab ?? ''}`));
  rows.push(H.line('info', stampText(info.asOf)));
  const row = (kind, cells, fmts = [], tones = []) => {
    const values = H.blank();
    cells.forEach((v, i) => { values[i] = v; });
    const r = { kind, values, fmts, tones };
    rows.push(r);
    return r;
  };
  const filterLine = (block, columns) => { if (block.filters?.length) rows.push(H.line('info', `Filters: ${filtersInWords(block.filters, columns)}`)); };
  const failed = (it, what) => { rows.push(H.line('info', `Could not build this ${what}: ${it.error?.message ?? it.error ?? 'no data'}`)); };

  const kpis = items.filter((it) => it.block.kind === 'kpi');
  if (kpis.length) {
    rows.push({ kind: 'gap', values: H.blank() });
    row('section', ['Key figures']);
    row('header', ['KPI', 'Value', 'Rows']);
    for (const it of kpis) {
      const { model, error } = unwrap(it.result);
      if (error || !model) { row('line', [blockTitle(it.block, it.n), 'not built'], [], [, 'grey']); continue; }
      const c = cellValue(model.value);
      row('line', [it.block.title?.trim() || model.label || blockTitle(it.block, it.n), c.value, model.count ?? ''], ['', model.fmt === 'pct' ? pctFmt(model.value) : XL_FMT[model.fmt] ?? guessFmt([model.value]), 'int'], [, c.tone]);
    }
  }
  for (const it of items) {
    const { block } = it;
    const { model, columns, error } = unwrap(it.result);
    if (CHART_KINDS.has(block.kind)) {
      rows.push({ kind: 'gap', values: H.blank() });
      row('section', [`${blockTitle(block, it.n)}${block.title ? ` (${KIND_NAMES[block.kind].toLowerCase()})` : ''}`]);
      filterLine(block, columns);
      if (error || !model) { failed({ error }, 'chart'); continue; }
      const xCol = columns?.find((c) => c.key === block.chart?.x);
      row('header', [model.xLabel ?? xCol?.label ?? block.chart?.x ?? '', ...model.series.map((s) => s.label ?? s.key)]);
      const sFmts = model.series.map((s) => XL_FMT[s.fmt] ?? guessFmt(s.values));
      model.categories.forEach((cat, i) => {
        const cells = model.series.map((s) => cellValue(s.values[i]));
        const isDate = typeof cat === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cat);
        row('line', [isDate ? cat : cat === null || cat === undefined || cat === '' ? '(blank)' : String(cat), ...cells.map((c) => c.value)], [isDate ? 'dateLong' : '', ...sFmts.map((f, j) => (f === 'pct' ? pctFmt(model.series[j].values[i]) : f))], [, ...cells.map((c) => c.tone)]);
      });
      if (model.others) rows.push(H.line('info', 'Others = the smaller categories added together.'));
    } else if (block.kind === 'flow') {
      rows.push({ kind: 'gap', values: H.blank() });
      row('section', [blockTitle(block, it.n)]);
      filterLine(block, columns);
      if (error || !model) { failed({ error }, 'flow'); continue; }
      row('header', ['Stage', 'Value', '% of first']);
      const f = guessFmt(model.map((s) => s.value));
      for (const s of model) {
        const v = cellValue(s.value), p = cellValue(s.pctOfFirst);
        row('line', [s.label, v.value, p.value], ['', f, pctFmt(s.pctOfFirst)], [, v.tone, p.tone]);
      }
    }
  }
  if (rows.length === 3) rows.push(H.line('info', 'This report has no tables, KPIs or charts to download.'));
  rows.push({ kind: 'gap', values: H.blank() });
  rows.push(H.line('info', footerText(info.userName, info.now)));
  return {
    name: 'Summary', rows, merges: mergeRows(rows, width), colFormats: H.blank(), widths: [28, ...Array(width - 1).fill(14)],
    freeze: { rows: 0, cols: 0 }, filterRow: null, splitCol: null, plain: true,
    print: { landscape: width > 6, repeatRows: null, fitWidth: true },
  };
}

/** unique sheet names of at most 31 characters, without the characters Excel refuses */
function sheetName(wanted, used) {
  const base = String(wanted).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31).trim() || 'Sheet';
  let name = base, k = 2;
  while (used.has(name.toLowerCase())) { const suffix = ` (${k++})`; name = base.slice(0, 31 - suffix.length) + suffix; }
  used.add(name.toLowerCase());
  return name;
}

/**
 * All the sheets of a report download.
 * @param report { title, tab, recipe:{ blocks } }
 * @param results { [blockId]: { model, columns?, error? } } — model = runTable / runKpi / runChart / runFlow result (a bare model works too)
 * @param info { userName, now (Date), asOf (Date|ISO), tabLabel? }
 * @returns layouts for styledWorkbookBlob(layouts): table sheets in block order, then "Summary" (when there are KPIs, charts or flows)
 */
export function reportLayouts(report, results = {}, info = {}) {
  const blocks = report.recipe?.blocks ?? [];
  const used = new Set();
  const tables = blocks.filter((b) => b.kind === 'table');
  const count = {};
  const numbered = blocks.map((b) => ({ block: b, n: (count[b.kind] = (count[b.kind] ?? 0) + 1), result: results[b.id] }));
  const summary = numbered.filter((it) => it.block.kind === 'kpi' || it.block.kind === 'flow' || CHART_KINDS.has(it.block.kind));
  if (summary.length) used.add('summary');
  const layouts = numbered.filter((it) => it.block.kind === 'table').map((it) => tableLayout(report, it.block, it.result, info,
    sheetName(it.block.title?.trim() || (tables.length === 1 ? report.title : `Table ${it.n}`), used)));
  if (summary.length || !layouts.length) layouts.push(summaryLayout(report, summary, info));
  return layouts;
}

