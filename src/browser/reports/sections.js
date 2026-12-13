// reports/sections.js — the folding sections of the report builder's side panel, each for the block being edited:
// Data (data set, its grain line, options, "Search first") → Columns (or the chart's axis and figures, the KPI figure, the Flow stages, the
// Note text) → Calculated (column chips, 6 examples, live result on 3 rows, errors in plain words) → Filters (value tick-list from the ▾
// pop-up) → Group & totals (2 levels, total kind per column, grand total, sort) → Blocks (add, S/M/L, ↑↓, remove) → Look (names, formats).
// The Share section is the share picker (reports/share.js). Every change goes through ctx.update(); the builder redraws the preview.
// Depends on: ui, columnFilter (tick-list pop-up), reports/{run, blocks}, lib/customReports/{datasets, recipe, engine, format, formulaText, screen}.
// Used by: reports/builder.js.
import { h } from '../ui.js';
import { openFilterMenu } from '../columnFilter.js';
import { blockColumns } from './run.js';
import { KIND_LABELS, blockHeading } from './blocks.js';
import { DATASETS, datasetList, paramsWithDefaults } from '../../lib/customReports/datasets.js';
import { newBlock, CHART_KINDS, SIZES } from '../../lib/customReports/recipe.js';
import { applyCalc, AGGS } from '../../lib/customReports/engine.js';
import { FORMATS, formatValue } from '../../lib/customReports/format.js';
import { toKeys, toLabels } from '../../lib/customReports/formulaText.js';
import { parseFormula } from '../../lib/formula.js';
import { formulaExamples, reportsUsingSet } from '../../lib/customReports/screen.js';

const AGG_NAMES = { sum: 'Sum', count: 'Count', countDistinct: 'Count different', avg: 'Average', min: 'Smallest', max: 'Largest' };
const FMT_NAMES = { int: '1,234', dec1: '1,234.5', dec2: '1,234.56', pct: 'Per cent %', date: 'Date', text: 'Text' };
const OPS = {
  T: [['in', 'is one of'], ['=', 'is'], ['<>', 'is not'], ['contains', 'contains'], ['blank', 'is blank'], ['notblank', 'is not blank']],
  N: [['>', 'more than'], ['<', 'less than'], ['=', 'equals'], ['<>', 'is not'], ['between', 'between'], ['in', 'is one of'], ['blank', 'is blank'], ['notblank', 'is not blank']],
  D: [['withinDays', 'within days of today'], ['between', 'between'], ['>', 'after'], ['<', 'before'], ['=', 'on'], ['blank', 'is blank'], ['notblank', 'is not blank']],
};
const opt = (value, text, selected) => h('option', { value, selected: value === selected }, text);
const field = (label, control, hint) => h('label.rep-field', h('span.rep-field-label', label), control, hint ? h('span.rep-hint', hint) : null);
let uid = 0;
const fk = (s) => ({ 'data-fk': s });
/** one value for the "result on 3 rows" line: whole numbers without decimals unless a format is set */
const show1 = (v, fmt) => formatValue(v ?? null, fmt ?? (typeof v === 'number' && !Number.isInteger(v) ? 'dec2' : 'int'));

/** the default chart / KPI / flow settings for a new block on this data set */
export function presetBlock(kind, dataset) {
  const b = newBlock(kind, kind === 'note' ? null : dataset);
  const cols = DATASETS[dataset]?.columns ?? [];
  const nums = cols.filter((c) => c.type === 'N' && (c.aggs ?? []).includes('sum'));
  const x = cols.find((c) => c.key === 'shipWeek') ?? cols.find((c) => c.type === 'D') ?? cols.find((c) => c.type === 'T');
  if (CHART_KINDS.includes(kind)) b.chart = { x: kind === 'pie' ? (cols.find((c) => c.key === 'country') ?? cols.find((c) => c.type === 'T'))?.key ?? null : x?.key ?? null, series: nums.slice(0, kind === 'pie' ? 1 : kind === 'bar' ? 1 : 2).map((c) => c.key) };
  if (kind === 'kpi' && nums[0]) b.kpi = { measure: nums[0].key, agg: 'sum' };
  if (kind === 'flow') { const u = nums[0]?.unit; b.flow = { stages: nums.filter((c) => c.unit === u).slice(0, 3).map((c) => c.key) }; }
  if (kind === 'table') b.columns = cols.slice(0, 8).map((c) => ({ key: c.key }));
  if (kind === 'note') b.text = '';
  return b;
}

