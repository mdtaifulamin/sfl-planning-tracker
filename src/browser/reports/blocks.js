// reports/blocks.js — draws one block of a custom report from its worked-out model: Table (groups fold with ▸/▾, bold subtotals, grand total,
// ▾ column filters, resizable columns), KPI card, Bar / Stacked / Line / Donut chart ("Show as table"), Flow, Note. Every total, bar and KPI
// has an ⓘ that opens "How was this made?". Divided by zero shows "–" (tooltip "divided by zero"), a sum over different units "mixed units",
// a count-once total that groups split gets a small ⓘ "counted once per …, so groups overlap" and the same note under the table.
// Blocks sit on a 12-column grid: S / M / L = 3 / 6 / 12 columns (one column on phones).
// Depends on: ui, columnFilter (the ▾ pop-up), chartSvg, reports/drill, lib/customReports/{format, chartMath, screen, engine}.
// Used by: reports/viewer.js (viewer and the builder's live preview).
import { h } from '../ui.js';
import { openFilterMenu } from '../columnFilter.js';
import { chartFor, flowDiagram, mountChart } from '../chartSvg.js';
import { openDrill } from './drill.js';
import { formatValue } from '../../lib/customReports/format.js';
import { categoryText, fullNumber } from '../../lib/customReports/chartMath.js';
import { drillRows } from '../../lib/customReports/engine.js';
import { menuToFilters } from '../../lib/customReports/screen.js';
import { CHART_KINDS } from '../../lib/customReports/recipe.js';
import { DATASETS } from '../../lib/customReports/datasets.js';

export const KIND_LABELS = { table: 'Table', kpi: 'KPI', bar: 'Bar chart', stack: 'Stacked bar', line: 'Line chart', pie: 'Donut', flow: 'Flow', note: 'Note' };
const isMixed = (v) => v && typeof v === 'object' && v.mixed === true;
const isDiv0 = (v) => v && typeof v === 'object' && !v.mixed && String(v) === '–';

/** a block's heading: its own title, else "Table · Order lines" */
export const blockHeading = (block) => block.title?.trim() || `${KIND_LABELS[block.kind] ?? 'Block'}${DATASETS[block.dataset] ? ` · ${DATASETS[block.dataset].label}` : ''}`;

/** a value as screen text + attributes: "–" says "divided by zero", "mixed units" is grey */
function valueCell(tag, v, fmt, type) {
  if (isDiv0(v)) return h(`${tag}.num.div0`, { title: 'divided by zero' }, '–');
  if (isMixed(v)) return h(`${tag}.num.mixed`, { title: 'These rows are in different units (kg, m, pcs…) – group by Unit to see the totals' }, 'mixed units');
  const f = typeof v === 'number' && (fmt === 'text' || fmt === 'date') ? 'int' : fmt;   // a count of a text / date column
  return h(`${tag}${type === 'N' || typeof v === 'number' ? '.num' : ''}`, formatValue(v ?? null, f));
}

const infoBtn = (label, onclick) => h('button.rep-i', { type: 'button', 'aria-label': `How was this made? ${label}`, title: 'How was this made?', onclick }, 'ⓘ');

/**
 * @param {object} block the saved block @param {object} result runBlocks() entry @param {{
 *   eff?:object, n?:number, extra?:object[], menus?:Map, onFilter?:(key, filters:object[], menu)=>void, problems?:string[], preview?:boolean }} ctx
 *   eff = the block as worked out (saved + viewer filters); onFilter = a ▾ filter was applied (not given → no ▾ buttons)
 * @returns {HTMLElement} section.rep-block
 */
export function drawBlock(block, result, ctx = {}) {
  const eff = ctx.eff ?? block;
  const title = blockHeading(block);
  const headId = `rep-h-${block.id}`;
  const tools = h('div.rep-block-tools');
  const sec = h(`section.rep-block.size-${block.size || 'M'}.kind-${block.kind}`, { 'data-block': block.id, 'aria-labelledby': headId },
    h('div.rep-block-head', h('h3', { id: headId }, title), tools));
  for (const p of ctx.problems ?? []) sec.append(h('div.notice.warn.rep-problem', p));
  if (block.kind === 'note') { sec.append(noteBody(block)); return sec; }
  if (!result) { sec.append(h('p.muted', 'Working it out…')); return sec; }
  if (result.error) { sec.append(h('div.notice.bad', `Could not build this block: ${result.error.message ?? result.error}`)); return sec; }
  for (const w of result.warnings ?? []) sec.append(h('div.notice.warn', w));
  const m = result.model;
  if (block.kind === 'table') tableBody(sec, tools, block, eff, result, ctx);
  else if (block.kind === 'kpi') kpiBody(sec, tools, eff, result, title);
  else if (block.kind === 'flow') flowBody(sec, tools, eff, result, title);
  else if (CHART_KINDS.includes(block.kind)) chartBody(sec, tools, eff, result, title);
  for (const w of m?.warnings ?? []) if (block.kind !== 'table') sec.append(h('p.rep-foot.muted', w));
  return sec;
}

