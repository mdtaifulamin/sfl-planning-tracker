// bookingFileCard.js — "New booking file" card shown after an SO is saved (Import SO) or its ship-date file is updated (Update SO)
// (owner, 9 Dec 2026). The planner gives Factory, Order receive date and Merchandiser, picks the price of any style with several prices,
// then downloads the file for the planning manager: one row per style; on an update every style is listed and the ones whose qty changed
// are highlighted with "… pcs increased / decreased (was …)".
// Depends on: ui, files, styledExcel, lib/bookingFile, lib/sheetLayout. Used by: importWizard.js, updateSo.js.
import { h, fmt } from '../ui.js';
import { downloadBlob } from '../files.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { styleSummary, bookingRows, bookingGrid } from '../../lib/bookingFile.js';
import { bookingLayout } from '../../lib/sheetLayout.js';

/** a saved order (db.getOrder) → the per-style summary the booking file uses */
export const orderSummary = (order) => (order ? styleSummary(order.styles.map((s) => ({ name: s.sap_name, lines: s.sap_lines ?? [] }))) : null);

const day = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** @param {{soNo:string, before:object[]|null, order:object}} p before = orderSummary of the SO before this save (null for a new SO) */
export function bookingFileCard({ soNo, before, order }) {
  const rows = bookingRows(before, orderSummary(order));
  const itemOf = new Map(order.styles.map((s) => [s.sap_name, s.item_type ?? '']));
  const merchDefault = order.styles.map((s) => s.merchandiser).find(Boolean) || 'Mr. Arif';
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const factory = h('input', { id: 'bk-factory', list: 'bk-factories', placeholder: 'SFL / SFL-1', value: '' });
  const received = h('input', { id: 'bk-received', type: 'date', value: today });
  const merch = h('input', { id: 'bk-merch', value: merchDefault });
  const picks = new Map();   // style → price the planner chose
  const msg = h('div');
  const changed = rows.filter((r) => r.change).length;
  const priceCell = (r) => {
    if (r.prices.length <= 1) return h('td.num', r.prices.length ? fmt.dec(r.prices[0]) : '—');
    const sel = h('select.bk-price', { 'data-style': r.style, onchange: () => picks.set(r.style, Number(sel.value)) },
      h('option', { value: '' }, '— choose —'), r.prices.map((p) => h('option', { value: p }, String(p))));
    return h('td.num.need', sel);
  };
  const download = h('button.primary', { id: 'bk-download', onclick: async () => {
    const missing = [];
    if (!factory.value.trim()) missing.push('Factory');
    if (!received.value) missing.push('Order receive date');
    const unpicked = rows.filter((r) => r.prices.length > 1 && !picks.has(r.style)).map((r) => r.style);
    if (unpicked.length) missing.push(`the price of ${unpicked.join(', ')}`);
    if (missing.length) { msg.replaceChildren(h('div.notice.warn', `Please give ${missing.join(' and ')} first.`)); return; }
    const g = bookingGrid(rows, { soNo, factory: factory.value.trim(), receiveDate: received.value, merchandiser: merch.value.trim(),
      itemType: (s) => itemOf.get(s) ?? '', price: (s) => picks.get(s) ?? rows.find((r) => r.style === s)?.prices[0] ?? null });
    try {
      downloadBlob(`New booking file of H. Boss- SO-${String(soNo).replace(/^3000/, '')}.xlsx`, await styledWorkbookBlob([bookingLayout(g)]));
      msg.replaceChildren(h('div.notice.ok', 'Booking file downloaded: send it to the planning manager.'));
    } catch (ex) { msg.replaceChildren(h('div.notice.error', ex.message)); }
  } }, '⬇ Download booking file');
  return h('div.card.booking-card', { id: 'booking-card' },
    h('h3', 'New booking file'),
    h('p.small.muted', before ? (changed ? `${changed} style(s) changed qty against the SO before this update; they are highlighted in the file with a remark.` : 'No style changed qty in this update.') : 'A new SO: every style is listed.'),
    h('div.row.compact.bk-fields', h('label', 'Factory ', factory), h('datalist', { id: 'bk-factories' }, ['SFL', 'SFL-1', 'SFL-2'].map((x) => h('option', { value: x }))),
      h('label', 'Order receive date ', received), h('label', 'Merchandiser ', merch)),
    h('div.table-wrap', h('table.bk-table', h('thead', h('tr', ['Style', 'Gmt Type', 'Gmt Qty', 'Ship dt', 'Price', 'Remarks'].map((t) => h('th', t)))),
      h('tbody', rows.map((r) => h(`tr${r.change ? '.bk-changed' : ''}`, h('td', r.style), h('td', itemOf.get(r.style) ?? ''), h('td.num', fmt.qty(r.qty)), h('td', day(r.ship)), priceCell(r), h('td', r.remark)))),
      h('tfoot', h('tr', h('td', 'Total'), h('td'), h('td.num', fmt.qty(rows.reduce((t, r) => t + r.qty, 0))), h('td', { colSpan: 3 }))))),
    h('div.row', download), msg);
}