/** keep only what still exists on the block's (new) data set */
function fitToSet(b) {
  const keys = new Set([...(DATASETS[b.dataset]?.columns ?? []).map((c) => c.key), ...b.calc.map((c) => c.id)]);
  b.columns = b.columns.filter((c) => keys.has(c.key));
  if (b.kind === 'table' && !b.columns.length) b.columns = (DATASETS[b.dataset]?.columns ?? []).slice(0, 8).map((c) => ({ key: c.key }));
  b.filters = b.filters.filter((f) => keys.has(f.key));
  b.sort = b.sort.filter((s) => keys.has(s.key));
  b.group = b.group.filter((g) => keys.has(g));
  b.agg = Object.fromEntries(Object.entries(b.agg).filter(([k]) => keys.has(k)));
  if (CHART_KINDS.includes(b.kind) || b.kind === 'kpi' || b.kind === 'flow') {
    const p = presetBlock(b.kind, b.dataset);
    if (!keys.has(b.chart.x)) b.chart = p.chart;
    b.chart.series = b.chart.series.filter((k) => keys.has(k));
    if (!b.chart.series.length) b.chart.series = p.chart.series;
    if (!keys.has(b.kpi.measure)) b.kpi = { ...b.kpi, measure: p.kpi.measure };
    b.flow.stages = b.flow.stages.filter((k) => keys.has(k));
    if (b.flow.stages.length < 2) b.flow = p.flow;
  }
  b.params = paramsWithDefaults(b.dataset, b.params);
}

const moveIn = (list, i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; };
const upDown = (name, list, i, ctx) => [
  h('button.rep-mini', { type: 'button', ...fk(`up-${name}-${i}`), 'aria-label': `Move ${name} up`, disabled: i === 0, onclick: () => ctx.update(() => moveIn(list, i, -1)) }, '↑'),
  h('button.rep-mini', { type: 'button', ...fk(`dn-${name}-${i}`), 'aria-label': `Move ${name} down`, disabled: i === list.length - 1, onclick: () => ctx.update(() => moveIn(list, i, 1)) }, '↓'),
];

// ---------- Data ----------

export function dataSection(b, ctx) {
  if (b.kind === 'note') return [h('p.muted', 'A note has no data: write its text under Columns.')];
  const ds = DATASETS[b.dataset];
  const out = [
    field('Data set', h('select', { id: 'rep-dataset', ...fk('dataset'), onchange: (e) => ctx.update((x) => { x.dataset = e.target.value; fitToSet(x); }) },
      b.dataset ? null : opt('', '— pick —', ''), datasetList().map((s) => opt(s.key, s.label, b.dataset)))),
    ds ? h('p.rep-grain', ds.grain) : null,
  ];
  for (const p of ds?.params ?? []) {
    const v = b.params?.[p.key] ?? p.default ?? '';
    out.push(p.options
      ? field(p.label, h('select', { ...fk(`param-${p.key}`), onchange: (e) => ctx.update((x) => { x.params = { ...x.params, [p.key]: e.target.value }; }) }, p.options.map(([k, t]) => opt(k, t, v))))
      : field(p.label, h('input', { type: p.input ?? 'date', value: v ?? '', ...fk(`param-${p.key}`), onchange: (e) => ctx.update((x) => { x.params = { ...x.params, [p.key]: e.target.value || null }; }) }), p.hint ? `Empty = ${p.hint}` : ''));
  }
  const others = ds ? reportsUsingSet(ctx.reports, b.dataset, ctx.draft.id) : [];
  if (others.length) {
    out.push(h('div.rep-search-first', { role: 'note' },
      h('b', `${others.length} ${others.length === 1 ? 'report already uses' : 'reports already use'} this set:`),
      h('ul', others.slice(0, 6).map((r) => h('li', h('span.rep-sf-title', r.title), h('span.muted', ` (${r.ownerName || 'unknown'})`), ' ',
        h('a.rep-sf-open', { href: `#/${r.tab}?r=${encodeURIComponent(r.id)}`, target: '_blank', rel: 'noopener' }, 'open'), ' · ',
        h('button.link.rep-sf-copy', { type: 'button', onclick: () => ctx.copyOf(r) }, 'copy')))),
      others.length > 6 ? h('p.muted.small', `and ${others.length - 6} more`) : null,
      h('p.muted.small', 'Maybe one of them already shows what you need.')));
  }
  return out;
}