function noteBody(block) {
  const text = String(block.text ?? '').trim();
  return h('div.rep-note', text ? text.split(/\n{2,}/).map((p) => h('p', p.split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l])))) : h('p.muted', 'Empty note.'));
}

// ---------- table ----------

function tableBody(sec, tools, block, eff, result, ctx) {
  const m = result.model;
  const cols = m.columns;
  const grouped = m.body.some((b) => b.kind === 'sub');
  const folded = new Set();
  const pathKey = (p) => (p ?? []).join('\u0001');
  const rowsEl = [];
  const thead = h('thead', h('tr', cols.map((c) => {
    const th = h(`th${c.type === 'N' ? '.num' : ''}`, { scope: 'col', 'data-key': c.key }, c.label,
      c.allocated ? h('span.rep-alloc', { title: 'Allocated: the colour\'s total split over its lines in fill order', 'aria-label': 'allocated' }, ' ⓘ') : '',
      c.unit && c.unit !== 'row' && c.unit !== '%' ? h('span.rep-unit', ` ${c.unit}`) : '');
    if (ctx.onFilter) {
      const on = ctx.menus?.has(c.key);
      th.append(' ', h(`button.filter-btn${on ? '.on' : ''}`, { type: 'button', 'aria-label': `Filter ${c.label}`, title: 'Filter this column', 'data-key': c.key,
        onclick: (e) => { e.stopPropagation(); openColumnMenu(e.currentTarget, c, block, result, ctx); } }, '▾'));
    }
    return th;
  })));
  const tbody = h('tbody');
  for (const b of m.body) {
    const tr = h(`tr.${b.kind === 'row' ? 'r' : b.kind}`, { 'data-path': pathKey(b.groupPath), 'data-level': b.level });
    cols.forEach((c, i) => {
      let td;
      if (b.kind !== 'row' && i === 0 && (b.values[c.key] === null || b.values[c.key] === undefined)) {
        td = h('th', { scope: 'row', class: 'rep-label' });
        if (b.kind === 'sub') {
          const p = pathKey(b.groupPath);
          const btn = h('button.rep-fold', { type: 'button', 'aria-expanded': 'true', 'aria-label': `Fold ${b.label}`, onclick: () => { if (folded.has(p)) folded.delete(p); else folded.add(p); applyFold(); } }, '▾');
          td.append(btn);
        }
        td.append(h('span', b.label ?? ''));
        td.append(infoBtn(b.label ?? '', () => drillTotal(b)));
      } else td = valueCell('td', b.values[c.key], c.fmt, c.type);
      if (b.onceSplit?.[c.key]) {   // count-once measure split by the groups: say why the groups add up to more than the grand total
        const why = `counted once per ${c.onceLabel ?? 'key'}, so groups overlap`;
        td.append(h('span.rep-once', { title: why, 'aria-label': why }, ' ⓘ'));
      }
      tr.append(td);
    });
    if (b.kind !== 'row' && !(cols[0] && (b.values[cols[0].key] === null || b.values[cols[0].key] === undefined))) {
      tr.firstChild.prepend(infoBtn(b.label ?? '', () => drillTotal(b)));   // first column holds a figure: the ⓘ goes before it
    }
    rowsEl.push([tr, b]);
    tbody.append(tr);
  }
  function drillTotal(b) {
    const measures = cols.filter((c) => c.agg && b.values[c.key] !== null && b.values[c.key] !== undefined)
      .map((c) => ({ col: c, agg: c.agg, value: b.values[c.key], fmt: c.type === 'N' ? c.fmt : 'int' }));
    openDrill({ block: eff, result, groupPath: b.kind === 'grand' ? [] : b.groupPath ?? [], label: b.label, measures });
  }
  function applyFold() {
    for (const [tr, b] of rowsEl) {
      const path = b.groupPath ?? [];
      const upto = b.kind === 'sub' ? path.length - 1 : path.length;
      let hide = false;
      for (let k = 1; k <= upto && !hide; k++) if (folded.has(pathKey(path.slice(0, k)))) hide = true;
      tr.hidden = hide;
      if (b.kind === 'sub') {
        const isF = folded.has(pathKey(path));
        const btn = tr.querySelector('.rep-fold');
        btn.textContent = isF ? '▸' : '▾';
        btn.setAttribute('aria-expanded', String(!isF));
        btn.setAttribute('aria-label', `${isF ? 'Unfold' : 'Fold'} ${b.label}`);
        tr.classList.toggle('folded', isF);
      }
    }
  }
  if (grouped) {
    const subs = m.body.filter((b) => b.kind === 'sub');
    tools.append(
      h('button.link.rep-fold-all', { type: 'button', onclick: () => { subs.forEach((b) => folded.add(pathKey(b.groupPath))); applyFold(); } }, 'Fold all'),
      h('button.link.rep-unfold-all', { type: 'button', onclick: () => { folded.clear(); applyFold(); } }, 'Unfold all'));
  }
  const table = h('table.rep-table', { id: `rep-t-${block.id}` }, h('caption.sr-only', blockHeading(block)), thead, tbody);
  sec.append(m.body.length ? h('div.table-wrap.rep-table-wrap', table) : h('p.muted.rep-empty', 'No rows match the filters.'));
  const foot = [`${m.rowCount.toLocaleString('en-US')} ${m.rowCount === 1 ? 'row' : 'rows'}`];
  if (m.preview) foot.push(`Preview: first ${m.body.length.toLocaleString('en-US')} rows – totals hidden (over 20,000 rows: add a filter)`);
  if (m.div0Rows) foot.push(`${m.div0Rows} ${m.div0Rows === 1 ? 'row' : 'rows'} divided by zero (shown as –, left out of totals)`);
  sec.append(h('p.rep-foot.muted', foot.join(' · ')));
  for (const n of m.notes ?? []) sec.append(h('p.rep-foot.muted.rep-once-note', `ⓘ ${n}`));
  for (const w of m.warnings) sec.append(h('p.rep-foot.rep-warn', w));
  if (ctx.extra?.length) sec.append(h('p.rep-foot.muted', h('button.link.rep-clear-cf', { type: 'button', onclick: () => ctx.onFilter?.(null) }, 'Clear column filters')));
}

