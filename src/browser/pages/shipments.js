// shipments.js — the Shipments screen: upload the buyer's ex-factory plan file, pick ONE shipment week (or month) and see it
// as the owner's "24-Nov" sheet (pages/weekSheet.js), with what is at risk and what the buyer moved for that week.
// Weeks are named by their Monday (Mon–Thu in that week, Fri–Sun in the Monday before). "As of" shows fabric and cutting
// as they stood on a past day. Lines of SOs or POs that are not in the app are shown greyed. Typed values (scan qty, TR,
// cutting status, corrections, merchandiser) are saved as they are typed; a correction changes the balances, totals and risk.
// Depends on: db.js, ui.js, files, weekSheet, lib/weekSheetGrid, lib/parseBuyerPlan, shipmentRisk, shipmentSheet, shipmentWeeks. Used by: app.js route #/shipments.
import { db } from '../db.js';
import { h, fmt, showError, clear } from '../ui.js';
import { readWorkbook, workbookBlob, downloadBlob } from '../files.js';
import { take } from '../handoff.js';
import { parseBuyerPlan } from '../../lib/parseBuyerPlan.js';
import { shipmentRisk } from '../../lib/shipmentRisk.js';
import { buildWeekSheet, periodsOf, correctionWrites } from '../../lib/shipmentSheet.js';
import { weekOf, monthOf, weekBasisDate } from '../../lib/shipmentWeeks.js';
import { weekSheetGrid, pendingFabricGrid } from '../../lib/weekSheetGrid.js';
import { weekSheetLayout, pendingLayout } from '../../lib/sheetLayout.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { drawSheet, replaceBlock, patchTotals, blockKey } from './weekSheet.js';
import { columnFilters } from '../columnFilter.js';
import { enableGridNav } from '../gridNav.js';