// ---------- Columns (per block kind) ----------

export function columnsSection(b, ctx) {
  if (b.kind === 'note') {
    return [field('Note text', h('textarea.rep-note-text', { rows: 6, value: b.text ?? '', ...fk('note'), oninput: (e) => ctx.update((x) => { x.text = e.target.value; }, false) }), 'An empty line starts a new paragraph.')];
  }
  const cols = blockColumns(b);
  const nums = cols.filter((c) => c.type === 'N');
  if (b.kind === 'table') {
    const picked = b.columns.map((c) => c.key);
    const rest = cols.filter((c) => !picked.includes(c.key));
    const pickedCols = picked.map((k) => cols.find((c) => c.key === k)).filter(Boolean);
    return [
      h('p.rep-hint', `${pickedCols.length} of ${cols.length} columns shown. Tick to show; ↑↓ to order.`),
      h('ul.rep-collist', { 'aria-label': 'Columns' },
        pickedCols.map((c, i) => h('li.on', h('label', h('input', { type: 'checkbox', checked: true, ...fk(`col-${c.key}`), onchange: () => ctx.update((x) => { x.columns = x.columns.filter((y) => y.key !== c.key); }) }), ` ${c.label}`, c.calc ? h('span.rep-tag', 'calc') : ''),
          h('span.rep-row-tools', upDown(c.label, b.columns, i, ctx)))),
        rest.map((c) => h('li', h('label', h('input', { type: 'checkbox', ...fk(`col-${c.key}`), onchange: () => ctx.update((x) => { x.columns.push({ key: c.key }); }) }), ` ${c.label}`, c.calc ? h('span.rep-tag', 'calc') : '')))),
    ];
  }
  if (CHART_KINDS.includes(b.kind)) {
    const pie = b.kind === 'pie';
    return [
      field('Along the bottom', h('select', { id: 'rep-x', ...fk('x'), onchange: (e) => ctx.update((x) => { x.chart.x = e.target.value; }) },
        b.chart.x ? null : opt('', '— pick —', ''), cols.filter((c) => c.type !== 'N').map((c) => opt(c.key, c.label, b.chart.x)))),
      h('fieldset.rep-fs', h('legend', pie ? 'Figure (one)' : 'Figures'),
        nums.map((c) => h('label.rep-check', h('input', { type: pie ? 'radio' : 'checkbox', name: `series-${b.id}`, checked: b.chart.series.includes(c.key), ...fk(`s-${c.key}`),
          onchange: (e) => ctx.update((x) => { x.chart.series = pie ? [c.key] : e.target.checked ? [...x.chart.series, c.key] : x.chart.series.filter((k) => k !== c.key); }) }), ` ${c.label}`))),
      b.kind === 'pie' ? h('p.rep-hint', 'A donut shows up to 6 slices; with more it suggests a bar chart.') : h('p.rep-hint', 'At most 12 bars: the smaller ones are added up as "Others".'),
    ];
  }
  if (b.kind === 'kpi') {
    const col = cols.find((c) => c.key === b.kpi.measure);
    const aggs = col ? [...new Set([...(col.aggs ?? AGGS), 'count', 'countDistinct'])].filter((a) => AGGS.includes(a)) : AGGS;
    return [
      field('Figure', h('select', { id: 'rep-kpi-measure', ...fk('kpi-m'), onchange: (e) => ctx.update((x) => { x.kpi = { ...x.kpi, measure: e.target.value }; }) },
        b.kpi.measure ? null : opt('', '— pick —', ''), cols.map((c) => opt(c.key, c.label, b.kpi.measure)))),
      field('Worked out as', h('select', { id: 'rep-kpi-agg', ...fk('kpi-a'), onchange: (e) => ctx.update((x) => { x.kpi = { ...x.kpi, agg: e.target.value || null }; }) },
        col?.calc ? opt('', 'Formula on the totals', b.kpi.agg ?? '') : null, aggs.map((a) => opt(a, AGG_NAMES[a], b.kpi.agg ?? (col?.calc ? '' : 'sum'))))),
      field('Card label', h('input', { type: 'text', value: b.kpi.label ?? '', placeholder: col?.label ?? '', maxLength: 60, ...fk('kpi-l'), oninput: (e) => ctx.update((x) => { x.kpi = { ...x.kpi, label: e.target.value || undefined }; }, false) })),
    ];
  }
  if (b.kind === 'flow') {
    const st = b.flow.stages;
    return [
      h('p.rep-hint', 'Stages in order, all in the same unit (e.g. Order qty → Cut → Sewing input). Each box shows its % of the first stage.'),
      h('ul.rep-collist', { 'aria-label': 'Stages' },
        st.map((k, i) => { const c = cols.find((x) => x.key === k); return h('li.on', h('label', h('input', { type: 'checkbox', checked: true, ...fk(`st-${k}`), onchange: () => ctx.update((x) => { x.flow.stages = x.flow.stages.filter((y) => y !== k); }) }), ` ${c?.label ?? k}`, c?.unit ? h('span.rep-tag', c.unit) : ''), h('span.rep-row-tools', upDown(c?.label ?? k, b.flow.stages, i, ctx))); }),
        nums.filter((c) => !st.includes(c.key)).map((c) => h('li', h('label', h('input', { type: 'checkbox', ...fk(`st-${c.key}`), onchange: () => ctx.update((x) => { x.flow.stages.push(c.key); }) }), ` ${c.label}`, c.unit ? h('span.rep-tag', c.unit) : '')))),
    ];
  }
  return [];
}

