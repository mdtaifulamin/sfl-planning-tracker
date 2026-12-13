// reports/drill.js — the "How was this made?" drawer behind every ⓘ on a total, a bar or a KPI: what the figure is, the formula in words
// (Sum of …, counted once per …, a calculated % worked out on the totals), the filters in words, how many rows it comes from, the first
// 50 of those rows and an "Open SO" link on each. Opens from the right; Esc closes.
// Depends on: ui, reports/dialogs, lib/customReports/engine, format, excel (filters in words), formulaText. Used by: reports/blocks.js.
import { h } from '../ui.js';
import { openDialog } from './dialogs.js';
import { drillRows } from '../../lib/customReports/engine.js';
import { formatValue } from '../../lib/customReports/format.js';
import { filtersInWords } from '../../lib/customReports/excel.js';
import { toLabels } from '../../lib/customReports/formulaText.js';
import { CHART_KINDS } from '../../lib/customReports/recipe.js';

export const DRILL_ROWS = 50;
const AGG_WORDS = { sum: 'Sum of', count: 'Count of', countDistinct: 'Count of different', avg: 'Average of', min: 'Smallest', max: 'Largest' };

/** "Sum of Order qty" / the formula of a calculated column, in words */
export function howMade(col, agg, allColumns) {
  const meta = allColumns.find((c) => c.key === col.key) ?? col;
  const parts = [];
  if (meta.calc || col.calc) {
    const f = toLabels(meta.formula ?? '', allColumns);
    parts.push(agg === 'ratio' || !agg ? `${f} – worked out on the totals of the group` : `${AGG_WORDS[agg] ?? agg} ${f}`);
  } else parts.push(`${AGG_WORDS[agg ?? 'sum'] ?? agg} ${meta.label ?? col.label}`);
  if (meta.onceKey && agg !== 'count' && agg !== 'countDistinct') parts.push('each line counted once, even when it repeats on several rows');
  if (meta.allocated) parts.push('allocated: the colour\'s total split over its lines in fill order');
  if (meta.unit && meta.unit !== 'row') parts.push(`unit: ${meta.unit}`);
  return parts.join(' · ');
}

const KIND_WORD = { table: 'Table', kpi: 'KPI', bar: 'Bar chart', stack: 'Stacked bar chart', line: 'Line chart', pie: 'Donut chart', flow: 'Flow' };

/**
 * @param {{block:object, result:object, groupPath?:string[], figure?:string, measures?:{col, agg, value, fmt}[], label?:string}} o
 *   block = the block as worked out (with the viewer's own filters); result = runBlocks() entry; measures = the figures to explain
 */
export function openDrill({ block, result, groupPath = [], figure, measures = [], label }) {
  const all = result.columns ?? [];
  let rows = [];
  let err = null;
  try { rows = drillRows(block, result.rows ?? [], result.setColumns ?? [], groupPath, result.opts ?? {}); } catch (e) { err = e; }
  const want = block.kind === 'table' ? (result.model?.columns ?? []).map((c) => c.key)
    : [...new Set(['soNo', 'styleName', 'poNo', block.chart?.x, ...(block.chart?.series ?? []), block.kpi?.measure, ...(block.flow?.stages ?? [])].filter(Boolean))];
  const cols = want.map((k) => all.find((c) => c.key === k) ?? (result.model?.columns ?? []).find((c) => c.key === k)).filter(Boolean);
  const fmtOf = (c) => (result.model?.columns ?? []).find((m) => m.key === c.key)?.fmt ?? c.fmt ?? (c.type === 'D' ? 'date' : c.type === 'T' ? 'text' : 'dec2');
  const cell = (r, c) => {
    const v = r[c.key];
    const t = formatValue(v ?? null, fmtOf(c));
    return h(`td${c.type === 'N' ? '.num' : ''}`, t === '–' ? { title: 'divided by zero' } : {}, t);
  };
  const shown = rows.slice(0, DRILL_ROWS);
  const body = [
    h('p.rep-drill-what', h('b', label ?? KIND_WORD[block.kind] ?? 'Figure'), figure ? ` = ${figure}` : ''),
    measures.length ? h('dl.rep-drill-def', measures.flatMap((m) => [h('dt', m.col.label), h('dd', howMade(m.col, m.agg, all), m.value !== undefined ? h('span.rep-drill-val', ` → ${formatValue(m.value, m.fmt)}`) : '')])) : null,
    h('dl.rep-drill-def',
      h('dt', 'Filters'), h('dd', filtersInWords(block.filters, all)),
      groupPath.length && CHART_KINDS.includes(block.kind) ? [h('dt', 'Bar'), h('dd', groupPath[0] === '__others__' ? 'Others (the smaller categories added together)' : groupPath[0] || '(blank)')] : null,
      groupPath.length && block.kind === 'table' ? [h('dt', 'Group'), h('dd', groupPath.map((g) => g || '(blank)').join(' › '))] : null,
      h('dt', 'Rows'), h('dd', { 'data-rows': rows.length }, `${rows.length.toLocaleString('en-US')} ${rows.length === 1 ? 'row' : 'rows'}${rows.length > DRILL_ROWS ? ` – the first ${DRILL_ROWS} are shown below` : ''}`)),
    err ? h('div.notice.bad', err.message) : null,
    h('div.table-wrap.rep-drill-wrap', h('table.rep-drill-table.no-resize',
      h('thead', h('tr', cols.map((c) => h(`th${c.type === 'N' ? '.num' : ''}`, { scope: 'col' }, c.label)), h('th', { scope: 'col' }, h('span.sr-only', 'Open')))),
      h('tbody', shown.map((r) => h('tr', cols.map((c) => cell(r, c)),
        h('td', r.soNo ? h('a.rep-open-so', { href: `#/so/${encodeURIComponent(r.soNo)}/overview` }, 'Open SO') : '')))))),
  ];
  const d = openDialog({ title: 'How was this made?', cls: 'rep-drawer', body });
  d.dlg.querySelectorAll('a.rep-open-so').forEach((a) => a.addEventListener('click', () => d.close()));
  return d;
}
