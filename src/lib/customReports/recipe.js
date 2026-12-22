// customReports/recipe.js — the saved shape of a custom report ("recipe", spec §4): a version number and a list of blocks (table, KPI, bar,
// stacked bar, line, donut, flow, note), each naming its data set, columns, calculated columns (formulas saved by key, [k:qty]), filters,
// sort, groups, totals, chart, KPI and flow settings. Makes new recipes and blocks, upgrades old ones (migrateRecipe), lists what no longer
// fits the data sets ("Column missing: X – pick a replacement", never a crash) and holds the 7 starter templates.
// Depends on: formula (parse check), customReports/formulaText. Used by: report builder and viewer, storage (recipe saved as JSON).
import { parseFormula } from '../formula.js';
import { formulaKeys } from './formulaText.js';

export const RECIPE_V = 1;
export const BLOCK_KINDS = ['table', 'kpi', 'bar', 'stack', 'line', 'pie', 'flow', 'note'];
export const CHART_KINDS = ['bar', 'stack', 'line', 'pie'];
export const SIZES = ['S', 'M', 'L'];
export const FILTER_OPS = ['in', '=', '<>', '<', '>', 'between', 'blank', 'notblank', 'contains', 'withinDays'];

/**
 * Column key renames per data set version, used to upgrade saved blocks: { [dataset]: { [newVersion]: { oldKey: 'newKey' } } }.
 * Empty while every set is at version 1; add an entry (and bump the set's version) when a data set renames a column.
 */
export const DATASET_RENAMES = {};

let seq = 0;
const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** an empty report */
export const newRecipe = () => ({ v: RECIPE_V, blocks: [] });

/** a new block with every field present; tables are wide, KPIs small, charts medium */
export function newBlock(kind = 'table', dataset = null) {
  const k = BLOCK_KINDS.includes(kind) ? kind : 'table';
  return {
    id: newId('b'), kind: k, size: k === 'table' || k === 'note' ? 'L' : k === 'kpi' ? 'S' : 'M',
    dataset: k === 'note' ? null : dataset, datasetV: 1, params: {},
    columns: [], calc: [], filters: [], sort: [], group: [], agg: {}, grandTotal: k === 'table',
    chart: { x: null, series: [] }, kpi: { measure: null, agg: null }, flow: { stages: [] }, text: '',
  };
}

const arr = (v) => (Array.isArray(v) ? v : []);
const keyItem = (c) => (typeof c === 'string' ? { key: c } : c && typeof c === 'object' ? c : null);

// rename column keys everywhere in one block (map old → new)
function renameKeys(b, map) {
  const r = (k) => (typeof k === 'string' && Object.hasOwn(map, k) ? map[k] : k);
  b.columns = b.columns.map((c) => ({ ...c, key: r(c.key) }));
  b.calc = b.calc.map((c) => ({ ...c, formula: String(c.formula ?? '').replace(/\[k:([^\]]+)\]/g, (m, k) => `[k:${r(k.trim())}]`) }));
  b.filters = b.filters.map((f) => ({ ...f, key: r(f.key) }));
  b.sort = b.sort.map((s) => ({ ...s, key: r(s.key) }));
  b.group = b.group.map(r);
  b.agg = Object.fromEntries(Object.entries(b.agg).map(([k, v]) => [r(k), v]));
  b.chart = { ...b.chart, x: r(b.chart.x), series: b.chart.series.map(r) };
  b.kpi = { ...b.kpi, measure: r(b.kpi.measure) };
  b.flow = { ...b.flow, stages: b.flow.stages.map(r) };
}

/**
 * Brings any saved recipe (object or JSON text, old or missing fields) up to RECIPE_V, with every block field present and column keys
 * renamed to their data set's current version. Never changes its input.
 * @param {object|string|null} r @param {object} [renames] DATASET_RENAMES shape
 */
