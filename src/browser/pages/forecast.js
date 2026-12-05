// forecast.js — the Shipment forecast tab: one row per style with order qty, shipped (from the Shipped file tab), balance, price/pcs, fabric
// required / received / balance, what is past due, and a block per month (qty, value, fabric) for the next four months or any chosen range, each month
// opening into its days. An Excel-like grid (pages/gridView.js), flags the planner can correct with a reason, shared extra columns (typed text or formulas)
// and an Excel download. Numbers: lib/forecast.js; table: lib/forecastGrid.js.
// Depends on: db.js, ui.js, files, allOrders, gridView, lib/forecast, forecastGrid, formula. Used by: app.js route #/forecast.
import { db } from '../db.js';
import { h, fmt, showError, clear, loadingView, helpNote } from '../ui.js';
import { downloadBlob } from '../files.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { loadAllOrders } from '../allOrders.js';
import { gridView } from './gridView.js';
import { forecastDashboard } from './forecastDashboard.js';
import { buildForecast, sortForecastRows } from '../../lib/forecast.js';
import { forecastTable, forecastLayout, shippedByPoLayout, formulaLookup, formulaColumnNames, normName } from '../../lib/forecastGrid.js';
import { parseFormula, evaluateFormula, formulaNames } from '../../lib/formula.js';

const today = () => new Date().toLocaleDateString('en-CA');
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const KIND_LABEL = { over: 'Shipped more than ordered', late: 'Past due, still open', style: 'Style name differs in the file', nodate: 'No shipment date', noprice: 'No price' };