/** the ▾ pop-up of a table column: values of the rows the other filters leave */
function openColumnMenu(btn, col, block, result, ctx) {
  const others = (ctx.extra ?? []).filter((f) => f.key !== col.key);
  const base = { ...block, kind: 'kpi', filters: [...(block.filters ?? []), ...others] };
  const fmt = col.type === 'N' ? 'dec2' : col.fmt;
  const all = (() => { try { return drillRowsSafe(base, result); } catch { return []; } })();
  const back = new Map();
  const texts = all.map((r) => {
    const v = r[col.key];
    if (v === null || v === undefined || isDiv0(v)) return '';
    const t = col.type === 'N' ? String(v) : formatValue(v, fmt);
    back.set(t, v);
    return t;
  });
  openFilterMenu({ btn, title: col.label, texts, current: ctx.menus?.get(col.key),
    onApply: (f) => ctx.onFilter?.(col.key, menuToFilters(col.key, f, (t) => (back.has(t) ? back.get(t) : t)), f) });
}
const drillRowsSafe = (block, result) => drillRows(block, result.rows ?? [], result.setColumns ?? [], [], result.opts ?? {});

// ---------- KPI ----------

function kpiBody(sec, tools, eff, result, title) {
  const m = result.model;
  const col = (result.columns ?? []).find((c) => c.key === eff.kpi?.measure) ?? { key: eff.kpi?.measure, label: m.label };
  const agg = eff.kpi?.agg || (col.calc ? 'ratio' : 'sum');
  const big = isMixed(m.value) ? 'mixed units' : formatValue(m.value, m.fmt) || '–';
  const card = h('div.dash-card.rep-kpi.c-navy',
    h('div.dc-label', m.label),
    h('div.dc-big', isDiv0(m.value) ? { title: 'divided by zero' } : {}, big),
    h('div.dc-sub', `from ${m.count.toLocaleString('en-US')} ${m.count === 1 ? 'row' : 'rows'}`),
    infoBtn(m.label, () => openDrill({ block: eff, result, label: m.label, figure: big, measures: [{ col, agg, value: m.value, fmt: m.fmt }] })));
  sec.querySelector('.rep-block-head h3').classList.add('sr-only');
  sec.append(card);
}

