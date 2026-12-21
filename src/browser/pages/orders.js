// orders.js — the start page: every SO with buyer, styles, total qty, nearest IHOD, open flags and whether it is
// ready to archive. "Export all to Excel" saves a backup workbook of every active SO.
// Depends on: db.js, ui.js, files, lib/readyToArchive, lib/archiveSheets. Used by: app.js route #/orders.
import { db } from '../db.js';
import { newSoLayout } from '../layout.js';
import { h, fmt } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { readyToArchive } from '../../lib/readyToArchive.js';
import { archiveSheets, ordersSheet } from '../../lib/archiveSheets.js';
import { sortOrders, filterOrders, shortStyles } from '../../lib/orderList.js';

const today = () => new Date().toLocaleDateString('en-CA');

export async function render(el, params, profile) {
  const orders = (await db.listOrders()).map((o) => ({
    ...o, ...(() => { const r = readyToArchive({ lastIhod: o.last_ihod, posWithoutPdf: o.pos_without_pdf, readyManual: o.ready_manual }, today()); return { ready: r.ready, readyReason: r.reason }; })(),
  }));
  const exportAll = async () => {
    const sheets = { Orders: ordersSheet(orders) };
    for (const o of orders) {
      const s = archiveSheets(await db.getOrder(o.so_no), []);
      sheets[`${o.so_no} fabric`] = s.Fabric;
      sheets[`${o.so_no} shipment`] = s['Shipment & production'];
    }
    downloadBlob(`planning-tracker-export_${today()}.xlsx`, workbookBlob(sheets));
  };
  el.append(h('div.row', h('h1', 'Orders'), h('span.spacer'),
    orders.length ? h('button', { id: 'export-all', onclick: exportAll }, 'Export all to Excel') : '',
    h('a.btn.primary', { href: '#/import' }, '+ Import SO')));
  if (!orders.length) {
    el.append(h('div.card', h('p', 'No orders yet. '), h('a', { href: '#/import' }, 'Import the first SO')));
    return;
  }
  const so = (o, page, text) => h('a', { href: `#/so/${encodeURIComponent(o.so_no)}/${page}` }, text);
  // Sorted by SO number unless the planner taps another heading (tap again to reverse). A search box narrows the list.
  let sortKey = 'so', sortDir = 'asc', text = '';
  const expanded = new Set();
  const COLS = [['SO', 'so'], ['Buyer', 'buyer'], ['Styles', null], ['Total qty', 'total'], ['Nearest IHOD', 'ihod'], ['Open flags', 'flags'], ['Archive', null], ['Open', null]];
  const box = h('div.table-wrap');
  const search = h('input', { type: 'search', id: 'order-search', placeholder: 'Search SO number or style…', oninput: (e) => { text = e.target.value; draw(); } });
  const draw = () => {
    const rows = sortOrders(filterOrders(orders, text), sortKey, sortDir);
    const head = h('thead', h('tr', COLS.map(([t, k]) => k
      ? h('th.sortable', { 'data-sort': k, onclick: () => { if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc'; else { sortKey = k; sortDir = 'asc'; } draw(); } },
        t, sortKey === k ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '')
      : h('th', t))));
    const body = h('tbody', rows.map((o) => {
      const st = shortStyles(o.styles, 4), open = expanded.has(o.so_no);
      return h('tr', { 'data-so': o.so_no },
        h('td', so(o, 'shipment', h('strong', o.so_no))), h('td', o.buyer),   // the SO number opens its Production screen (owner, 21 Dec 2026)
        h('td.styles', open || !st.more ? o.styles : st.shown, st.more ? [' ', h('a.more', { href: 'javascript:void(0)', onclick: () => { open ? expanded.delete(o.so_no) : expanded.add(o.so_no); draw(); } }, open ? 'show less' : `+ ${st.more} more`)] : ''),
        h('td.num', fmt.qty(o.total_qty)), h('td', fmt.date(o.nearest_ihod)),
        h('td.num', o.open_flags ? h('span.pill.warn', `⚠ ${o.open_flags}`) : h('span.pill.ok', '✓')),
        h('td', h(`span.ready-pill.pill${o.ready ? '.ok' : ''}`, { title: o.readyReason }, o.ready ? 'Ready' : 'Not ready'), ' ', so(o, 'archive', 'Archive')),
        h('td.open-links', newSoLayout() ? so(o, 'overview', 'Overview') : '', so(o, 'fabric', 'Fabric'), so(o, 'shipment', 'Production'), so(o, 'colors', 'Colors'), so(o, 'po', 'POs')));
    }));
    box.replaceChildren(rows.length ? h('table', { id: 'orders' }, head, body) : h('p.muted', 'No SO matches that search.'));
  };
  el.append(h('div.style-filter', search, h('span.muted.small', 'Sorted by SO number — tap a heading to sort by it')), box);
  draw();
}
