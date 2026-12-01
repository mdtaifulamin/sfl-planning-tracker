// shipments.js — the Shipments screen: upload the buyer's ex-factory plan file, then see what is at risk of missing its
// Proposed IHOD, what the buyer moved since the previous upload, and every shipment by week (or month).
// Weeks are named by their Monday (Mon–Thu in that week, Fri–Sun in the Monday before). "As of" shows fabric and cutting
// as they stood on a past day. Lines of SOs that are not in the app are shown greyed.
// Depends on: db.js, ui.js, files, lib/parseBuyerPlan, shipmentRisk, shipmentWeeks. Used by: app.js route #/shipments.
import { db } from '../db.js';
import { h, fmt, showError, clear } from '../ui.js';
import { readWorkbook } from '../files.js';
import { parseBuyerPlan } from '../../lib/parseBuyerPlan.js';
import { shipmentRisk } from '../../lib/shipmentRisk.js';
import { weekOf, monthOf, weekBasisDate } from '../../lib/shipmentWeeks.js';

const today = () => new Date().toLocaleDateString('en-CA');
const FIELD_LABEL = { proposedIhod: 'Proposed IHOD', actualIhod: 'Actual IHOD', exfactoryDate: 'Ex-factory date', orderQty: 'Order qty', added: 'New line', removed: 'Removed from buyer file' };
const showValue = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt.date(v) : v === '' ? '(empty)' : fmt.qty(Number(v)));
const monthName = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function render(el) {
  const state = { plan: { upload: null, lines: [] }, changes: [], orders: new Map(), asOf: '', basis: 'proposed', mode: 'week' };
  const err = h('div.error');
  const result = h('p.muted', { id: 'plan-result' });
  const riskBox = h('div', { id: 'risk-list' });
  const movedBox = h('div', { id: 'moved-list' });
  const weeksBox = h('div', { id: 'weeks' });

  async function load() {
    state.plan = await db.getShipmentPlan();
    state.changes = state.plan.upload ? await db.getShipmentChanges(state.plan.upload.id) : [];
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

  const rowsNow = () => {
    const asOf = state.asOf || null;
    const day = asOf || today();
    return state.plan.lines.map((l) => ({ l, date: weekBasisDate(l, state.basis), risk: shipmentRisk(l, state.orders.get(l.soNo) ?? null, asOf, day) }));
  };
  const groupKey = (r) => (!r.date ? 'none' : state.mode === 'month' ? monthOf(r.date) : weekOf(r.date));
  const title = (k) => (k === 'none' ? 'No date' : state.mode === 'month' ? monthName(k) : `Shipment: ${fmt.date(k)}`);
  const lineCells = (r) => [h('td', r.l.poNo), h('td', r.l.itemNo), h('td', r.l.destination), h('td', r.l.styleName), h('td.num', fmt.qty(r.l.orderQty)),
    h('td', fmt.date(r.l.proposedIhod)), h('td', fmt.date(r.l.actualIhod)), h('td', fmt.date(r.l.exfactoryDate)), h('td', r.l.trShoNo), h('td.small', r.l.buyerRemarks)];
  const riskPill = (r) => (!r.risk.inApp ? h('span.muted.small', 'Not in app (SO or PO)')
    : r.risk.atRisk ? h('span.pill.warn', { title: r.risk.details.join('\n') }, 'At risk') : h('span.pill.ok', 'OK'));
  const HEAD = ['PO', 'Item', 'Destination', 'Style', 'Qty', 'Proposed IHOD', 'Actual IHOD', 'Ex-factory', 'TR & SHO', 'Buyer remarks', 'Status'];
  const table = (rows, extra) => h('div.table-wrap', h('table', h('thead', h('tr', [...HEAD, extra ? 'Why' : ''].map((t) => h('th', t)))),
    h('tbody', rows.map((r) => h(`tr${r.risk.inApp ? '' : '.not-in-app'}`, { 'data-po': r.l.poNo }, lineCells(r), h('td', riskPill(r)), extra ? h('td.small', r.risk.details.join('; ')) : '')))));

  function draw() {
    const rows = rowsNow();
    const dateOf = (r) => r.date ?? '9999';
    const risky = rows.filter((r) => r.risk.atRisk).sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
    clear(riskBox).append(h('h2', `At risk (${risky.length})`),
      risky.length ? table(risky, true) : h('p.muted', state.plan.upload ? 'Nothing at risk for the SOs in the app.' : 'Upload the buyer file to start.'));

    const key = (c) => `${c.poNo}|${c.itemNo}|${c.seq}`;
    const lineOf = new Map(state.plan.lines.map((l) => [key(l), l]));
    const shown = state.changes.slice(0, 300);
    clear(movedBox).append(h('h2', `Moved by buyer since the previous upload (${state.changes.length})`),
      state.changes.length ? h('ul.small', shown.map((c) => h('li', `PO ${c.poNo} item ${c.itemNo}${c.seq > 1 ? ` (part ${c.seq})` : ''} ${lineOf.get(key(c))?.styleName ?? ''}: `,
        c.field === 'added' || c.field === 'removed' ? FIELD_LABEL[c.field] : `${FIELD_LABEL[c.field]} ${showValue(c.oldValue)} → ${showValue(c.newValue)}`)),
        state.changes.length > shown.length ? h('li', `… and ${state.changes.length - shown.length} more`) : '')
        : h('p.muted', state.plan.upload ? 'No changes (or this is the first upload, so there is nothing to compare).' : ''));

    const groups = new Map();
    for (const r of rows) { const k = groupKey(r); (groups.get(k) ?? groups.set(k, []).get(k)).push(r); }
    const keys = [...groups.keys()].sort((a, b) => (a === 'none') - (b === 'none') || a.localeCompare(b));
    // native append() turns an array into text, so the sections are spread
    clear(weeksBox).append(h('h2', state.mode === 'month' ? 'Shipments by month' : 'Shipments by week'),
      ...(keys.length ? keys.map((k) => {
        const g = groups.get(k).sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || a.l.poNo.localeCompare(b.l.poNo) || a.l.itemNo.localeCompare(b.l.itemNo));
        const pcs = g.reduce((t, r) => t + r.l.orderQty, 0);
        const atRisk = g.filter((r) => r.risk.atRisk).length;
        return h('section.week', { 'data-group': k, [state.mode === 'month' ? 'data-month' : 'data-week']: k },
          h('h3', title(k), h('span.muted.small', `  ${g.length} lines · ${fmt.qty(pcs)} pcs`), atRisk ? h('span.pill.warn', ` ${atRisk} at risk`) : ''), table(g, false));
      }) : [h('p.muted', 'No shipment lines yet.')]));
  }

  const input = h('input', { type: 'file', id: 'plan-file', accept: '.xls,.xlsx', onchange: () => input.files[0] && onFile(input.files[0]) });
  const select = (id, opts, key) => h('select', { id, onchange: (e) => { state[key] = e.target.value; draw(); } }, opts.map(([v, t]) => h('option', { value: v, selected: state[key] === v }, t)));
  el.append(h('h1', 'Shipments'),
    h('div.card', h('p', 'Upload the buyer\'s ex-factory plan file (it changes twice a week). Lines of SOs or POs that are not in the app are kept but greyed.'), input, result, err),
    h('div.card.row', h('label', 'As of ', h('input', { type: 'date', id: 'as-of', onchange: (e) => { state.asOf = e.target.value; draw(); } })),
      h('label', 'Week by ', select('basis', [['proposed', 'Proposed IHOD'], ['actual', 'Actual IHOD'], ['exfactory', 'Ex-factory date']], 'basis')),
      h('label', 'View ', select('view-mode', [['week', 'Week'], ['month', 'Month']], 'mode'))),
    riskBox, movedBox, weeksBox);
  try { await load(); } catch (ex) { showError(err, ex); }
  draw();
}
