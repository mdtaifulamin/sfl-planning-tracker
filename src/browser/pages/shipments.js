// shipments.js — the Shipments screen: upload the buyer's ex-factory plan file, pick ONE shipment week (or month) and see it
// as the owner's "24-Nov" sheet (pages/weekSheet.js), with what is at risk and what the buyer moved for that week.
// Weeks are named by their opening day (Settings › Shipment week; Monday unless an admin changes it). "As of" shows fabric and cutting
// as they stood on a past day. Lines of SOs or POs that are not in the app are shown greyed. Typed values (scan qty, TR,
// cutting status, corrections, merchandiser) are saved as they are typed; a correction changes the balances, totals and risk.
// Depends on: db.js, ui.js, files, weekSheet, lib/weekSheetGrid, lib/parseBuyerPlan, shipmentRisk, shipmentSheet, shipmentWeeks. Used by: app.js route #/shipments.
import { readOrders } from '../allOrders.js';
import { canWriteTab } from '../../lib/tabGroups.js';
import { db } from '../db.js';
import { h, fmt, showError, clear, loadingView } from '../ui.js';
import { readWorkbook, workbookBlob, downloadBlob } from '../files.js';
import { missingWindow } from './missingDialog.js';
import { newWindow } from './newDialog.js';
import { take } from '../handoff.js';
import { parseBuyerPlan } from '../../lib/parseBuyerPlan.js';
import { shipmentRisk } from '../../lib/shipmentRisk.js';
import { buildWeekSheet, periodsOf, correctionWrites, adjustWrites } from '../../lib/shipmentSheet.js';
import { weekFabricSummary, RIB_PARTS } from '../../lib/weekFabricSummary.js';
import { weekOf, monthOf, weekBasisDate, WEEKDAYS } from '../../lib/shipmentWeeks.js';
import { weekSheetGrid, pendingFabricGrid, deliveryBalanceGrid } from '../../lib/weekSheetGrid.js';
import { weekSheetLayout, pendingLayout, deliveryBalanceLayout } from '../../lib/sheetLayout.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { drawSheet, replaceBlock, markTyping, patchTotals, blockKey, filterBlock, lineTexts, fabricTexts, HEAD, LEFT_COLS } from './weekSheet.js';
import { columnFilters, openFilterMenu } from '../columnFilter.js';
import { enableGridNav } from '../gridNav.js';
import { deletePosWindow } from './deletePosDialog.js';

