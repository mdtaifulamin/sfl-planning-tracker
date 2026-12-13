// deletePosDialog.js — "Delete POs" button and window on the Shipments file (owner, 13 Dec 2026): POs that came in a wrong ex-factory file
// (not real orders) are ticked and taken off the Shipments file. The lines are only marked removed, never erased, and Undo brings them
// straight back. A later buyer file that has the PO again brings it back too (it is in the buyer's plan after all).
// Depends on: db, ui, lib/planPos. Used by: pages/shipments.js.
import { db } from '../db.js';
import { h, clear, fmt } from '../ui.js';
import { poList, posInText } from '../../lib/planPos.js';

const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** @param {{lines: () => object[], inApp: (soNo: string) => boolean, readOnly: () => boolean, onDone: () => Promise<void>}} src */
export function deletePosWindow(src) {
  let text = '', onlyNotInApp = false, picked = new Set(), last = null;   // last = { poNos, stamp } of the latest delete, for Undo
  const dialog = h('dialog.risk-dialog.del-dialog', { id: 'del-pos-dialog' });
  const button = h('button', { id: 'del-pos-open', type: 'button', 'data-icon': 'trash', title: 'Take POs that are not real orders (a wrong ex-factory file) off the Shipments file', onclick: () => open() }, 'Delete POs');
  const msg = h('p.small', { id: 'del-pos-msg' });

  const rowsNow = () => poList(src.lines()).filter((p) => (!onlyNotInApp || !src.inApp(p.soNos.split(', ')[0]))
    && (!text || [p.poNo, p.soNos, p.styles, p.dests].join(' ').toLowerCase().includes(text.toLowerCase())));

  async function remove() {
    const poNos = [...picked];
    if (!poNos.length) return;
    if (!confirm(`Delete ${poNos.length} PO${poNos.length > 1 ? 's' : ''} from the Shipments file?\n\n${poNos.join(', ')}\n\nYou can undo it straight after. If a later buyer file has the PO again, it comes back.`)) return;
    try {
      const res = await db.removePlanPos(poNos);
      last = { poNos, stamp: res.stamp };
      picked = new Set();
      await src.onDone();
      msg.className = 'small ok-text';
      msg.textContent = `Deleted ${poNos.length} PO${poNos.length > 1 ? 's' : ''} (${res.lines} line${res.lines === 1 ? '' : 's'}).`;
      draw();
    } catch (ex) { msg.className = 'small error'; msg.textContent = ex.message ?? String(ex); }
  }
  async function undo() {
    if (!last) return;
    try {
      const n = await db.restorePlanPos(last.poNos, last.stamp);
      await src.onDone();
      msg.className = 'small ok-text'; msg.textContent = `Brought back ${last.poNos.length} PO${last.poNos.length > 1 ? 's' : ''} (${n} line${n === 1 ? '' : 's'}).`;
      last = null; draw();
    } catch (ex) { msg.className = 'small error'; msg.textContent = ex.message ?? String(ex); }
  }

  /** every PO number of the buyer plan found in the pasted text is ticked; numbers not in the plan are named */
  function pickPasted() {
    const box = document.getElementById('del-pos-text');
    const { found, unknown } = posInText(box?.value ?? '', poList(src.lines()).map((p) => p.poNo));
    for (const po of found) picked.add(po);
    msg.className = found.length ? 'small ok-text' : 'small error';
    msg.textContent = found.length ? `Ticked ${found.length} PO${found.length > 1 ? 's' : ''} from the pasted list.${unknown.length ? ` Not in the Shipments file (already gone?): ${unknown.join(', ')}.` : ''}`
      : `No PO of the Shipments file found in the pasted text.${unknown.length ? ` Not in the file: ${unknown.join(', ')}.` : ''}`;
    text = ''; onlyNotInApp = false;
    draw();
  }

  function draw() {
    const rows = rowsNow();
    const shownAll = rows.length > 0 && rows.every((p) => picked.has(p.poNo));
    const search = h('input', { id: 'del-pos-search', type: 'search', placeholder: 'Search PO, SO, style or destination', value: text,
      oninput: (e) => { text = e.target.value; const pos = e.target.selectionStart; draw(); const s = document.getElementById('del-pos-search'); s?.focus(); s?.setSelectionRange(pos, pos); } });
    const tick = (p) => h('input', { type: 'checkbox', 'data-po': p.poNo, checked: picked.has(p.poNo), 'aria-label': `Pick PO ${p.poNo}`,
      onchange: (e) => { if (e.target.checked) picked.add(p.poNo); else picked.delete(p.poNo); draw(); } });
    const ro = src.readOnly();
    clear(dialog).append(
      h('div.risk-head', h('h2', 'Delete POs'), h('button.risk-close', { type: 'button', onclick: () => dialog.close() }, 'Close')),
      h('div.risk-body',
        h('p.muted.small', 'For POs that are not real orders (for example from a wrong ex-factory file). Tick them and press Delete: they leave the Shipments file, the risk list and the totals. Nothing else in the app changes, and Undo brings them back.'),
        ro ? h('p.error', 'Read only: you can look, but not delete.') : '',
        h('div.row.compact.missing-tools', search,
          h('label.small', h('input', { id: 'del-pos-notinapp', type: 'checkbox', checked: onlyNotInApp, onchange: (e) => { onlyNotInApp = e.target.checked; draw(); } }), ' Only POs of SOs not in the app'),
          h('span.tool-sep'),
          h('button.danger', { id: 'del-pos-go', type: 'button', 'data-icon': 'trash', disabled: ro || !picked.size, onclick: remove }, `Delete ${picked.size || ''} PO${picked.size === 1 ? '' : 's'}`.replace('  ', ' ')),
          last ? h('button', { id: 'del-pos-undo', type: 'button', onclick: undo }, `Undo (${last.poNos.length})`) : ''),
        h('details.del-paste', { id: 'del-pos-paste' }, h('summary', 'Paste a PO list (from Excel or the "New in buyer file" download)'),
          h('textarea', { id: 'del-pos-text', rows: 4, placeholder: 'Paste anything that has the PO numbers in it: one per line, or whole rows copied from Excel' }),
          h('div.row.compact', h('button', { id: 'del-pos-pick', type: 'button', onclick: pickPasted }, 'Tick these POs'))),
        msg,
        rows.length ? h('div.table-wrap', h('table.risk.del-table',
          h('thead', h('tr', h('th', h('input', { type: 'checkbox', id: 'del-pos-all', checked: shownAll, 'aria-label': 'Pick every PO shown',
            onchange: (e) => { for (const p of rows) if (e.target.checked) picked.add(p.poNo); else picked.delete(p.poNo); draw(); } })),
            ...['PO', 'SO', 'Style', 'Destination', 'Proposed IHOD', 'Pcs', 'Lines'].map((t) => h('th', t)))),
          h('tbody', rows.map((p) => h('tr', { 'data-po': p.poNo, className: picked.has(p.poNo) ? 'picked' : '' },
            h('td', tick(p)), h('td', h('b', p.poNo)), h('td', p.soNos, src.inApp(p.soNos.split(', ')[0]) ? '' : h('span.tag', ' not in app')),
            h('td', p.styles), h('td.small', p.dests), h('td', p.ihod ? fmt.date(p.ihod) : ''), h('td.num', q(p.qty)), h('td.num', String(p.lines)))))))
          : h('p.muted', text || onlyNotInApp ? 'No PO matches.' : 'The Shipments file has no POs.')));
  }
  function open() { msg.textContent = ''; dialog.showModal(); draw(); }
  return { button, dialog, open };
}
