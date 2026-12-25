// reports/run.js — works out every block of a report: reads each block's data set (once per session, see reportData.js) and runs the engine
// (table / KPI / chart / Flow). The viewer, the builder's live preview and the Excel download all use these results, so they show the same
// numbers. A block that fails gets { error } and the others still show.
// Depends on: reportData, lib/customReports/engine, lib/customReports/datasets. Used by: reports/viewer.js, reports/builder.js, reports/drill.js.
import { loadDataset, todayIso } from '../reportData.js';
import { runTable, runKpi, runChart, runFlow } from '../../lib/customReports/engine.js';
import { DATASETS } from '../../lib/customReports/datasets.js';
import { CHART_KINDS } from '../../lib/customReports/recipe.js';

let weekStartRead = null;
/** the app's ship-week start (Settings), read once; Monday when it cannot be read */
export function weekStartOf(db) {
  weekStartRead ??= Promise.resolve().then(() => db.getWeekStart()).catch(() => 1);
  return weekStartRead;
}
export const forgetWeekStart = () => { weekStartRead = null; };

/** does this data set have a Month parameter (so the viewer's month picker applies to it)? */
export const hasMonth = (dataset) => !!DATASETS[dataset]?.params?.some((p) => p.key === 'month');

/** the data set columns plus the block's calculated columns (label, type N until worked out) — for pickers and filters in words */
export function blockColumns(block, setColumns = DATASETS[block?.dataset]?.columns ?? []) {
  const calc = (block?.calc ?? []).map((c) => ({ key: c.id, label: c.label || c.id, type: 'N', calc: true, formula: c.formula, fmt: c.fmt }));
  return [...setColumns.filter((c) => !calc.some((x) => x.key === c.key)), ...calc];
}

/** the block as the engine should see it: saved filters plus the viewer's own (unsaved) ▾ filters */
export const withExtra = (block, extra) => (extra?.length ? { ...block, filters: [...(block.filters ?? []), ...extra] } : block);

/** one block's model from rows already read */
export function modelOf(block, rows, columns, opts) {
  if (block.kind === 'table') return runTable(block, rows, columns, opts);
  if (block.kind === 'kpi') return runKpi(block, rows, columns, opts);
  if (block.kind === 'flow') return runFlow(block, rows, columns, opts);
  if (CHART_KINDS.includes(block.kind)) return runChart(block, rows, columns, opts);
  return null;
}

/**
 * Works out all blocks. @param {object[]} blocks @param {object} db @param {{extra?:{[id]:object[]}, params?:{month?:string}}} [opt]
 * `params.month` ('YYYY-MM', the viewer's month picker, never saved) replaces the month of every block whose data set has a Month parameter.
 * @returns {Promise<{[id:string]: {model, columns, rows, setColumns, asOf, rowCount, warnings, opts, error?}}>}
 */
export async function runBlocks(blocks, db, { extra = {}, params = {} } = {}) {
  const weekStart = await weekStartOf(db);
  const opts = { today: todayIso(), weekStart };
  const out = {};
  await Promise.all((blocks ?? []).map(async (b) => {
    if (b.kind === 'note') { out[b.id] = { model: null }; return; }
    if (!b.dataset || !DATASETS[b.dataset]) { out[b.id] = { error: new Error(b.dataset ? `Data set missing: ${b.dataset}` : 'Pick a data set'), columns: [] }; return; }
    try {
      const over = params.month && hasMonth(b.dataset) ? { month: params.month } : {};
      const data = await loadDataset(b.dataset, { ...b.params, ...over }, db);
      const eff = withExtra(b, extra[b.id]);
      const model = modelOf(eff, data.rows, data.columns, opts);
      out[b.id] = { model, columns: blockColumns(b, data.columns), rows: data.rows, setColumns: data.columns, asOf: data.asOf, rowCount: data.rowCount, warnings: data.warnings, opts };
    } catch (error) {
      out[b.id] = { error, columns: blockColumns(b) };
    }
  }));
  return out;
}