const today = () => new Date().toLocaleDateString('en-CA');
const FIELD_LABEL = { proposedIhod: 'Proposed IHOD', actualIhod: 'Actual IHOD', exfactoryDate: 'Ex-factory date', orderQty: 'Order qty', added: 'New line', removed: 'Removed from buyer file' };
const showValue = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt.date(v) : v === '' ? '(empty)' : fmt.qty(Number(v)));
const monthName = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function render(el, _params, me) {
  const state = { plan: { upload: null, lines: [] }, changes: [], orders: new Map(), notes: { lines: [], fabrics: [] }, asOf: '', weekStart: 1, basis: 'proposed', mode: 'week', period: '', sheet: null };
  const err = h('div.error');
  const result = h('p.muted', { id: 'plan-result' });
  // The risks open in a window (button next to Download); the week sheet and the risk table both have Excel-style column filters.
  const riskBox = h('div', { id: 'risk-list' });
  const riskDialog = h('dialog.risk-dialog', { id: 'risk-dialog' });
  const riskBtn = h('button.risk-btn', { id: 'risk-open', type: 'button', 'data-icon': 'alert', onclick: () => { drawRisk(); riskDialog.showModal(); } }, 'Risks');
  let riskReason = 'all';
  // POs in the buyer file not in the app yet (whole file by default) — button next to Risks
  const missing = missingWindow({ lines: () => state.plan.lines, orders: () => state.orders, unread: () => state.unread ?? [],
    inPeriod: (l) => periodOfLine(l) === state.period, periodLabel: () => (state.period ? periodName(state.period) : 'this week'), today: () => today() });
  // POs new in the buyer file (or moved into another week), per ship week, with the fabric they need — button next to Missing POs
  const fresh = newWindow({ lines: () => state.plan.lines, orders: () => state.orders, upload: () => state.plan.upload, lastChanges: () => state.changes,
    weekStart: () => state.weekStart, inPeriod: (l) => periodOfLine(l) === state.period, periodLabel: () => (state.period ? periodName(state.period) : 'this week') });
  // POs from a wrong ex-factory file (not real orders): tick and delete them, with Undo (owner, 13 Dec 2026)
  const delPos = deletePosWindow({ lines: () => state.plan?.lines ?? [], inApp: (so) => state.orders?.has(so), readOnly: () => !canWriteTab(me, 'shipments'),
    onDone: async () => { await load(); draw(); } });
  const sheetFilterBar = h('div.filter-bar', { id: 'sheet-filter-bar', hidden: true });
  // The sheet's filters work on the data, not on the screen rows: the lines (left) and the fabric rows (right) of a style are two separate lists.
  const sheetCols = new Map();                          // column index → filter ({values,min,max})
  const columnTexts = (col) => (state.sheet?.blocks ?? []).flatMap((b) => (col < 2 ? b.lines.map((lb) => lineTexts(lb, b)[col])
    : col < LEFT_COLS ? b.lines.map((lb) => lineTexts(lb, b)[col]) : b.fabrics.map((row) => fabricTexts(row)[col])));
  const onSheetFilter = (col, btn) => openFilterMenu({ btn, title: HEAD[col], texts: columnTexts(col), current: sheetCols.get(col),
    onApply: (f) => { if (f) sheetCols.set(col, f); else sheetCols.delete(col); drawSheetBox(); } });
  const drawFilterBar = () => {
    const blocks = state.sheet?.blocks ?? [];
    const shown = blocks.map((b) => filterBlock(b, sheetCols)).filter(Boolean);
    const n = (list, f) => list.reduce((t, b) => t + f(b).length, 0);
    sheetFilterBar.hidden = !sheetCols.size;
    clear(sheetFilterBar).append(h('span.small', `Filtered: ${n(shown, (b) => b.lines)} of ${n(blocks, (b) => b.lines)} lines, ${n(shown, (b) => b.fabrics)} of ${n(blocks, (b) => b.fabrics)} fabric rows. Totals still show the whole ${state.mode}.`),
      h('button', { type: 'button', id: 'sheet-filter-clear', onclick: () => { sheetCols.clear(); drawSheetBox(); } }, 'Clear filters'));
  };
  const movedBox = h('div', { id: 'moved-list' });
  const titleBox = h('h2', { id: 'sheet-title' });
  const sheetBox = h('div', { id: 'sheet' });
  const summaryBox = h('section', { id: 'week-fabric-summary' });
  const downloadBtn = h('button', { id: 'download-week', type: 'button', 'data-icon': 'download', disabled: true, onclick: download }, 'Download this week (Excel)');
  let notesMissing = false;
  const notice = h('p.error', { id: 'notes-missing' });
  const periodSel = h('select', { id: 'period', onchange: (e) => { state.period = e.target.value; draw(); } });

  async function load() {
    // the plan, the typed values and the orders are read side by side (not one after the other): much faster with many SOs
    const weekStartP = db.getWeekStart().catch(() => 1);
    const itemsP = db.getItemTypes().catch(() => undefined);   // Settings › Item types (lead days for the risk check)   // Settings › Shipment week (one for everyone)
    const notesP = db.getShipmentNotes().then((n) => { notesMissing = false; return n; })
      // typed values live in tables from the shipment-sheet SQL update; without them the page still shows the plan (nothing typed can be saved)
      .catch(() => { notesMissing = true; return { lines: [], fabrics: [] }; });
    const wait = loadingView('Loading the buyer plan…');
    if (!state.sheet) clear(sheetBox).append(wait);   // first load only; later reloads keep the sheet on screen
    state.plan = await db.getShipmentPlan();
    const sos = [...new Set(state.plan.lines.map((l) => l.soNo).filter(Boolean))];
    const [changes, notes, read] = await Promise.all([
      state.plan.upload ? db.getShipmentChanges(state.plan.upload.id) : [], notesP, readOrders(db, sos, { onProgress: (n, of) => wait.say(`Loading orders… ${n} of ${of}`) })]);
    state.changes = changes; state.notes = notes; state.weekStart = await weekStartP; state.items = await itemsP;
    periodSel.title = `Shipment weeks open on ${WEEKDAYS[state.weekStart]} (Settings › Shipment week)`;
    state.orders = new Map(read.orders.map((o) => [o.so_no, o]));
    // an SO that still could not be read is named, so its lines are not mistaken for "not in the app"
    state.unread = read.failed.map((f) => f.soNo);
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
  const periodOfLine = (l) => { const d = weekBasisDate(l, state.basis); return !d ? null : state.mode === 'month' ? monthOf(d, state.weekStart) : weekOf(d, state.weekStart); };
  const periodOfDate = (iso) => (!iso ? null : state.mode === 'month' ? monthOf(iso, state.weekStart) : weekOf(iso, state.weekStart));
  const periodName = (k) => (state.mode === 'month' ? monthName(k) : `Shipment: ${fmt.date(k)}`);
  function fillPeriods() {
    const periods = periodsOf(state.plan.lines, state.mode, state.basis, state.weekStart);
    if (!periods.includes(state.period)) {
      // the week (or month) the planner looked at last, unless it is already past; otherwise the current one
      const now = periodOfDate(today());
      let saved = null;
      try { saved = localStorage.getItem(`shipments-period-${state.mode}`); } catch { /* none */ }
      state.period = saved && saved >= now && periods.includes(saved) ? saved : periods.find((p) => p >= now) ?? periods.at(-1) ?? '';
    }
    try { if (state.period) localStorage.setItem(`shipments-period-${state.mode}`, state.period); } catch { /* not remembered */ }
    clear(periodSel).append(...periods.map((p) => h('option', { value: p, selected: p === state.period }, periodName(p))));
    periodSel.disabled = !periods.length;
    return periods;
  }
  const step = (n) => {
    const periods = periodsOf(state.plan.lines, state.mode, state.basis, state.weekStart);
    const next = periods[periods.indexOf(state.period) + n];
    if (next) { state.period = next; draw(); }
  };

  // ───────── risk and moved lists (for the chosen period) ─────────
  const asOfDay = () => state.asOf || today();
  const rowsNow = () => state.plan.lines.filter((l) => periodOfLine(l) === state.period)
    .map((l) => ({ l, date: weekBasisDate(l, state.basis), risk: shipmentRisk(l, state.orders.get(l.soNo) ?? null, state.asOf || null, asOfDay(), state.notes, state.items) }));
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
    missing.refresh(); fresh.refresh();
  }

  // Changes since the previous upload: one compact line with counts per kind and a button; the full list opens in a window
  // (owner, 6 Dec 2026: the long list pushed the week sheet far down)
  const KIND = { removed: 'Removed', date: 'Date moved', qty: 'Qty changed', ex: 'Ex-factory set', added: 'New line' };
  const kindOf = (c) => (c.field === 'removed' ? 'removed' : c.field === 'added' ? 'added' : c.field === 'orderQty' ? 'qty'
    : c.field === 'exfactoryDate' && !c.oldValue ? 'ex' : 'date');
  let chKind = 'all', chText = '', chScope = 'period';
  const changesDialog = h('dialog.risk-dialog.missing-dialog', { id: 'changes-dialog' });
  function changesOf(scope) {
    const key = (c) => `${c.poNo}|${c.itemNo}|${c.seq}`;
    const lineOf = new Map(state.plan.lines.map((l) => [key(l), l]));
    const DATE_FIELDS = new Set(['proposedIhod', 'actualIhod', 'exfactoryDate']);
    // in this period: the line is in it now, or the moved date was in it before or after; removed lines are always listed
    const list = scope === 'all' ? state.changes : state.changes.filter((c) => c.field === 'removed' || periodOfLine(lineOf.get(key(c)) ?? {}) === state.period
      || (DATE_FIELDS.has(c.field) && [c.oldValue, c.newValue].some((v) => periodOfDate(v) === state.period)));
    return list.map((c) => ({ ...c, kind: kindOf(c), line: lineOf.get(key(c)) ?? null }));
  }
  function drawChangesDialog() {
    const all = changesOf(chScope);
    const shown = all.filter((c) => (chKind === 'all' || c.kind === chKind)
      && (!chText || [c.poNo, c.line?.styleName, c.line?.soNo].join(' ').toLowerCase().includes(chText.toLowerCase())));
    const count = (k) => all.filter((c) => c.kind === k).length;
    const chip = (k, t) => h('button.chip', { type: 'button', className: `chip${chKind === k ? ' on' : ''}`, 'data-kind': k, onclick: () => { chKind = k; drawChangesDialog(); } }, k === 'all' ? t : `${t} (${count(k)})`);
    const search = h('input', { id: 'changes-search', type: 'search', placeholder: 'Search SO, PO or style', value: chText,
      oninput: (e) => { chText = e.target.value; const pos = e.target.selectionStart; drawChangesDialog(); const x = document.getElementById('changes-search'); x?.focus(); x?.setSelectionRange(pos, pos); } });
    const scope = h('select', { id: 'changes-scope', onchange: (e) => { chScope = e.target.value; drawChangesDialog(); } },
      h('option', { value: 'period', selected: chScope === 'period' }, `Only ${state.period ? periodName(state.period) : 'this week'}`), h('option', { value: 'all', selected: chScope === 'all' }, 'All weeks'));
    const fromTo = (c) => (c.kind === 'removed' || c.kind === 'added' ? ['', ''] : [showValue(c.oldValue), showValue(c.newValue)]);
    const excel = () => downloadBlob(`Changes since previous upload ${today()}.xlsx`, workbookBlob({ Changes: [['Change', 'SO', 'Style', 'PO', 'Item', 'Part', 'Field', 'From', 'To'],
      ...shown.map((c) => [KIND[c.kind], c.line?.soNo ?? '', c.line?.styleName ?? '', c.poNo, c.itemNo, c.seq, FIELD_LABEL[c.field] ?? c.field, ...fromTo(c)])] }));
    const rows = shown.slice(0, 1500).map((c) => h('tr', { 'data-kind': c.kind },
      h('td', h(`span.tag.k-${c.kind}`, KIND[c.kind])), h('td', c.line?.soNo ?? ''), h('td', h('b', c.line?.styleName ?? '')),
      h('td', `${c.poNo} · ${c.itemNo}${c.seq > 1 ? ` (part ${c.seq})` : ''}`), h('td', FIELD_LABEL[c.field] ?? c.field), ...fromTo(c).map((v) => h('td', v))));
    clear(changesDialog).append(
      h('div.risk-head', h('h2', `Changes since the previous upload (${shown.length})`), h('button.risk-close', { type: 'button', onclick: () => changesDialog.close() }, 'Close')),
      h('div.risk-body',
        h('div.row.compact.missing-tools', scope, search, h('span.tool-sep'), h('button', { id: 'changes-excel', type: 'button', 'data-icon': 'download', disabled: !shown.length, onclick: excel }, 'Download Excel')),
        h('div.chips', chip('all', 'All'), chip('date', KIND.date), chip('qty', KIND.qty), chip('ex', KIND.ex), chip('removed', KIND.removed), chip('added', KIND.added)),
        shown.length ? h('div.table-wrap', h('table.risk', { id: 'changes-table' }, h('thead', h('tr', ['Change', 'SO', 'Style', 'PO · item', 'Field', 'From', 'To'].map((t) => h('th', t)))), h('tbody', rows)))
          : h('p.muted', 'No changes for this choice.'),
        shown.length > 1500 ? h('p.muted.small', `Showing the first 1,500 of ${shown.length}: download Excel for all.`) : ''));
  }

  function drawMoved() {
    const mine = changesOf('period');
    const n = (k) => mine.filter((c) => c.kind === k).length;
    const parts = [['date', 'date moved'], ['qty', 'qty changed'], ['ex', 'ex-factory set'], ['removed', 'removed'], ['added', 'new']].filter(([k]) => n(k)).map(([k, t]) => `${n(k)} ${t}`);
    clear(movedBox).append(
      mine.length
        ? h('div.changes-bar', h('b', `Changes since the previous upload (${mine.length})`), h('span.muted', parts.join(' · ')),
          h('button', { id: 'changes-open', type: 'button', 'data-icon': 'eye', onclick: () => { drawChangesDialog(); changesDialog.showModal(); } }, 'Open list'))
        : h('p.muted.small', state.plan.upload ? 'No changes since the previous upload for this period (or this is the first upload).' : ''));
    if (changesDialog.open) drawChangesDialog();
  }

  // ───────── the sheet ─────────
  const sheetNow = () => buildWeekSheet({ lines: state.plan.lines, orders: state.orders, notes: state.notes, period: state.period, mode: state.mode, basis: state.basis, asOf: state.asOf || null, weekStart: state.weekStart });
  const guard = (fn) => async (...a) => { try { showError(err, null); await fn(...a); } catch (ex) { showError(err, ex); } };
  const mergeLineNote = (line, values) => {
    let n = state.notes.lines.find((x) => x.poNo === line.poNo && x.itemNo === line.itemNo && x.seq === line.seq);
    if (!n) state.notes.lines.push(n = { poNo: line.poNo, itemNo: line.itemNo, seq: line.seq, scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '', styleOk: false });
    Object.assign(n, values);
  };
  const handlers = {
    line: guard(async (line, values) => { await db.saveLineNote(line.poNo, line.itemNo, line.seq, values); mergeLineNote(line, values); patchTotals(sheetBox, (state.sheet = sheetNow())); drawSummary(); }),
    // a fabric row is cumulative: its typed cutting status is kept on every PO item behind it
    fabric: guard(async (row, values) => { for (const p of row.parts) await db.saveFabricNote(p.poNo, p.itemNo, p.seq, p.fabricId, values); state.notes = await db.getShipmentNotes(); }),
    // "all OK" for a style in this period: kept on each of its lines; the style is redrawn shaded green (or back)
    styleOk: guard(async (block, on) => {
      try { for (const lb of block.lines) await db.saveLineNote(lb.line.poNo, lb.line.itemNo, lb.line.seq, { styleOk: on }); } catch (ex) {
        throw /style_ok/.test(ex.message) ? new Error('"All OK" cannot be saved yet: run supabase/updates/2026-12-16-style-ok.sql in the Supabase SQL Editor.') : ex;
      }
      for (const lb of block.lines) mergeLineNote(lb.line, { styleOk: on });
      state.sheet = sheetNow();
      const fresh = state.sheet.blocks.find((b) => b.soNo === block.soNo && b.styleName === block.styleName);
      if (fresh) replaceBlock(sheetBox, fresh, handlers, sheetCols);
    }),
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
      if (block) replaceBlock(sheetBox, block, handlers, sheetCols);
      patchTotals(sheetBox, state.sheet); drawSummary();
      drawRisk();
    },
    // a balance adjustment (qty of the balance not needed) is shared over the PO items behind the row; Deli. Bal = Fabric QTY − Received − adjustment
    adjust: guard(async (row, value) => {
      try {
        for (const w of adjustWrites(row, value)) await db.saveFabricNote(w.poNo, w.itemNo, w.seq, w.fabricId, w.values);
      } catch (ex) {
        throw /balance_adjust/.test(ex.message) ? new Error('Balance adjustments cannot be saved yet: run supabase/updates/2026-12-14-balance-adjust.sql in the Supabase SQL Editor.') : ex;
      }
      state.notes = await db.getShipmentNotes();
      state.sheet = sheetNow();
      const first = row.parts[0];
      const block = state.sheet.blocks.find((b) => b.lines.some((lb) => lb.line.poNo === first.poNo && lb.line.itemNo === first.itemNo));
      if (block) replaceBlock(sheetBox, block, handlers, sheetCols);
      patchTotals(sheetBox, state.sheet); drawSummary();
    }),
    // the delivery range typed in the Fab. Del. Date cell goes to every fabric line behind the row; "to" is what the risk rules use
    expected: guard(async (row, fromIn, toIn) => {
      let from = fromIn || '', to = toIn || '';
      if (from && !to) to = from;
      if (from && to && from > to) throw new Error('"From" cannot be after "To".');
      const ids = [...new Set(row.parts.map((p) => p.fabricId))];
      await db.setFabricExpectedRange(ids, from || null, to || null);
      for (const [so, order] of state.orders) {                       // a new order object, so the sheet's cached facts are rebuilt
        if (!order.styles.some((st) => st.fabrics.some((f) => ids.includes(f.id)))) continue;
        for (const st of order.styles) for (const f of st.fabrics) if (ids.includes(f.id)) { f.expected_from = from || null; f.expected_delivery = to || null; }
        state.orders.set(so, { ...order });
      }
      state.sheet = sheetNow();
      const first = row.parts[0];
      const block = state.sheet.blocks.find((b) => b.lines.some((lb) => lb.line.poNo === first.poNo && lb.line.itemNo === first.itemNo));
      if (block) replaceBlock(sheetBox, block, handlers, sheetCols);
      drawRisk();
    }),
  };

  // every Cut Qty typed on the sheet goes back to the cutting report's figure (the corrections are cleared; other corrections stay)
  const useReportForCut = guard(async () => {
    const rows = (state.sheet?.blocks ?? []).flatMap((b) => b.fabrics).filter((r) => r.corrected?.field === 'cutQty');
    if (!rows.length) { alert('No Cut Qty has been typed for this period: the sheet already shows the cutting report.'); return; }
    if (!confirm(`Use the cutting report for ${rows.length} typed Cut Qty figure${rows.length > 1 ? 's' : ''} in ${periodName(state.period)}?`)) return;
    for (const row of rows) for (const w of correctionWrites(row, null)) await db.saveFabricNote(w.poNo, w.itemNo, w.seq, w.fabricId, w.values);
    state.notes = await db.getShipmentNotes();
    drawSheetBox(); drawRisk();
  });
  const buyerName = () => { const n = [...state.orders.values()].find((o) => o.buyer?.name)?.buyer.name ?? 'Hugo Boss'; return n.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()); };
  async function download() {
    const sheet = sheetNow();
    const buyer = buyerName();
    const main = weekSheetGrid(sheet, state.period, state.mode), pending = pendingFabricGrid(sheet, state.period, state.mode, buyer);
    const deli = deliveryBalanceGrid(sheet, state.period, state.mode, buyer);   // 3rd sheet: what is still to be delivered (owner, 8 Dec 2026)
    const info = { period: state.period, mode: state.mode, buyer: buyer.toUpperCase(), lines: sheet.blocks.reduce((t, b) => t + b.lines.length, 0), pcs: sheet.totals.orderQty };
    try {
      downloadBlob(`Shipment_${state.period}.xlsx`, await styledWorkbookBlob([weekSheetLayout(main, info), pendingLayout(pending), deliveryBalanceLayout(deli)]));
    } catch {   // the formatted file could not be made (library did not load): give the plain one
      downloadBlob(`Shipment_${state.period}.xlsx`, workbookBlob({ [main.name]: main.grid, [pending.name]: pending.grid, [deli.name]: deli.grid }));
    }
  }

  function drawSheetBox() {
    state.sheet = sheetNow();
    downloadBtn.disabled = !state.sheet.blocks.length;
    const lines = state.sheet.blocks.flatMap((b) => b.lines);
    const atRisk = rowsNow().filter((r) => r.risk.atRisk).length;
    clear(titleBox).append(state.period ? periodName(state.period) : 'Shipments file', state.period ? h('span.muted.small', `  ${lines.length} lines · ${fmt.qty(state.sheet.totals.orderQty)} pcs`) : '', atRisk ? h('span.pill.warn', ` ${atRisk} at risk`) : '');
    drawRisk();
    drawSummary();
    drawSheet(sheetBox, state.sheet, handlers, 'No shipment lines yet. Upload the buyer file to start.', { filters: sheetCols, onFilter: onSheetFilter });
    drawFilterBar();
  }

  // ───────── fabric balance summary for the period shown (main fabric, collar + cuff + neck, other trims) ─────────
  // the fabric balance summary is hidden until someone asks for it (the choice is remembered in this browser)
  let summaryOpen = false;
  try { summaryOpen = localStorage.getItem('shipments-summary') === 'open'; } catch { /* hidden */ }
  const summaryBtn = h('button', { id: 'summary-toggle', type: 'button', 'data-icon': 'chart', onclick: () => {
    summaryOpen = !summaryOpen;
    try { localStorage.setItem('shipments-summary', summaryOpen ? 'open' : 'closed'); } catch { /* not remembered */ }
    drawSummary();
  } }, summaryOpen ? 'Hide summary' : 'Show summary');
  function drawSummary() {
    summaryBtn.textContent = summaryOpen ? 'Hide summary' : 'Show summary';
    if (!summaryOpen) { clear(summaryBox); return; }
    const sum = weekFabricSummary(state.sheet ?? { blocks: [] });
    clear(summaryBox);
    if (!sum.groups.length) return;
    const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 });
    const pct = (g) => (g.required > 0 ? Math.min(100, Math.round((g.received / g.required) * 100)) : 100);
    const card = (cls, label, g, unit, extra) => h(`div.dash-card.${cls}${g.balance > 0 ? '' : '.done'}`, { 'data-group': label },
      h('div.dc-label', label), h('div.dc-big', g.balance > 0 ? `${q(g.balance)} ${unit}` : 'All in'),
      h('div.dc-sub', `still to get · received ${q(g.received)} of ${q(g.required)}${extra ? ` · ${extra}` : ''}`),
      h('div.dc-bar', h('div.dc-fill', { style: `width:${pct(g)}%` })));
    const open = (g) => (g.openRows ? `${g.openStyles} style${g.openStyles === 1 ? '' : 's'} short` : '');
    // one card per unit: kg and yd (or m) main fabric are never added together
    const mains = sum.groups.filter((g) => g.key === 'main');
    const ribs = sum.groups.filter((g) => RIB_PARTS.includes(g.key) && (g.unit === 'PC' || !g.unit));
    const others = sum.groups.filter((g) => g.key !== 'main' && !ribs.includes(g));
    const multi = (g) => sum.groups.filter((x) => x.key === g.key).length > 1;
    const named = (g) => (multi(g) || (g.key === 'main' && g.unit && g.unit !== 'KG') ? `${g.label} (${g.unit || '—'})` : g.label);
    const list = (title, rows) => (rows.length ? h('div.wfs-list', h('h4', title), h('ol', rows.map((r) => h('li', h('span.wfs-name', `${r.styleName} `, h('span.muted', r.part ? `${r.part}${/\(([^)]*)\)/.exec(r.description ?? '')?.[1] ? ` ${/\(([^)]*)\)/.exec(r.description)[1]}` : ''}` : r.description)), h('b', `${q(r.balance)} ${r.unit}`))))) : '');
    const otherUnits = [...new Set(sum.topFabricOther.map((r) => r.unit))].join(' / ');
    summaryBox.append(h('h2', `Fabric balance this ${state.mode === 'month' ? 'month' : 'week'}`),
      h('div.dash-cards.wfs-cards',
        mains.map((g) => card(g.unit === 'KG' ? 'c-blue' : 'c-purple', named(g), g, g.unit || 'KG', open(g))),
        ribs.length ? card('c-teal', ribs.map((g) => g.label).join(' + '), sum.ribs, 'PC', ribs.length > 1 ? ribs.map((g) => `${g.label} ${q(g.balance)}`).join(', ') : open(ribs[0])) : '',
        others.map((g) => card('c-amber', named(g), g, g.unit || 'PC', open(g)))),
      h('div.wfs-lists', list('Main fabric still to get (KG)', sum.topFabric), list(`Main fabric still to get (${otherUnits})`, sum.topFabricOther), list('Trims still to get', sum.topTrims)));
  }

  let lastKey = '';
  function draw() {
    const key = `${state.period}|${state.mode}|${state.basis}`;
    if (key !== lastKey) { sheetCols.clear(); lastKey = key; }   // a filter made for one week would hide everything in the next
    notice.textContent = [notesMissing ? 'The typed values (scan qty, TR, cutting status, corrections, merchandiser) cannot be loaded or saved yet: run the shipment sheet SQL update (2026-12-03-shipment-sheet.sql) in Supabase.' : '',
      state.unread?.length ? `The database was too busy to send SO ${state.unread.join(', ')}, so its lines show as "not in app" for now. Refresh the page in a moment.` : ''].filter(Boolean).join(' ');
    fillPeriods();
    drawMoved();
    drawSheetBox();
  }

  const input = h('input', { type: 'file', id: 'plan-file', accept: '.xls,.xlsx', onchange: () => input.files[0] && onFile(input.files[0]) });
  const select = (id, opts, key) => h('select', { id, onchange: (e) => { state[key] = e.target.value; draw(); } }, opts.map(([v, t]) => h('option', { value: v, selected: state[key] === v }, t)));
  enableGridNav(el);
  markTyping(el);       // a cell saved while the planner already typed in the next one: the cursor and the typing stay there
  el.append(h('h1', 'Shipments file'),
    h('div.card', h('p', 'Upload the buyer\'s ex-factory plan file (it changes twice a week). Lines of SOs or POs that are not in the app are kept but greyed.'), input, result, err),
    h('div.card.row', h('button', { id: 'period-prev', type: 'button', onclick: () => step(-1) }, '◀'), periodSel, h('button', { id: 'period-next', type: 'button', onclick: () => step(1) }, '▶'), h('span.tool-sep'), summaryBtn, riskBtn, missing.button, fresh.button, delPos.button, h('span.tool-sep'), downloadBtn, h('button', { id: 'cut-use-all', type: 'button', 'data-icon': 'refresh', title: 'Throw away every Cut Qty typed on the sheet for this period and use the cutting report', onclick: useReportForCut }, 'Cut Qty: use report for all'), h('span.tool-sep'),
      h('label', 'As of ', h('input', { type: 'date', id: 'as-of', onchange: (e) => { state.asOf = e.target.value; draw(); } })),
      h('label', 'Week by ', select('basis', [['proposed', 'Proposed IHOD'], ['actual', 'Actual IHOD'], ['exfactory', 'Ex-factory date']], 'basis')),
      h('label', 'View ', select('view-mode', [['week', 'Week'], ['month', 'Month']], 'mode'))),
    notice, h('div.week-top', summaryBox, movedBox), titleBox, sheetFilterBar, sheetBox, riskDialog, missing.dialog, fresh.dialog, delPos.dialog, changesDialog);
  try { await load(); if (location.hash.includes('missing=1')) missing.open(); else if (location.hash.includes('new=1')) fresh.open(); } catch (ex) { showError(err, ex); }   // ?missing=1 (from Today) opens the Missing POs window
  draw();
  const waiting = take('shipments');
  if (waiting?.[0]) await onFile(waiting[0]);
}