// ---------- Calculated ----------

/** a formula typed with labels → saved with keys, or the error in plain words */
export function checkCalcText(text, b, calcId) {
  const cols = blockColumns(b).filter((c) => c.key !== calcId);
  try {
    const keys = toKeys(text, cols);
    parseFormula(keys);
    return { formula: keys };
  } catch (e) { return { error: e.message }; }
}

export function calcSection(b, ctx) {
  if (b.kind === 'note') return [h('p.muted', 'Notes have no columns.')];
  const cols = blockColumns(b);
  const setCols = DATASETS[b.dataset]?.columns ?? [];
  let target = null;   // the formula box the chips type into
  const boxes = [];
  const insert = (text) => {
    const box = target ?? boxes.at(-1);
    if (!box) { addCalc(text.startsWith('[') ? text : '', 'New column'); return; }
    const s = box.selectionStart ?? box.value.length, e = box.selectionEnd ?? box.value.length;
    box.value = box.value.slice(0, s) + text + box.value.slice(e);
    box.focus(); box.selectionStart = box.selectionEnd = s + text.length;
    box.dispatchEvent(new Event('input'));
  };
  const addCalc = (labelText, label, fmt) => {
    const used = new Set(b.calc.map((c) => c.id));
    let n = b.calc.length + 1; while (used.has(`c${n}`)) n++;
    const id = `c${n}`;
    const r = checkCalcText(labelText, b, id);
    ctx.update((x) => {
      x.calc.push({ id, label: label || `Column ${n}`, formula: r.formula ?? '', ...(fmt ? { fmt } : {}) });
      if (x.kind === 'table' && !x.columns.some((c) => c.key === id)) x.columns.push({ key: id });
      ctx.calcText[`${x.id}|${id}`] = labelText;
    });
    ctx.focusNext = `calc-f-${id}`;
  };
  const items = b.calc.map((c) => {
    const key = `${b.id}|${c.id}`;
    const text = ctx.calcText[key] ?? toLabels(c.formula, cols);
    const err = h('div.rep-calc-err', { role: 'alert', id: `calc-err-${c.id}` });
    const result = h('div.rep-calc-result', { 'aria-live': 'polite' });
    const show = () => {
      const r = checkCalcText(box.value, b, c.id);
      err.textContent = r.error ?? (box.value.trim() ? '' : 'Type a formula, e.g. DIVIDE([Cut],[Order qty])');
      result.replaceChildren();
      const rows = (ctx.sampleRows(b) ?? []).slice(0, 3);
      if (!r.formula || !rows.length) { if (!rows.length && r.formula) result.append(h('span.muted', 'Result appears when the data is read…')); return; }
      try {
        const trial = b.calc.map((x) => (x.id === c.id ? { ...x, formula: r.formula } : x));
        const out = applyCalc(rows, setCols, trial, ctx.calcOpts ?? {});
        const refs = cols.filter((x) => r.formula.includes(`[k:${x.key}]`));
        result.append(h('span.rep-calc-head', 'Result on 3 rows:'), h('ol', out.rows.map((row) => h('li',
          refs.map((x) => `${x.label} ${show1(row[x.key], x.type === 'D' ? 'date' : x.type === 'T' ? 'text' : null) || '(blank)'}`).join(' · '),
          ' → ', h('b', show1(row[c.id], c.fmt) || '(blank)')))));
      } catch (e) { err.textContent = e.message; }
    };
    const box = h('textarea.rep-calc-formula', { rows: 2, value: text, spellcheck: false, 'aria-describedby': `calc-err-${c.id}`, 'aria-label': `Formula of ${c.label}`, ...fk(`calc-f-${c.id}`),
      onfocus: () => { target = box; },
      oninput: () => {
        ctx.calcText[key] = box.value;
        const r = checkCalcText(box.value, b, c.id);
        if (r.formula) ctx.update((x) => { x.calc.find((y) => y.id === c.id).formula = r.formula; }, false);
        show();
      } });
    boxes.push(box);
    ctx.onSample(show);
    show();
    return h('li.rep-calc',
      h('div.rep-calc-top',
        h('input.rep-calc-label', { type: 'text', value: c.label, maxLength: 40, 'aria-label': 'Column name', ...fk(`calc-l-${c.id}`), oninput: (e) => ctx.update((x) => { x.calc.find((y) => y.id === c.id).label = e.target.value || c.id; }, false) }),
        h('select', { 'aria-label': 'Format', ...fk(`calc-fmt-${c.id}`), onchange: (e) => ctx.update((x) => { const y = x.calc.find((z) => z.id === c.id); if (e.target.value) y.fmt = e.target.value; else delete y.fmt; }) },
          opt('', 'Automatic', c.fmt ?? ''), FORMATS.map((f) => opt(f, FMT_NAMES[f], c.fmt ?? ''))),
        h('button.rep-mini.rep-del', { type: 'button', 'aria-label': `Remove ${c.label}`, onclick: () => ctx.update((x) => {
          x.calc = x.calc.filter((y) => y.id !== c.id); x.columns = x.columns.filter((y) => y.key !== c.id); delete ctx.calcText[key];
        }) }, '✕')),
      box, err, result);
  });
  const examples = formulaExamples(setCols);
  return [
    h('p.rep-hint', 'A new column worked out from others. Click a column name to put it in the formula. Divided by zero shows "–".'),
    h('div.rep-chips', { 'aria-label': 'Columns to insert' }, cols.filter((c) => c.type !== 'T' || true).map((c) => h('button.rep-chip-btn', { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => insert(`[${c.label}]`) }, c.label))),
    h('ul.rep-calcs', items),
    h('button.rep-add-calc', { type: 'button', id: 'rep-add-calc', onclick: () => addCalc('', `Column ${b.calc.length + 1}`) }, '+ Add calculated column'),
    h('details.rep-examples', h('summary', 'Examples'), h('ul', examples.map((x) => h('li',
      h('button.link.rep-example', { type: 'button', title: x.what, onclick: () => addCalc(x.formula, x.label, x.fmt) }, x.formula), h('span.muted.small', ` – ${x.what}`))))),
    h('p.rep-hint', 'Functions: DIVIDE IF AND OR NOT IFBLANK ISBLANK ROUND ABS MIN MAX SUM AVERAGE TODAY DAYS WEEK MONTH, & joins text.'),
  ];
}