export function migrateRecipe(r, renames = DATASET_RENAMES) {
  let src = r;
  if (typeof src === 'string') { try { src = JSON.parse(src); } catch { src = null; } }
  if (!src || typeof src !== 'object') return newRecipe();
  src = JSON.parse(JSON.stringify(src));
  const v = Number(src.v);
  const out = { ...src, v: Number.isInteger(v) && v > RECIPE_V ? v : RECIPE_V, blocks: [] };
  for (const raw of arr(src.blocks)) {
    if (!raw || typeof raw !== 'object') continue;
    const base = newBlock(raw.kind, raw.dataset ?? null);
    const b = { ...base, ...raw, id: raw.id || base.id, kind: base.kind };
    b.size = SIZES.includes(b.size) ? b.size : base.size;
    b.datasetV = Number.isInteger(Number(raw.datasetV)) && Number(raw.datasetV) >= 1 ? Number(raw.datasetV) : 1;
    b.params = raw.params && typeof raw.params === 'object' ? raw.params : {};
    b.columns = arr(raw.columns).map(keyItem).filter((c) => c?.key);
    b.calc = arr(raw.calc).filter((c) => c && c.id).map((c) => ({ ...c, label: c.label ?? c.id, formula: String(c.formula ?? '') }));
    b.filters = arr(raw.filters).filter((f) => f && f.key).map((f) => ({ ...f, op: f.op ?? 'in', value: f.value ?? (f.op === 'in' || !f.op ? [] : null) }));
    b.sort = arr(raw.sort).map(keyItem).filter((s) => s?.key).map((s) => ({ key: s.key, dir: s.dir === 'desc' ? 'desc' : 'asc' }));
    b.group = arr(raw.group).map((g) => (typeof g === 'string' ? g : g?.key)).filter(Boolean);
    b.agg = raw.agg && typeof raw.agg === 'object' ? raw.agg : {};
    b.grandTotal = raw.grandTotal === undefined ? base.grandTotal : !!raw.grandTotal;
    b.chart = { x: raw.chart?.x ?? null, series: arr(raw.chart?.series).map((s) => (typeof s === 'string' ? s : s?.key)).filter(Boolean) };
    b.kpi = { ...(raw.kpi ?? {}), measure: raw.kpi?.measure ?? null, agg: raw.kpi?.agg ?? null };
    b.flow = { stages: arr(raw.flow?.stages).map((s) => (typeof s === 'string' ? s : s?.key)).filter(Boolean) };
    b.text = typeof raw.text === 'string' ? raw.text : '';
    const steps = renames?.[b.dataset] ?? {};
    for (const nv of Object.keys(steps).map(Number).filter((n) => n > b.datasetV).sort((x, y) => x - y)) {
      renameKeys(b, steps[nv]);
      b.datasetV = nv;
    }
    out.blocks.push(b);
  }
  return out;
}

/**
 * What in a recipe no longer fits the data sets. Each problem: { blockId, key?, message }.
 * @param {object} r a (migrated) recipe @param {{[key:string]: {label, ready?, columns:{key,label,unit?,type}[]}}} datasets
 * @returns {{blockId:string|null, key?:string, message:string}[]}
 */