// ---------- charts ----------

/** the visible "Show as table" table: categories down, series across, an ⓘ per category */
function chartTable(m, title, onDrill) {
  return h('div.table-wrap.rep-chart-table', h('table.rep-table.no-resize', h('caption.sr-only', title),
    h('thead', h('tr', h('th', { scope: 'col' }, m.xLabel ?? ''), m.series.map((s) => h('th.num', { scope: 'col' }, s.label ?? s.key)), h('th', { scope: 'col' }, h('span.sr-only', 'How was this made?')))),
    h('tbody', m.categories.map((c, i) => h('tr', h('th', { scope: 'row' }, categoryText(c)),
      m.series.map((s) => h('td.num', fullNumber(s.values[i], s.fmt) || '')), h('td', infoBtn(categoryText(c), () => onDrill(i))))))));
}

function chartBody(sec, tools, eff, result, title) {
  const m = result.model;
  const xCol = (result.columns ?? []).find((c) => c.key === eff.chart?.x);
  const model = { ...m, xLabel: xCol?.label ?? '' };
  const cats = m.categories.map((c) => categoryText(c));
  const measures = () => m.series.map((s) => ({ col: (result.columns ?? []).find((c) => c.key === s.key) ?? s, agg: eff.agg?.[s.key] ?? 'sum' }));
  const drillCat = (i) => openDrill({ block: eff, result, groupPath: [m.keys?.[i] ?? m.categories[i]], label: `${xCol?.label ?? 'Bar'}: ${cats[i]}`,
    measures: measures().map((x, k) => ({ ...x, value: m.series[k].values[i], fmt: m.series[k].fmt })) });
  const box = h('div.rep-chart-box');
  const tableBox = h('div.rep-chart-tablebox', { hidden: true });
  let showTable = false;
  const toggle = h('button.link.rep-show-table', { type: 'button', 'aria-pressed': 'false', onclick: () => {
    showTable = !showTable;
    toggle.setAttribute('aria-pressed', String(showTable));
    toggle.textContent = showTable ? 'Show as chart' : 'Show as table';
    if (showTable && !tableBox.firstChild) tableBox.append(chartTable(model, title, drillCat));
    tableBox.hidden = !showTable; box.hidden = showTable;
  } }, 'Show as table');
  tools.append(toggle, infoBtn(title, () => openDrill({ block: eff, result, label: title, measures: measures() })));
  // each bar / point / slice opens the rows behind it (its <title> starts with the category name)
  const wire = (el) => {
    el.querySelectorAll('svg title').forEach((t) => {
      const mark = t.parentElement;
      if (!mark.closest('.bars, .lines, .slices')) return;
      const text = t.textContent;
      let best = -1;
      cats.forEach((c, i) => { if ((text.startsWith(`${c} · `) || text.startsWith(`${c}: `)) && (best < 0 || c.length > cats[best].length)) best = i; });
      if (best < 0) return;
      mark.classList.add('rep-drillable');
      mark.addEventListener('click', () => drillCat(best));
    });
    return el;
  };
  sec.append(box, tableBox);
  requestAnimationFrame(() => mountChart(box, (w) => wire(chartFor(eff.kind, model, { title, width: w }))));
}

function flowBody(sec, tools, eff, result, title) {
  const stages = result.model ?? [];
  const cols = result.columns ?? [];
  const fmt = stages.some((s) => typeof s.value === 'number' && !Number.isInteger(s.value)) ? 'dec2' : 'int';
  tools.append(infoBtn(title, () => openDrill({ block: eff, result, label: title,
    measures: stages.map((s) => ({ col: cols.find((c) => c.key === s.key) ?? s, agg: eff.agg?.[s.key] ?? 'sum', value: s.value, fmt })) })));
  const box = h('div.rep-chart-box');
  sec.append(box);
  if (stages.some((s) => isMixed(s.value))) sec.append(h('p.rep-foot.muted', 'mixed units: the stages add up rows in different units.'));
  requestAnimationFrame(() => mountChart(box, (w) => flowDiagram(stages, { title, width: w, fmt })));
}