// ---------- Filters ----------

export function filtersSection(b, ctx) {
  if (b.kind === 'note') return [h('p.muted', 'Notes have no filters.')];
  const cols = blockColumns(b);
  const items = b.filters.map((f, i) => {
    const col = cols.find((c) => c.key === f.key);
    const t = col?.type ?? 'T';
    const ops = OPS[t];
    const set = (fn) => ctx.update((x) => { fn(x.filters[i]); });
    const val = Array.isArray(f.value) ? f.value : [f.value];
    let editor = null;
    const inType = t === 'D' ? 'date' : t === 'N' ? 'number' : 'text';
    if (f.op === 'in') {
      const picked = Array.isArray(f.value) ? f.value : [];
      editor = h('button.rep-pick', { type: 'button', ...fk(`f-pick-${i}`), onclick: (e) => {
        const rows = ctx.sampleRows(b, true) ?? [];
        const back = new Map();
        const texts = rows.map((r) => { const v = r[f.key]; if (v === null || v === undefined) return ''; const s = t === 'D' ? formatValue(v, 'date') : String(v); back.set(s, v); return s; });
        const cur = picked.length ? { values: new Set(picked.map((v) => (v === '(blank)' ? '(Blanks)' : t === 'D' ? formatValue(v, 'date') : String(v)))), min: null, max: null } : undefined;
        openFilterMenu({ btn: e.currentTarget, title: col?.label ?? f.key, texts, current: cur, onApply: (m) => set((x) => {
          x.value = m?.values ? [...m.values].map((s) => (s === '(Blanks)' ? '(blank)' : back.has(s) ? back.get(s) : s)) : [];
        }) });
      } }, picked.length ? `${picked.slice(0, 3).map((v) => (t === 'D' ? formatValue(v, 'date') : v)).join(', ')}${picked.length > 3 ? ` +${picked.length - 3}` : ''}` : 'Pick values…');
    } else if (f.op === 'between') {
      editor = h('span.rep-two', h('input', { type: inType, value: val[0] ?? '', 'aria-label': 'from', ...fk(`f-a-${i}`), onchange: (e) => set((x) => { x.value = [e.target.value || null, val[1] ?? null]; }) }), '–',
        h('input', { type: inType, value: val[1] ?? '', 'aria-label': 'to', ...fk(`f-b-${i}`), onchange: (e) => set((x) => { x.value = [val[0] ?? null, e.target.value || null]; }) }));
    } else if (f.op === 'withinDays') {
      const [a, z] = Array.isArray(f.value) ? f.value : Number(f.value) < 0 ? [Number(f.value), 0] : [0, Number(f.value ?? 7)];
      editor = h('span.rep-two', 'from', h('input', { type: 'number', value: a, 'aria-label': 'from day (0 = today, −7 = a week ago)', ...fk(`f-a-${i}`), onchange: (e) => set((x) => { x.value = [Number(e.target.value), z]; }) }),
        'to', h('input', { type: 'number', value: z, 'aria-label': 'to day', ...fk(`f-b-${i}`), onchange: (e) => set((x) => { x.value = [a, Number(e.target.value)]; }) }), 'days');
    } else if (f.op !== 'blank' && f.op !== 'notblank') {
      editor = h('input', { type: inType, value: val[0] ?? '', 'aria-label': 'value', ...fk(`f-v-${i}`), onchange: (e) => set((x) => { x.value = t === 'N' && e.target.value !== '' ? Number(e.target.value) : e.target.value; }) });
    }
    return h('li.rep-filter',
      h('select', { 'aria-label': 'Column', ...fk(`f-k-${i}`), onchange: (e) => set((x) => { const c = cols.find((y) => y.key === e.target.value); x.key = e.target.value; x.op = OPS[c?.type ?? 'T'][0][0]; x.value = []; }) },
        cols.map((c) => opt(c.key, c.label, f.key))),
      h('select', { 'aria-label': 'Test', ...fk(`f-o-${i}`), onchange: (e) => set((x) => { x.op = e.target.value; x.value = e.target.value === 'withinDays' ? [0, 7] : []; }) },
        ops.map(([k, tx]) => opt(k, tx, f.op)), ops.some(([k]) => k === f.op) ? null : opt(f.op, f.op, f.op)),
      editor,
      h('button.rep-mini.rep-del', { type: 'button', 'aria-label': `Remove filter on ${col?.label ?? f.key}`, onclick: () => ctx.update((x) => { x.filters.splice(i, 1); }) }, '✕'));
  });
  const firstT = cols.find((c) => c.type === 'T') ?? cols[0];
  return [
    b.filters.length ? h('ul.rep-filters', items) : h('p.rep-hint', 'No filters: every row of the data set is used. The ▾ in the preview\'s headings adds one too.'),
    h('button', { id: 'rep-add-filter', type: 'button', onclick: () => ctx.update((x) => { x.filters.push({ key: firstT.key, op: OPS[firstT.type][0][0], value: firstT.type === 'D' ? [0, 7] : [] }); }) }, '+ Add filter'),
  ];
}