export function checkRecipe(r, datasets = {}) {
  const problems = [];
  if (!r || typeof r !== 'object') return [{ blockId: null, message: 'This report could not be read – make it again or ask the owner' }];
  if (Number(r.v) > RECIPE_V) problems.push({ blockId: null, message: 'This report was saved by a newer version of the app – reload the page' });
  for (const b of arr(r.blocks)) {
    const add = (message, key) => { if (!problems.some((p) => p.blockId === b.id && p.message === message)) problems.push({ blockId: b.id, ...(key ? { key } : {}), message }); };
    if (!BLOCK_KINDS.includes(b.kind)) { add(`Unknown block kind: ${b.kind}`); continue; }
    if (b.kind === 'note') continue;
    const ds = datasets[b.dataset];
    if (!ds) { add(b.dataset ? `Data set missing: ${b.dataset} – pick another` : 'Pick a data set'); continue; }
    if (ds.ready === false) add(`Data set not ready yet: ${ds.label ?? b.dataset}`);
    const calcIds = new Set(arr(b.calc).map((c) => c.id));
    const known = new Map(ds.columns.map((c) => [c.key, c]));
    const shownLabel = (k) => arr(b.columns).find((c) => c.key === k)?.label ?? arr(b.calc).find((c) => c.id === k)?.label ?? k;
    const need = (k) => { if (k && !known.has(k) && !calcIds.has(k)) add(`Column missing: ${shownLabel(k)} – pick a replacement`, k); };
    arr(b.columns).forEach((c) => need(c.key));
    arr(b.filters).forEach((f) => need(f.key));
    arr(b.sort).forEach((s) => need(s.key));
    arr(b.group).forEach(need);
    Object.keys(b.agg ?? {}).forEach(need);
    if (arr(b.group).length > 2) add('Only 2 group levels can be used');
    for (const f of arr(b.filters)) if (!FILTER_OPS.includes(f.op)) add(`Unknown filter: ${f.op}`, f.key);
    for (const c of arr(b.calc)) {
      try { parseFormula(c.formula); } catch (e) { add(`${c.label ?? c.id}: ${e.message}`, c.id); }
      formulaKeys(c.formula).forEach(need);
    }
    if (CHART_KINDS.includes(b.kind)) {
      if (!b.chart?.x) add('Pick what the chart shows along the bottom'); else need(b.chart.x);
      if (!arr(b.chart?.series).length) add('Pick at least one figure for the chart');
      arr(b.chart?.series).forEach(need);
      if (b.kind === 'pie' && arr(b.chart?.series).length > 1) add('A donut shows one figure – pick one');
    }
    if (b.kind === 'kpi') { if (!b.kpi?.measure) add('Pick the figure for the KPI'); else need(b.kpi.measure); }
    if (b.kind === 'flow') {
      const st = arr(b.flow?.stages);
      if (st.length < 2) add('A flow needs at least 2 stages');
      st.forEach(need);
      const units = new Set(st.filter((k) => known.has(k)).map((k) => known.get(k).unit ?? 'row unit'));
      if (units.size > 1) add('Flow stages must all be in the same unit');
    }
  }
  return problems;
}

// ---------- starter templates (spec §2, new feature 1) ----------

const col = (key, label, more = {}) => ({ key, ...(label ? { label } : {}), ...more });
const block = (kind, dataset, more) => ({ ...newBlock(kind, dataset), ...more });
/** Achievement % = shipped ÷ due, a ratio column (its totals are the formula over the totals). In the table a style with nothing due shows "–"
 * and, by the ÷0 rule, stays out of the totals. The KPI must equal "Shipped till today" ÷ "Due till today" beside it, so there IF() turns a
 * style's ÷0 into 0 and the KPI is Σ shipped ÷ Σ due over every row (early shipments and "Not in app" included). */
const achieved = () => ({ id: 'c1', label: 'Achievement %', formula: 'DIVIDE([k:shippedTillToday],[k:dueTillToday])', fmt: 'pct' });
const achievedAll = () => ({ id: 'c1', label: 'Achievement %', formula: 'IF([k:dueTillToday],DIVIDE([k:shippedTillToday],[k:dueTillToday]),0)', fmt: 'pct' });

/**
 * The 7 starter templates as recipes, each with its template id, a suggested title and host tab. Fresh copies on every call
 * (block ids b1…, calc ids c1…, so a copy is ready to save).
 */