export async function render(el) {
  const now = today().slice(0, 7);
  const state = { orders: [], plan: [], stored: [], meta: { uploads: [], maps: {}, aliases: {}, corrections: {} }, columns: [], cells: new Map(), from: now, to: addMonths(now, 3), expanded: new Set(), model: null, table: null, tablesMissing: false, columnsMissing: false };
  const err = h('div.error');
  const notice = h('p.error', { id: 'forecast-missing' });
  const unmatchedNote = h('p.muted', { id: 'unmatched-note' });
  const gridBox = h('div', { id: 'forecast-grid' });
  const dashBox = h('div', { id: 'forecast-dash-box' });
  let dashOpen = false;   // the summary is hidden until someone asks for it (the choice is remembered)
  try { dashOpen = localStorage.getItem('forecast-dash') === 'open'; } catch { /* hidden */ }
  const dashBtn = h('button', { id: 'dash-toggle', type: 'button', 'data-icon': 'chart', onclick: () => { dashOpen = !dashOpen; try { localStorage.setItem('forecast-dash', dashOpen ? 'open' : 'closed'); } catch { /* not saved */ } drawDash(); } }, dashOpen ? 'Hide summary' : 'Show summary');
  function drawDash() {
    dashBtn.textContent = dashOpen ? 'Hide summary' : 'Show summary';
    if (!dashOpen || !state.model || !state.orders.length) { clear(dashBox); return; }
    clear(dashBox).append(forecastDashboard(state.model));
  }
  const flagsBox = h('div', { id: 'flags-list' });
  const formBox = h('div', { id: 'column-form-box' });
  const flagsBtn = h('button', { id: 'flags-toggle', type: 'button', 'data-icon': 'flag', onclick: () => { flagsBox.hidden = !flagsBox.hidden; } }, 'Flags');
  const fromIn = h('input', { type: 'month', id: 'fc-from', value: state.from, onchange: () => rangeChanged() });
  const toIn = h('input', { type: 'month', id: 'fc-to', value: state.to, onchange: () => rangeChanged() });
  const rangeMsg = h('span.error', { id: 'range-msg' });

  async function load() {
    // the Shipments file's typed values (balance adjustments, Fabric QTY / Received corrections) count in the fabric figures
    const notesP = db.getShipmentNotes().catch(() => ({ lines: [], fabrics: [] }));
    const wait = loadingView('Loading orders…');
    clear(gridBox).append(wait);
    state.orders = await loadAllOrders(db, (n, of) => wait.say(`Loading orders… ${n} of ${of}`));
    wait.say('Working out the forecast…');
    state.notes = await notesP;
    try { state.plan = (await db.getShipmentPlan()).lines; } catch { state.plan = []; }
    try { state.stored = await db.getShippedRows(); state.meta = await db.getShippedMeta(); state.tablesMissing = false; } catch { state.stored = []; state.tablesMissing = true; }
    await loadColumns();
  }
  async function loadColumns() {
    try {
      const r = await db.getForecastColumns();
      state.columns = r.columns; state.cells = new Map(r.cells.map((c) => [`${c.columnId}|${c.styleName}`, c.value])); state.columnsMissing = false;
    } catch { state.columns = []; state.cells = new Map(); state.columnsMissing = true; }
  }

  function rangeChanged() {
    rangeMsg.textContent = '';
    if (!fromIn.value || !toIn.value) return;
    if (fromIn.value > toIn.value) { rangeMsg.textContent = 'The first month must not be after the last month.'; return; }
    state.from = fromIn.value; state.to = toIn.value; state.expanded = new Set();
    compute(); drawAll();
  }

  // How qty is plotted: on its exact date, or on the opening day of its week (each planner's own choice, remembered in this browser)
  let plotMode = 'date';
  try { const v = localStorage.getItem('forecast-plot'); if (/^(date|week:[0-6])$/.test(v ?? '')) plotMode = v; } catch { /* exact date */ }
  let sortMode = 'so';   // SO wise unless someone picked By style
  try { sortMode = localStorage.getItem('forecast-sort') === 'style' ? 'style' : 'so'; } catch { /* keep the default */ }
  function compute() {
    state.model = buildForecast({ orders: state.orders, plan: state.plan, shipped: state.stored, aliases: state.meta.aliases, corrections: state.meta.corrections, today: today(), from: state.from, to: state.to, notes: state.notes, weekStart: plotMode === 'date' ? null : Number(plotMode.slice(5)) });
    state.expanded = new Set([...state.expanded].filter((m) => state.model.months.includes(m)));
    state.model.rows = sortForecastRows(state.model.rows, sortMode);
    buildTable();
  }
  const buildTable = () => { state.table = forecastTable(state.model, { expanded: state.expanded, extras: state.columns, cells: state.cells }); };

  // ───────── grid
  function drawGrid() {
    const old = gridBox.firstChild;
    const keep = old ? { top: old.scrollTop, left: old.scrollLeft, sel: old.getSel?.() } : null;
    if (!state.orders.length) { clear(gridBox).append(h('p.muted', 'No orders yet. Import an SO first.')); return; }
    const grid = gridView(state.table, {
      onMonth: (m) => { if (state.expanded.has(m)) state.expanded.delete(m); else state.expanded.add(m); buildTable(); drawGrid(); },
      onColumn: (x, action) => openColumnForm(x, action),
      onCell: async (r, col, value) => {
        try { await db.saveForecastCell(col.extra.id, state.table.body[r].styleName, value); state.cells.set(`${col.extra.id}|${state.table.body[r].styleName}`, value); buildTable(); drawGrid(); } catch (ex) { showError(err, ex); }
      },
    });
    clear(gridBox).append(grid);
    if (keep) { grid.scrollTop = keep.top; grid.scrollLeft = keep.left; if (keep.sel) { grid.select(keep.sel.r, keep.sel.c); } }
  }

  // ───────── flags and corrections
  function drawFlags() {
    const { flags, unmatched } = state.model;
    flagsBtn.textContent = `${flags.length} flag${flags.length === 1 ? '' : 's'}`;
    flagsBtn.className = flags.length ? 'warn' : '';
    unmatchedNote.textContent = unmatched.length ? `${unmatched.length} shipped-file rows match no style yet. Fix them on the Daily shipped tab.` : '';
    const groups = Object.keys(KIND_LABEL).map((k) => [k, flags.filter((f) => f.kind === k)]).filter(([, l]) => l.length);
    const corrected = Object.entries(state.meta.corrections);
    const parts = [];
    if (groups.length) {
      for (const [k, list] of groups) {
        parts.push(h('section.flag-group', { 'data-kind': k }, h('h3', `${KIND_LABEL[k]} (${list.length})`),
          h('ul', list.map((f) => h('li', h('strong', `${f.styleName}${f.poNo ? ` · PO ${f.poNo}` : ''}`), ` ${f.text} `,
            f.poNo && (k === 'over' || k === 'late') ? h('button.correct', { type: 'button', onclick: (e) => openCorrection(f, e.target.closest('li')) }, 'Correct') : null)))));
      }
    } else parts.push(h('p.muted', 'No flags.'));
    if (corrected.length) {
      parts.push(h('section', { id: 'corrections' }, h('h3', 'Corrected POs'),
        h('ul', corrected.map(([po, c]) => h('li', `PO ${po}: shipped ${c.shippedQty ?? 'as file'}, excess ${c.excessQty ?? 'as file'}, short ${c.shortQty ?? 'as file'}. ${c.reason} `,
          h('button.clear-correction', { type: 'button', onclick: async () => { try { await db.clearForecastCorrection(po); delete state.meta.corrections[po]; refresh(); } catch (ex) { showError(err, ex); } } }, 'Clear'))))));
    }
    clear(flagsBox).append(...parts);
  }

  function openCorrection(flag, li) {
    li.querySelector('form')?.remove();
    const row = state.model.rows.find((r) => r.styleName === flag.styleName && r.soNo === flag.soNo);
    const po = row?.pos.find((p) => p.poNo === flag.poNo);
    const mk = (id, val) => h('input', { id, type: 'number', step: 'any', value: val ?? 0, min: 0 });
    const shipped = mk('corr-shipped', po?.shipped), excess = mk('corr-excess', po?.excess), short = mk('corr-short', po?.short);
    const reason = h('input', { id: 'corr-reason', type: 'text', placeholder: 'Why (one line)', size: 30 });
    const msg = h('span.error');
    const form = h('form.correct-form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!reason.value.trim()) { msg.textContent = 'Write a reason.'; return; }
      try {
        await db.saveForecastCorrection(flag.poNo, { shippedQty: Number(shipped.value), excessQty: Number(excess.value), shortQty: Number(short.value), reason: reason.value.trim() });
        state.meta.corrections[flag.poNo] = { shippedQty: Number(shipped.value), excessQty: Number(excess.value), shortQty: Number(short.value), reason: reason.value.trim() };
        refresh();
      } catch (ex) { msg.textContent = ex.message; }
    } }, h('label', 'Shipped ', shipped), ' ', h('label', 'Excess ', excess), ' ', h('label', 'Short ', short), ' ', reason, ' ', h('button', { type: 'submit', id: 'corr-save' }, 'Save'), ' ',
    h('button', { type: 'button', onclick: () => form.remove() }, 'Cancel'), ' ', msg);
    li.append(form);
  }

  // ───────── extra columns
  function openColumnForm(extra, action) {
    clear(formBox);
    if (action === 'delete') {
      formBox.append(h('section.card', { id: 'column-form' }, h('p', `Delete the column "${extra.name}" for everyone? Typed values in it are lost.`),
        h('button', { id: 'col-delete', type: 'button', onclick: async () => { try { await db.deleteForecastColumn(extra.id); await loadColumns(); refresh(); clear(formBox); } catch (ex) { showError(err, ex); } } }, 'Delete column'), ' ',
        h('button', { type: 'button', onclick: () => clear(formBox) }, 'Cancel')));
      return;
    }
    const base = state.table.cols.filter((c) => !c.extra).map((c) => normName(c.ctx ?? c.label));
    const name = h('input', { id: 'col-name', type: 'text', value: extra?.name ?? '', placeholder: 'Column name' });
    const kind = h('select', { id: 'col-kind', onchange: () => { formulaRow.hidden = kind.value !== 'formula'; check(); } },
      h('option', { value: 'text', selected: extra?.kind !== 'formula' }, 'Text (typed per style)'), h('option', { value: 'formula', selected: extra?.kind === 'formula' }, 'Formula'));
    const formula = h('textarea', { id: 'col-formula', rows: 2, cols: 50, placeholder: '=[Balance]*[Price/pcs]', value: extra?.formula ?? '', oninput: () => check() });
    const names = formulaColumnNames(state.table).filter((n) => !extra || normName(n) !== normName(extra.name));
    const insert = h('select', { id: 'col-insert', onchange: () => { if (insert.value) { formula.value = `${formula.value || '='}[${insert.value}]`; insert.value = ''; check(); formula.focus(); } } },
      h('option', { value: '' }, 'Insert column…'), ...names.map((n) => h('option', { value: n }, n)));
    const status = h('p.small', { id: 'col-check' });
    const formulaRow = h('div', { hidden: kind.value !== 'formula' }, formula, h('div', insert, h('span.muted.small', ' Use + − * / ( ), comparisons, and SUM IF MIN MAX ROUND ABS AVERAGE. A column name goes in [brackets].')));
    let error = '';
    function check() {
      error = '';
      const n = name.value.trim();
      if (!n) error = 'Give the column a name.';
      else if (base.includes(normName(n))) error = 'That name is used by a built-in column.';
      else if (state.columns.some((c) => c.id !== extra?.id && normName(c.name) === normName(n))) error = 'Another extra column has that name.';
      else if (kind.value === 'formula') {
        try {
          const tree = parseFormula(formula.value);
          if (formulaNames(tree).some((x) => extra && normName(x) === normName(extra.name))) throw new Error('A formula cannot use its own column.');
          const sample = evaluateFormula(tree, formulaLookup(state.table, 0));
          status.textContent = `Sample (first style): ${sample === null ? '(blank)' : typeof sample === 'number' ? fmt.dec(sample) : sample}`; status.className = 'small muted';
        } catch (ex) { error = ex.message; }
      }
      if (error) { status.textContent = error; status.className = 'small error'; } else if (kind.value === 'text') { status.textContent = ''; }
    }
    name.addEventListener('input', check);
    formBox.append(h('section.card', { id: 'column-form' }, h('h3', extra ? `Edit column "${extra.name}"` : 'Add a column'),
      h('p', name, ' ', extra ? h('span.muted', kind.selectedOptions[0].text) : kind), formulaRow, status,
      h('button', { id: 'col-save', type: 'button', onclick: async () => {
        check(); if (error) return;
        try {
          await db.saveForecastColumn({ id: extra?.id, name: name.value.trim(), kind: extra?.kind ?? kind.value, formula: (extra?.kind ?? kind.value) === 'formula' ? formula.value.trim() : null });
          await loadColumns(); refresh(); clear(formBox);
        } catch (ex) { showError(err, ex); }
      } }, 'Save column'), ' ', h('button', { type: 'button', onclick: () => clear(formBox) }, 'Cancel')));
    if (extra) { kind.disabled = true; }
    check();
  }

  // ───────── Excel
  async function download() {
    const { model, table } = state;
    const byPo = [['Style', 'SO', 'PO', 'Ordered', 'Excess', 'Shipped', 'Short', 'Open', 'Corrected', 'Reason'],
      ...model.rows.flatMap((r) => r.pos.map((p) => [r.styleName, r.soNo, p.poNo, p.ordered, p.excess, p.shipped, p.short, p.open, p.corrected ? 'yes' : '', p.reason]))];
    try { downloadBlob(`Shipment_forecast_${state.from}_${state.to}.xlsx`, await styledWorkbookBlob([forecastLayout(table, { from: state.from, to: state.to }), shippedByPoLayout(byPo)])); } catch (ex) { showError(err, ex); }
  }

  const refresh = () => { compute(); drawAll(); };
  function drawAll() {
    notice.textContent = state.tablesMissing ? 'The shipped-file tables are not in the database yet, so Shipped shows 0. Run the forecast SQL update (docs/setup.md).' : '';
    addBtn.disabled = state.columnsMissing; addBtn.title = state.columnsMissing ? 'Run the forecast SQL update first' : '';
    drawFlags(); drawDash(); drawGrid();
  }

  const sortSel = h('select', { id: 'fc-sort', title: 'Order of the rows',
    onchange: () => { sortMode = sortSel.value; try { localStorage.setItem('forecast-sort', sortMode); } catch { /* not saved */ } refresh(); } },
    h('option', { value: 'style', selected: sortMode === 'style' }, 'By style'), h('option', { value: 'so', selected: sortMode === 'so' }, 'By SO (SO wise)'));
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const plotSel = h('select', { id: 'fc-plot', title: 'Plot each qty on its exact date, or on the opening day of its week (the week counts in the month it opens in)',
    onchange: () => { plotMode = plotSel.value; try { localStorage.setItem('forecast-plot', plotMode); } catch { /* not saved */ } refresh(); } },
    h('option', { value: 'date', selected: plotMode === 'date' }, 'Day wise (exact date)'),
    [1, 2, 3, 4, 5, 6, 0].map((d) => h('option', { value: `week:${d}`, selected: plotMode === `week:${d}` }, `Week wise (opens ${DAYS[d]})`)));
  const addBtn = h('button', { id: 'add-column', type: 'button', 'data-icon': 'plus', onclick: () => openColumnForm(null, 'add') }, 'Add column');
  const dl = h('button', { id: 'download-forecast', type: 'button', 'data-icon': 'download', onclick: download }, 'Download (Excel)');
  const reset = h('button', { id: 'fc-reset', type: 'button', 'data-icon': 'calendar', onclick: () => { fromIn.value = now; toIn.value = addMonths(now, 3); rangeChanged(); } }, 'Next 4 months');
  el.append(h('h1', 'Shipment forecast'), err, notice,
    h('div.controls', h('label', 'From ', fromIn), h('label', 'To ', toIn), reset, h('span.tool-sep'), h('label', 'Plot ', plotSel), h('label', 'Sort ', sortSel), rangeMsg, h('span.spacer'), dashBtn, flagsBtn, addBtn, dl),
    unmatchedNote, dashBox, formBox, flagsBox, gridBox,
    helpNote('Click a cell and move with the arrow keys, Tab or Enter. Shift+arrows select a block, Ctrl+C copies it. Double-click a typed extra column to edit it. Plot: Day wise puts each PO qty on its exact date (a month is the calendar month); Week wise puts it on the opening day of its week, and the week counts in the month it opens in. [+] opens the days or weeks. Open qty stays in its month even when its date has passed; Past due only holds open qty from before the first month shown.'));
  flagsBox.hidden = true;
  try { await load(); compute(); drawAll(); } catch (ex) { showError(err, ex); }
}