// ---------- Group & totals ----------

export function groupSection(b, ctx) {
  if (b.kind === 'note' || b.kind === 'kpi') return [h('p.muted', b.kind === 'kpi' ? 'A KPI is one total: pick how under Columns.' : 'Notes have no totals.')];
  const cols = blockColumns(b);
  const groupable = cols.filter((c) => c.type !== 'N' || !c.calc);
  const out = [];
  const aggSelect = (c, fkName) => {
    const list = c.type === 'N' ? [...new Set([...(c.aggs ?? ['sum']), 'count', 'countDistinct'])] : ['count', 'countDistinct', ...(c.type === 'D' ? ['min', 'max'] : [])];
    const cur = b.agg[c.key] ?? '';
    return h('select', { 'aria-label': `Total of ${c.label}`, ...fk(fkName), onchange: (e) => ctx.update((x) => { if (e.target.value) x.agg[c.key] = e.target.value; else delete x.agg[c.key]; }) },
      opt('', c.type === 'N' ? (c.calc ? 'Formula on the totals' : `${AGG_NAMES[(c.aggs ?? ['sum'])[0]]} (default)`) : 'No total', cur),
      list.filter((a) => AGGS.includes(a)).map((a) => opt(a, AGG_NAMES[a], cur)));
  };
  if (b.kind === 'table') {
    const lvl = (i) => field(i === 0 ? 'Group by' : 'Then by', h('select', { id: `rep-group-${i}`, ...fk(`g-${i}`), disabled: i === 1 && !b.group[0], onchange: (e) => ctx.update((x) => {
      const g = [...x.group]; g[i] = e.target.value; x.group = g.filter(Boolean).slice(0, 2);
      if (e.target.value && !x.columns.some((c) => c.key === e.target.value)) x.columns.unshift({ key: e.target.value });
    }) }, opt('', '— none —', b.group[i] ?? ''), groupable.map((c) => opt(c.key, c.label, b.group[i] ?? ''))));
    out.push(h('div.rep-two-fields', lvl(0), lvl(1)));
    out.push(h('label.rep-check', h('input', { id: 'rep-grand', type: 'checkbox', checked: !!b.grandTotal, ...fk('grand'), onchange: (e) => ctx.update((x) => { x.grandTotal = e.target.checked; }) }), ' Grand total'));
    const shown = b.columns.map((c) => cols.find((x) => x.key === c.key)).filter(Boolean).filter((c) => !b.group.includes(c.key));
    out.push(h('fieldset.rep-fs', h('legend', 'Totals'), h('div.rep-agg-grid', shown.map((c) => [h('span', c.label), aggSelect(c, `agg-${c.key}`)]))));
  } else if (CHART_KINDS.includes(b.kind)) {
    const series = b.chart.series.map((k) => cols.find((c) => c.key === k)).filter(Boolean);
    out.push(h('fieldset.rep-fs', h('legend', 'Each bar shows'), h('div.rep-agg-grid', series.map((c) => [h('span', c.label), aggSelect(c, `agg-${c.key}`)]))));
  } else if (b.kind === 'flow') out.push(h('p.rep-hint', 'Each stage is the total of its column.'));
  if (b.kind === 'table') {
    const sortRow = (i) => h('div.rep-two-fields',
      field(i === 0 ? 'Sort by' : 'Then', h('select', { 'aria-label': i === 0 ? 'Sort by' : 'Then sort by', ...fk(`sort-${i}`), onchange: (e) => ctx.update((x) => {
        const s = [...x.sort]; s[i] = e.target.value ? { key: e.target.value, dir: s[i]?.dir ?? 'asc' } : null; x.sort = s.filter(Boolean);
      }) }, opt('', '— none —', b.sort[i]?.key ?? ''), cols.map((c) => opt(c.key, c.label, b.sort[i]?.key ?? '')))),
      field('Order', h('select', { 'aria-label': 'Order', ...fk(`dir-${i}`), disabled: !b.sort[i], onchange: (e) => ctx.update((x) => { x.sort[i].dir = e.target.value; }) },
        opt('asc', 'A → Z, small → big', b.sort[i]?.dir ?? 'asc'), opt('desc', 'Z → A, big → small', b.sort[i]?.dir ?? 'asc'))));
    out.push(sortRow(0), sortRow(1));
  }
  return out;
}

