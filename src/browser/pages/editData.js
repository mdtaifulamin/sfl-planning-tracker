// editData.js — "Edit data" screen: the planner corrects a SAP line's colour code, ship date or price
// for one PO + colour (all sizes), with a reason. Edits survive a re-import and are marked "edited".
// Depends on: db, ui, soNav, lib/lineEdits. Used by: app.js route #/so/:soNo/edit.
import { db } from '../db.js';
import { h, fmt, clear, helpNote } from '../ui.js';
import { soNav } from './soNav.js';
import { groupLines, FIELD_LABEL } from '../../lib/lineEdits.js';
import { poSummary } from '../../lib/cancelledPos.js';

const INPUT_OF = { color_code: 'e-code', delivery_date: 'e-date', net_price: 'e-price' };

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const msg = h('div', { id: 'edit-msg' });
  const box = h('div');
  el.append(soNav(soNo, 'edit'), h('h1', 'Edit data'),
    helpNote('Change a colour code, ship date or price for one PO + colour (every size). Give a reason. Your change stays when the SAP files are imported again; Clear goes back to the file\'s value.'),
    msg, box);

  let cancelled = await db.getCancelledPos(soNo);

  // PO cancelled by the buyer: take it off this SO, and keep it off when the SAP files are imported again (owner, 20 Dec 2026)
  const removePo = async (r) => {
    clear(msg);
    const why = prompt(`Remove PO ${r.poNo} from SO ${soNo}?\n\n${fmt.qty(r.qty)} pcs, ${r.lines} SAP lines${r.pdf ? ', PO PDF data' : ''} will be deleted. `
      + 'The PO stays off this SO when the SAP files are imported again. You can bring it back with Restore.\n\nReason (optional):', '');
    if (why === null) return;
    try {
      const n = await db.cancelPo(soNo, r.poNo, why);
      order = await db.getOrder(soNo); cancelled = await db.getCancelledPos(soNo);
      draw();
      msg.append(h('div.notice.ok', `PO ${r.poNo} removed from SO ${soNo} (${n} SAP lines). Check the Colors and Fabric screens: totals have changed.`));
    } catch (ex) { clear(msg).append(h('div.notice.bad', ex.message ?? String(ex))); }
  };

  const restorePo = async (poNo) => {
    clear(msg);
    if (!confirm(`Restore PO ${poNo}? It comes back the next time you import the SAP files for SO ${soNo}.`)) return;
    try {
      await db.restoreCancelledPo(soNo, poNo);
      cancelled = await db.getCancelledPos(soNo);
      draw();
      msg.append(h('div.notice.ok', `PO ${poNo} is off the cancelled list. Import the SAP files again to bring its lines back.`));
    } catch (ex) { clear(msg).append(h('div.notice.bad', ex.message ?? String(ex))); }
  };

  const draw = () => {
    clear(box);
    const pos = poSummary(order);
    if (pos.length) {
      const rows = pos.map((r) => h('tr', { 'data-po': r.poNo },
        h('td', r.poNo), h('td', r.styles.join(', ')), h('td.num', fmt.qty(r.qty)), h('td.num', r.lines), h('td', r.pdf ? 'yes' : ''),
        h('td', h('button.danger.po-remove', { type: 'button', 'data-icon': 'trash', onclick: () => removePo(r) }, 'Remove PO'))));
      const head = h('thead', h('tr', ['PO', 'Styles', 'Qty', 'SAP lines', 'PO PDF', ''].map((t) => h('th', t))));
      box.append(h('div.card', { id: 'po-remove-card' }, h('h2', 'Cancelled PO? Remove it from this SO'),
        h('div.table-wrap', h('table.edit-data', head, h('tbody', rows)))));
    }
    if (cancelled.length) {
      const rows = cancelled.map((c) => h('tr', { 'data-po': c.po_no },
        h('td', c.po_no), h('td', c.reason ?? ''),
        h('td', h('button.po-restore', { type: 'button', onclick: () => restorePo(c.po_no) }, 'Restore'))));
      const head = h('thead', h('tr', ['PO', 'Reason', ''].map((t) => h('th', t))));
      box.append(h('div.card', { id: 'po-cancelled-card' }, h('h2', 'Cancelled POs'),
        h('p.muted.small', 'These POs are skipped when the SAP files are imported for this SO.'),
        h('div.table-wrap', h('table.edit-data', head, h('tbody', rows)))));
    }
    for (const style of order.styles) {
      const groups = groupLines(style.sap_lines, style.line_edits).sort((a, b) => a.poNo.localeCompare(b.poNo) || a.colorLabel.localeCompare(b.colorLabel));
      box.append(h('div.card', h('h2', style.sap_name),
        h('div.table-wrap', h('table.edit-data',
          h('thead', h('tr', ['PO', 'SAP colour', 'Qty', 'Colour code', 'Ship date', 'Price', 'Reason', ''].map((t) => h('th', t)))),
          h('tbody', groups.map((g) => row(style, g)))))));
    }
  };

  const row = (style, g) => {
    const edited = (f) => g.edits.find((e) => e.field === f);
    const field = (f, value, type, mixed) => {
      const e = edited(f);
      return h('td', { className: e ? 'edited' : '' }, h('input', {
        className: `cell ${INPUT_OF[f]}`, type, value: value ?? '', placeholder: mixed ? 'mixed' : '', step: f === 'net_price' ? 'any' : undefined, size: f === 'color_code' ? 4 : undefined,
        title: e ? `${FIELD_LABEL[f]} edited: file says ${g.original[f] ?? 'nothing'}. ${e.reason}` : '', 'data-orig': value ?? '',
      }));
    };
    const reason = h('input.cell.e-reason', { type: 'text', placeholder: 'Reason', value: g.edits[0]?.reason ?? '' });
    const tr = h('tr.edit-row', { 'data-po': g.poNo, 'data-color': g.colorLabel },
      h('td', g.poNo), h('td', g.colorLabel || '(none)'), h('td.num', fmt.qty(g.qty)),
      field('color_code', g.code, 'text'), field('delivery_date', g.date, 'date', g.mixedDate), field('net_price', g.price, 'number', g.mixedPrice),
      h('td', reason),
      h('td', h('button.e-save', { type: 'button', onclick: () => save(style, g, tr) }, 'Save'),
        g.edits.length ? h('button.e-clear', { type: 'button', onclick: () => clearAll(style, g) }, 'Clear') : null));
    return tr;
  };

  const save = async (style, g, tr) => {
    clear(msg);
    try {
      const changes = Object.entries(INPUT_OF).map(([f, cls]) => ({ f, input: tr.querySelector(`.${cls}`) }))
        .filter(({ input }) => input.value !== '' && input.value !== input.dataset.orig);
      if (!changes.length) { msg.append(h('div.notice.warn', 'Nothing changed in that row.')); return; }
      const reason = tr.querySelector('.e-reason').value;
      for (const { f, input } of changes) await db.saveLineEdit(style.id, { poNo: g.poNo, colorLabel: g.colorLabel, field: f, value: input.value, reason });
      order = await db.getOrder(soNo);
      draw();
      msg.append(h('div.notice.ok', `Saved ${changes.map((c) => FIELD_LABEL[c.f]).join(', ')} for PO ${g.poNo} · ${g.colorLabel}.`
        + (changes.some((c) => c.f === 'color_code') ? ' Check the Colors screen: links are made by colour code.' : '')));
    } catch (ex) { clear(msg).append(h('div.notice.bad', ex.message ?? String(ex))); }
  };

  const clearAll = async (style, g) => {
    clear(msg);
    try {
      for (const e of g.edits) await db.clearLineEdit(style.id, g.poNo, g.colorLabel, e.field);
      order = await db.getOrder(soNo);
      draw();
    } catch (ex) { clear(msg).append(h('div.notice.bad', ex.message ?? String(ex))); }
  };

  draw();
}