export function templates() {
  const list = [
    { id: 'fabric-short-by-week', title: 'Fabric short by ship week', tab: 'received', blocks: [
      block('table', 'fabricByLine', {
        id: 'b1', size: 'L',
        columns: ['material', 'description', 'unit', 'shipWeek', 'styleName', 'poNo', 'itemNo', 'colour', 'fabricQty', 'received', 'balance', 'expected'].map((k) => col(k)),
        filters: [{ key: 'balance', op: '>', value: 0 }],
        sort: [{ key: 'material', dir: 'asc' }, { key: 'shipWeek', dir: 'asc' }, { key: 'balance', dir: 'desc' }],
        group: ['material', 'shipWeek'], agg: { fabricQty: 'sum', received: 'sum', balance: 'sum' }, grandTotal: false,
      }),
    ] },
    { id: 'cut-vs-order', title: 'Cut vs order', tab: 'daily', blocks: [
      block('table', 'orderLines', {
        id: 'b1', size: 'L',
        columns: ['styleName', 'colorDesc', 'poNo', 'country', 'qty', 'cut', 'cutBalance'].map((k) => col(k)).concat(col('c1')),
        calc: [{ id: 'c1', label: 'Cut %', formula: 'DIVIDE([k:cut],[k:qty])', fmt: 'pct' }],
        sort: [{ key: 'styleName', dir: 'asc' }],
        group: ['styleName', 'colorDesc'], agg: { qty: 'sum', cut: 'sum', cutBalance: 'sum' }, grandTotal: true,
      }),
      block('bar', 'orderLines', { id: 'b2', size: 'L', chart: { x: 'styleName', series: ['qty', 'cut'] } }),
    ] },
    { id: 'open-qty-country-week', title: 'Open qty by country × ship week', tab: 'shipments', blocks: [
      // on the buyer plan lines, so every week equals the Shipments file (owner check 1): Destination country × ship week (Proposed IHOD)
      block('table', 'shipmentLines', {
        id: 'b1', size: 'L', params: { basis: 'proposed' },
        columns: ['shipWeek', 'country', 'poNo', 'itemNo', 'seq', 'soNo', 'styleName', 'destination', 'proposedIhod', 'orderQty', 'risk'].map((k) => col(k)),
        sort: [{ key: 'shipWeek', dir: 'asc' }, { key: 'country', dir: 'asc' }, { key: 'proposedIhod', dir: 'asc' }],
        group: ['shipWeek', 'country'], agg: { orderQty: 'sum', poNo: 'countDistinct' }, grandTotal: true,
      }),
      block('bar', 'shipmentLines', { id: 'b2', size: 'L', params: { basis: 'proposed' }, chart: { x: 'shipWeek', series: ['orderQty'] } }),
    ] },
    { id: 'shipment-risk-this-next-week', title: 'Shipment risk this/next week', tab: 'shipments', blocks: [
      block('kpi', 'shipmentLines', {
        id: 'b1', size: 'S',
        filters: [{ key: 'shipWeek', op: 'withinDays', value: [-6, 7] }, { key: 'risk', op: '<>', value: 'OK' }],
        kpi: { measure: 'orderQty', agg: 'sum', label: 'Qty at risk, this + next week' },
      }),
      block('kpi', 'shipmentLines', {
        id: 'b2', size: 'S',
        filters: [{ key: 'shipWeek', op: 'withinDays', value: [-6, 7] }, { key: 'risk', op: '<>', value: 'OK' }],
        kpi: { measure: 'poNo', agg: 'countDistinct', label: 'POs at risk' },
      }),
      block('table', 'shipmentLines', {
        id: 'b3', size: 'L',
        columns: ['shipWeek', 'proposedIhod', 'soNo', 'styleName', 'poNo', 'itemNo', 'seq', 'destination', 'orderQty', 'risk', 'buyerRemarks'].map((k) => col(k)),
        filters: [{ key: 'shipWeek', op: 'withinDays', value: [-6, 7] }],
        sort: [{ key: 'shipWeek', dir: 'asc' }, { key: 'proposedIhod', dir: 'asc' }],
        group: ['shipWeek', 'risk'], agg: { orderQty: 'sum' }, grandTotal: true,
      }),
    ] },
    { id: 'weekly-kpi', title: 'Weekly KPI', tab: 'today', blocks: [
      ...[['qty', 'sum', 'Order qty this week'], ['cut', 'sum', 'Cut (allocated) this week'], ['sew', 'sum', 'Sewing input (allocated) this week'], ['poNo', 'countDistinct', 'POs this week']]
        .map(([measure, agg, label], i) => block('kpi', 'orderLines', { id: `b${i + 1}`, size: 'S', filters: [{ key: 'shipWeek', op: 'withinDays', value: [-6, 0] }], kpi: { measure, agg, label } })),
      block('flow', 'orderLines', { id: 'b5', size: 'M', filters: [{ key: 'shipWeek', op: 'withinDays', value: [-6, 0] }], flow: { stages: ['qty', 'cut', 'sew'] } }),
      block('line', 'orderLines', { id: 'b6', size: 'M', filters: [{ key: 'shipWeek', op: 'withinDays', value: [-28, 56] }], chart: { x: 'shipWeek', series: ['qty', 'cut', 'sew'] } }),
    ] },
    { id: 'print-emb-out-vs-in', title: 'Print/Emb out vs in', tab: 'daily', blocks: [
      block('table', 'progress', {
        id: 'b1', size: 'L', params: { mode: 'latest' },
        columns: ['soNo', 'styleName', 'colour', 'printIn', 'printOut', 'embIn', 'embOut'].map((k) => col(k)).concat(col('c1'), col('c2')),
        calc: [{ id: 'c1', label: 'At print (in − out)', formula: '[k:printIn]-[k:printOut]', fmt: 'int' }, { id: 'c2', label: 'At emb (in − out)', formula: '[k:embIn]-[k:embOut]', fmt: 'int' }],
        sort: [{ key: 'styleName', dir: 'asc' }, { key: 'colour', dir: 'asc' }],
        group: ['styleName'], agg: { printIn: 'sum', printOut: 'sum', embIn: 'sum', embOut: 'sum' }, grandTotal: true,
      }),
      block('bar', 'progress', { id: 'b2', size: 'L', params: { mode: 'latest' }, chart: { x: 'styleName', series: ['printIn', 'printOut', 'embIn', 'embOut'] } }),
    ] },
    // the owner's "this month shipment forecast vs actual shipment till today": on the Forecast tab, whose screen holds the same plan and shipped
    // figures by month; no month param, so it is always the month of today
    { id: 'month-forecast-vs-shipped', title: 'This month: forecast vs shipped', tab: 'forecast', blocks: [
      ...[['forecastQty', 'Forecast this month'], ['dueTillToday', 'Due till today'], ['shippedTillToday', 'Shipped till today']]
        .map(([measure, label], i) => block('kpi', 'forecastVsShipped', { id: `b${i + 1}`, size: 'S', kpi: { measure, agg: 'sum', label, fmt: 'int' } })),
      block('kpi', 'forecastVsShipped', { id: 'b4', size: 'S', calc: [achievedAll()], kpi: { measure: 'c1', agg: null, label: 'Achievement % (shipped ÷ due)', fmt: 'pct' } }),
      block('kpi', 'forecastVsShipped', { id: 'b5', size: 'S', kpi: { measure: 'behindToday', agg: 'sum', label: 'Behind today', fmt: 'int' } }),
      block('bar', 'forecastVsShipped', { id: 'b6', size: 'L', title: 'Due till today vs shipped, by style', chart: { x: 'styleName', series: ['dueTillToday', 'shippedTillToday'] } }),
      block('table', 'forecastVsShipped', {
        id: 'b7', size: 'L', calc: [achieved()],
        columns: [col('soNo'), col('styleName'), col('poNos'),
          ...['forecastQty', 'dueTillToday', 'shippedTillToday', 'excess', 'short', 'balanceMonth', 'behindToday'].map((k) => col(k, null, { fmt: 'int' })),
          col('c1', null, { fmt: 'pct' }), col('pricePcs', null, { fmt: 'dec2' }), col('forecastValue', null, { fmt: 'int' }), col('shippedValue', null, { fmt: 'int' })],
        sort: [{ key: 'soNo', dir: 'asc' }, { key: 'styleName', dir: 'asc' }],
        group: ['soNo'], agg: { pricePcs: 'avg' }, grandTotal: true,
      }),
    ] },
    // the owner's "shipments of a month: shipped and balance per style, with its sewing input and input balance" (22 Dec 2026): a sub-tab of the Forecast tab.
    // No month param = the month of today; the report's Month box (in Edit) picks another one.
    { id: 'month-ship-sewing', title: 'Month: shipped and sewing input', tab: 'forecast', blocks: [
      ...[['forecastQty', 'Forecast this month'], ['shippedTillToday', 'Shipped till today'], ['balanceMonth', 'Balance of month'], ['sewInput', 'Sewing input (these styles)'], ['inputBalance', 'Input balance (these styles)']]
        .map(([measure, label], i) => block('kpi', 'forecastVsShipped', { id: `b${i + 1}`, size: 'S', kpi: { measure, agg: 'sum', label, fmt: 'int' } })),
      block('table', 'forecastVsShipped', {
        id: 'b6', size: 'L',
        columns: [col('soNo'), col('styleName'), ...['forecastQty', 'shippedTillToday', 'balanceMonth', 'orderQty', 'sewInput', 'inputBalance'].map((k) => col(k, null, { fmt: 'int' }))],
        sort: [{ key: 'soNo', dir: 'asc' }, { key: 'styleName', dir: 'asc' }],
        group: ['soNo'], grandTotal: true,
      }),
    ] },
  ];
  return list.map(({ id, title, tab, blocks }) => ({ v: RECIPE_V, templateId: id, title, tab, blocks }));
}