const today = () => new Date().toLocaleDateString('en-CA');
const FIELD_LABEL = { proposedIhod: 'Proposed IHOD', actualIhod: 'Actual IHOD', exfactoryDate: 'Ex-factory date', orderQty: 'Order qty', added: 'New line', removed: 'Removed from buyer file' };
const showValue = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt.date(v) : v === '' ? '(empty)' : fmt.qty(Number(v)));
const monthName = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function render(el) {
  const state = { plan: { upload: null, lines: [] }, changes: [], orders: new Map(), notes: { lines: [], fabrics: [] }, asOf: '', basis: 'proposed', mode: 'week', period: '', sheet: null };
  const err = h('div.error');
  const result = h('p.muted', { id: 'plan-result' });
  // The risks open in a window (button next to Download); the week sheet and the risk table both have Excel-style column filters.
  const riskBox = h('div', { id: 'risk-list' });
  const riskDialog = h('dialog.risk-dialog', { id: 'risk-dialog' });
  const riskBtn = h('button.risk-btn', { id: 'risk-open', type: 'button', onclick: () => { drawRisk(); riskDialog.showModal(); } }, 'Risks');
  let riskReason = 'all';
  const sheetFilterBar = h('div.filter-bar', { id: 'sheet-filter-bar', hidden: true });
  const sheetFilters = columnFilters({ onChange: ({ shown, total, active }) => {
    sheetFilterBar.hidden = !active;
    clear(sheetFilterBar).append(h('span.small', `Filtered: ${shown} of ${total} rows. Totals still show the whole ${state.mode}.`), h('button', { type: 'button', id: 'sheet-filter-clear', onclick: () => sheetFilters.clear() }, 'Clear filters'));
  } });
  const movedBox = h('div', { id: 'moved-list' });
  const titleBox = h('h2', { id: 'sheet-title' });
  const sheetBox = h('div', { id: 'sheet' });
  const downloadBtn = h('button', { id: 'download-week', type: 'button', disabled: true, onclick: download }, 'Download this week (Excel)');
  let notesMissing = false;
  const notice = h('p.error', { id: 'notes-missing' });
  const periodSel = h('select', { id: 'period', onchange: (e) => { state.period = e.target.value; draw(); } });

  async function load() {
    state.plan = await db.getShipmentPlan();
    state.changes = state.plan.upload ? await db.getShipmentChanges(state.plan.upload.id) : [];
    // typed values live in tables from the shipment-sheet SQL update; without them the page still shows the plan (nothing typed can be saved)
    try { state.notes = await db.getShipmentNotes(); notesMissing = false; } catch { state.notes = { lines: [], fabrics: [] }; notesMissing = true; }
    state.orders = new Map();
    for (const so of new Set(state.plan.lines.map((l) => l.soNo).filter(Boolean))) {
      const order = await db.getOrder(so);
      if (order) state.orders.set(so, order);
    }
  }

  async function onFile(file) {
    showError(err, null);
    try {
      const sheets = await readWorkbook(file);
      const rows = Object.values(sheets).find((r) => r[0] && Object.keys(r[0]).some((k) => k.trim() === 'Proposed IHOD'));
      if (!rows) throw new Error('This is not the buyer ex-factory plan file (no "Proposed IHOD" column found).');
      const { lines, warnings } = parseBuyerPlan(rows);
      const saved = await db.saveBuyerPlan(file.name, lines);
      await load();
      const inApp = lines.filter((l) => state.orders.has(l.soNo)).length;
      result.textContent = `Saved ${lines.length} lines from ${file.name}; ${inApp} are for SOs in the app. `
        + (saved.changes.length ? `${saved.changes.length} changes since the previous upload.` : 'No changes since the previous upload (or this is the first upload).')
        + (warnings.length ? ` ${warnings.length} rows skipped.` : '');
      draw();
    } catch (ex) { showError(err, ex); }
  }

  // ───────── period (week or month) ─────────
  const periodOfLine = (l) => { const d = weekBasisDate(l, state.basis); return !d ? null : state.mode === 'month' ? monthOf(d) : weekOf(d); };
  const periodOfDate = (iso) => (!iso ? null : state.mode === 'month' ? monthOf(iso) : weekOf(iso));
  const periodName = (k) => (state.mode === 'month' ? monthName(k) : `Shipment: ${fmt.date(k)}`);
  function fillPeriods() {
    const periods = periodsOf(state.plan.lines, state.mode, state.basis);
    if (!periods.includes(state.period)) {
      const now = periodOfDate(today());
      state.period = periods.find((p) => p >= now) ?? periods.at(-1) ?? '';
    }
    clear(periodSel).append(...periods.map((p) => h('option', { value: p, selected: p === state.period }, periodName(p))));
    periodSel.disabled = !periods.length;
    return periods;
  }
  const step = (n) => {
    const periods = periodsOf(state.plan.lines, state.mode, state.basis);
    const next = periods[periods.indexOf(state.period) + n];
    if (next) { state.period = next; draw(); }
  };

  // ───────── risk and moved lists (for the chosen period) ─────────
  const asOfDay = () => state.asOf || today();
  const rowsNow = () => state.plan.lines.filter((l) => periodOfLine(l) === state.period)
    .map((l) => ({ l, date: weekBasisDate(l, state.basis), risk: shipmentRisk(l, state.orders.get(l.soNo) ?? null, state.asOf || null, asOfDay(), state.notes) }));
  const REASONS = [['all', 'All'], ['fabricOpen', 'Fabric open'], ['fabricLate', 'Fabric late'], ['cutBehind', 'Cutting behind']];
  const riskRow = (r) => {
    const l = r.l;
    return h('tr', { 'data-frow': 1, 'data-po': l.poNo },
      h('td.nowrap', l.poNo), h('td.nowrap', l.itemNo), h('td', l.destination), h('td', l.styleName), h('td.num', fmt.qty(l.orderQty)),
      h('td.nowrap', fmt.date(l.proposedIhod)), h('td.nowrap', fmt.date(l.actualIhod)), h('td.nowrap', fmt.date(l.exfactoryDate)),
      h('td.nowrap', l.trShoNo), h('td', l.buyerRemarks),
      h('td.why', { 'data-f': r.risk.details.join(' | ') }, r.risk.details.length ? h('ul', r.risk.details.map((d) => h('li', d))) : ''));
  };
  const RISK_HEAD = ['PO', 'Item', 'Destination', 'Style', 'Qty', 'Proposed IHOD', 'Actual IHOD', 'Ex-factory', 'TR & SHO', 'Buyer remarks', 'Why'];
  const riskFilters = columnFilters({ onChange: ({ shown, total }) => { const c = riskDialog.querySelector('.risk-count'); if (c) c.textContent = shown === total ? `${total}` : `${shown} of ${total}`; } });

  function drawRisk() {
    const risky = rowsNow().filter((r) => r.risk.atRisk).sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
    riskBtn.textContent = `Risks (${risky.length})`;
    riskBtn.classList.toggle('on', risky.length > 0);
    const shown = risky.filter((r) => riskReason === 'all' || r.risk.flags[riskReason]);
    const chips = h('div.chips', REASONS.map(([k, t]) => h('button.chip', { type: 'button', className: `chip${riskReason === k ? ' on' : ''}`, 'data-reason': k,
      onclick: () => { riskReason = k; drawRisk(); } }, `${t}${k === 'all' ? '' : ` (${risky.filter((r) => r.risk.flags[k]).length})`}`)));
    const table = h('table.risk', h('thead', h('tr', RISK_HEAD.map((t) => h('th', t)))), h('tbody', shown.map(riskRow)));
    clear(riskBox).append(...(shown.length || risky.length ? [chips, h('div.table-wrap', table)]
      : [h('p.muted', state.plan.upload ? 'Nothing at risk for the SOs in the app.' : 'Upload the buyer file to start.')]));
    clear(riskDialog).append(
      h('div.risk-head', h('h2', `Risks — ${state.period ? periodName(state.period) : ''} (`, h('span.risk-count', `${shown.length}`), ')'),
        h('button.risk-close', { type: 'button', onclick: () => riskDialog.close() }, 'Close')),
      h('div.risk-body', riskBox));
    if (shown.length) riskFilters.attach(table, 'tbody tr[data-frow]');
  }

  function drawMoved() {
    const key = (c) => `${c.poNo}|${c.itemNo}|${c.seq}`;
    const lineOf = new Map(state.plan.lines.map((l) => [key(l), l]));
    const DATE_FIELDS = new Set(['proposedIhod', 'actualIhod', 'exfactoryDate']);
    // a change belongs to this period when the line is in it now, or the moved date was in it before or after; removed lines are always listed
    const mine = state.changes.filter((c) => c.field === 'removed' || periodOfLine(lineOf.get(key(c)) ?? {}) === state.period
      || (DATE_FIELDS.has(c.field) && [c.oldValue, c.newValue].some((v) => periodOfDate(v) === state.period)));
    const shown = mine.slice(0, 300);
    clear(movedBox).append(h('h2', `Moved by buyer since the previous upload (${mine.length})`),
      mine.length ? h('ul.small', shown.map((c) => h('li', `PO ${c.poNo} item ${c.itemNo}${c.seq > 1 ? ` (part ${c.seq})` : ''} ${lineOf.get(key(c))?.styleName ?? ''}: `,
        c.field === 'added' || c.field === 'removed' ? FIELD_LABEL[c.field] : `${FIELD_LABEL[c.field]} ${showValue(c.oldValue)} → ${showValue(c.newValue)}`)),
        mine.length > shown.length ? h('li', `… and ${mine.length - shown.length} more`) : '')
        : h('p.muted', state.plan.upload ? 'No changes for this period (or this is the first upload, so there is nothing to compare).' : ''));
  }

  // ───────── the sheet ─────────
  const sheetNow = () => buildWeekSheet({ lines: state.plan.lines, orders: state.orders, notes: state.notes, period: state.period, mode: state.mode, basis: state.basis, asOf: state.asOf || null });
  const guard = (fn) => async (...a) => { try { showError(err, null); await fn(...a); } catch (ex) { showError(err, ex); } };
  const mergeLineNote = (line, values) => {
    let n = state.notes.lines.find((x) => x.poNo === line.poNo && x.itemNo === line.itemNo && x.seq === line.seq);
    if (!n) state.notes.lines.push(n = { poNo: line.poNo, itemNo: line.itemNo, seq: line.seq, scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '' });
    Object.assign(n, values);
  };
  const handlers = {
    line: guard(async (line, values) => { await db.saveLineNote(line.poNo, line.itemNo, line.seq, values); mergeLineNote(line, values); patchTotals(sheetBox, (state.sheet = sheetNow())); }),
    // a fabric row is cumulative: its typed cutting status is kept on every PO item behind it
    fabric: guard(async (row, values) => { for (const p of row.parts) await db.saveFabricNote(p.poNo, p.itemNo, p.seq, p.fabricId, values); state.notes = await db.getShipmentNotes(); }),
    merchandiser: guard(async (block, name) => {
      await db.setMerchandiser(block.styleId, name);
      const style = state.orders.get(block.soNo)?.styles.find((x) => x.id === block.styleId);
      if (style) style.merchandiser = name || null;
    }),
    // the number typed on a cumulative row is stored on its first PO item: that item's correction = typed number minus the app's numbers of the others,
    // so the risk rules (per PO item) and the cumulative row always agree. Any earlier correction behind the row is cleared first.
    correct: async (row, c) => {
      for (const w of correctionWrites(row, c)) await db.saveFabricNote(w.poNo, w.itemNo, w.seq, w.fabricId, w.values);
      state.notes = await db.getShipmentNotes();
      state.sheet = sheetNow();
      const first = row.parts[0];
      const block = state.sheet.blocks.find((b) => b.lines.some((lb) => lb.line.poNo === first.poNo && lb.line.itemNo === first.itemNo));
      if (block) { replaceBlock(sheetBox, block, handlers); sheetFilters.apply(); }
      patchTotals(sheetBox, state.sheet);
      drawRisk();
    },
  };

  const buyerName = () => { const n = [...state.orders.values()].find((o) => o.buyer?.name)?.buyer.name ?? 'Hugo Boss'; return n.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()); };
  async function download() {
    const sheet = sheetNow();
    const buyer = buyerName();
    const main = weekSheetGrid(sheet, state.period, state.mode), pending = pendingFabricGrid(sheet, state.period, state.mode, buyer);
    const info = { period: state.period, mode: state.mode, buyer: buyer.toUpperCase(), lines: sheet.blocks.reduce((t, b) => t + b.lines.length, 0), pcs: sheet.totals.orderQty };
    try {
      downloadBlob(`Shipment_${state.period}.xlsx`, await styledWorkbookBlob([weekSheetLayout(main, info), pendingLayout(pending)]));
    } catch {   // the formatted file could not be made (library did not load): give the plain one
      downloadBlob(`Shipment_${state.period}.xlsx`, workbookBlob({ [main.name]: main.grid, [pending.name]: pending.grid }));
    }
  }

  function drawSheetBox() {
    state.sheet = sheetNow();
    downloadBtn.disabled = !state.sheet.blocks.length;
    const lines = state.sheet.blocks.flatMap((b) => b.lines);
    const atRisk = rowsNow().filter((r) => r.risk.atRisk).length;
    clear(titleBox).append(state.period ? periodName(state.period) : 'Shipments', state.period ? h('span.muted.small', `  ${lines.length} lines · ${fmt.qty(state.sheet.totals.orderQty)} pcs`) : '', atRisk ? h('span.pill.warn', ` ${atRisk} at risk`) : '');
    drawRisk();
    drawSheet(sheetBox, state.sheet, handlers, 'No shipment lines yet. Upload the buyer file to start.');
    sheetFilters.attach(sheetBox.querySelector('table.sheet'), 'tbody tr.line-row, tbody tr.fabric-row, tbody tr.not-in-app');
  }

  function draw() {
    notice.textContent = notesMissing ? 'The typed values (scan qty, TR, cutting status, corrections, merchandiser) cannot be loaded or saved yet: run the shipment sheet SQL update (2026-12-03-shipment-sheet.sql) in Supabase.' : '';
    fillPeriods();
    drawMoved();
    drawSheetBox();
  }

  const input = h('input', { type: 'file', id: 'plan-file', accept: '.xls,.xlsx', onchange: () => input.files[0] && onFile(input.files[0]) });
  const select = (id, opts, key) => h('select', { id, onchange: (e) => { state[key] = e.target.value; draw(); } }, opts.map(([v, t]) => h('option', { value: v, selected: state[key] === v }, t)));
  enableGridNav(el);
  el.append(h('h1', 'Shipments'),
    h('div.card', h('p', 'Upload the buyer\'s ex-factory plan file (it changes twice a week). Lines of SOs or POs that are not in the app are kept but greyed.'), input, result, err),
    h('div.card.row', h('button', { id: 'period-prev', type: 'button', onclick: () => step(-1) }, '◀'), periodSel, h('button', { id: 'period-next', type: 'button', onclick: () => step(1) }, '▶'), downloadBtn, riskBtn,
      h('label', 'As of ', h('input', { type: 'date', id: 'as-of', onchange: (e) => { state.asOf = e.target.value; draw(); } })),
      h('label', 'Week by ', select('basis', [['proposed', 'Proposed IHOD'], ['actual', 'Actual IHOD'], ['exfactory', 'Ex-factory date']], 'basis')),
      h('label', 'View ', select('view-mode', [['week', 'Week'], ['month', 'Month']], 'mode'))),
    notice, movedBox, titleBox, sheetFilterBar, sheetBox, riskDialog);
  try { await load(); } catch (ex) { showError(err, ex); }
  draw();
  const waiting = take('shipments');
  if (waiting?.[0]) await onFile(waiting[0]);
}