// ---------- Blocks ----------

export function blocksSection(ctx) {
  const blocks = ctx.draft.recipe.blocks;
  const add = (kind) => ctx.updateAll(() => {
    const ds = blocks[ctx.sel]?.dataset ?? blocks.find((x) => x.dataset)?.dataset ?? 'orderLines';
    const nb = presetBlock(kind, ds);
    nb.id = `b${Date.now().toString(36)}${(uid++).toString(36)}`;
    blocks.push(nb);
    ctx.select(blocks.length - 1);
  });
  return [
    h('ol.rep-blocklist', blocks.map((b, i) => h(`li${i === ctx.sel ? '.on' : ''}`,
      h('button.link.rep-pickblock', { type: 'button', 'aria-current': i === ctx.sel ? 'true' : null, ...fk(`pick-${i}`), onclick: () => ctx.select(i) }, `${i + 1}. ${blockHeading(b)}`),
      h('span.rep-row-tools',
        h('span.rep-sizes', { role: 'group', 'aria-label': 'Size' }, SIZES.map((s) => h(`button.rep-size${b.size === s ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(b.size === s), title: { S: 'Small: a quarter of the width', M: 'Medium: half the width', L: 'Large: the whole width' }[s], ...fk(`size-${i}-${s}`), onclick: () => ctx.updateAll(() => { b.size = s; }) }, s))),
        h('button.rep-mini', { type: 'button', 'aria-label': `Move block ${i + 1} up`, disabled: i === 0, ...fk(`bup-${i}`), onclick: () => ctx.updateAll(() => { moveIn(blocks, i, -1); if (ctx.sel === i) ctx.select(i - 1); }) }, '↑'),
        h('button.rep-mini', { type: 'button', 'aria-label': `Move block ${i + 1} down`, disabled: i === blocks.length - 1, ...fk(`bdn-${i}`), onclick: () => ctx.updateAll(() => { moveIn(blocks, i, 1); if (ctx.sel === i) ctx.select(i + 1); }) }, '↓'),
        h('button.rep-mini.rep-del', { type: 'button', 'aria-label': `Remove block ${i + 1}`, disabled: blocks.length === 1, onclick: () => ctx.updateAll(() => { blocks.splice(i, 1); ctx.select(Math.min(ctx.sel, blocks.length - 1)); }) }, '✕'))))),
    h('div.rep-addblocks', { role: 'group', 'aria-label': 'Add a block' }, h('span.rep-hint', 'Add:'),
      ['table', 'kpi', 'bar', 'stack', 'line', 'pie', 'flow', 'note'].map((k) => h('button.rep-addblock', { type: 'button', 'data-kind': k, onclick: () => add(k) }, KIND_LABELS[k]))),
  ];
}

// ---------- Look ----------

export function lookSection(b, ctx) {
  const cols = blockColumns(b);
  const out = [field('Block title', h('input', { type: 'text', value: b.title ?? '', placeholder: blockHeading({ ...b, title: '' }), maxLength: 60, ...fk('btitle'), oninput: (e) => ctx.update((x) => { x.title = e.target.value; }, false) }))];
  if (b.kind === 'table') {
    out.push(h('div.rep-look-grid', h('span.rep-hint', 'Column'), h('span.rep-hint', 'Heading'), h('span.rep-hint', 'Format'),
      b.columns.map((c) => {
        const col = cols.find((x) => x.key === c.key);
        if (!col) return null;
        const idx = b.columns.indexOf(c);
        return [h('span.rep-look-name', col.label),
          h('input', { type: 'text', value: c.label ?? '', placeholder: col.label, maxLength: 40, 'aria-label': `Heading for ${col.label}`, ...fk(`lab-${c.key}`), oninput: (e) => ctx.update((x) => { x.columns[idx] = { ...x.columns[idx], label: e.target.value || undefined }; if (!e.target.value) delete x.columns[idx].label; }, false) }),
          h('select', { 'aria-label': `Format of ${col.label}`, ...fk(`fmt-${c.key}`), onchange: (e) => ctx.update((x) => { x.columns[idx] = { ...x.columns[idx], fmt: e.target.value || undefined }; if (!e.target.value) delete x.columns[idx].fmt; }) },
            opt('', 'Automatic', c.fmt ?? ''), FORMATS.map((f) => opt(f, FMT_NAMES[f], c.fmt ?? '')))];
      })));
  } else if (b.kind === 'kpi') {
    out.push(field('Format', h('select', { ...fk('kpi-fmt'), onchange: (e) => ctx.update((x) => { x.kpi = { ...x.kpi, fmt: e.target.value || undefined }; }) }, opt('', 'Automatic', b.kpi.fmt ?? ''), FORMATS.filter((f) => f !== 'text' && f !== 'date').map((f) => opt(f, FMT_NAMES[f], b.kpi.fmt ?? '')))));
  }
  return out;
}
