// orders.js — the start page: every SO with buyer, styles, total qty, nearest IHOD, open flags and whether it is
// ready to archive. "Export all to Excel" saves a backup workbook of every active SO.
// Depends on: db.js, ui.js, files, lib/readyToArchive, lib/archiveSheets. Used by: app.js route #/orders.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { readyToArchive } from '../../lib/readyToArchive.js';
import { archiveSheets, ordersSheet } from '../../lib/archiveSheets.js';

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
  const head = h('thead', h('tr', ['SO', 'Buyer', 'Styles', 'Total qty', 'Nearest IHOD', 'Open flags', 'Archive', 'Open'].map((t) => h('th', t))));
  const body = h('tbody', orders.map((o) => h('tr',
    h('td', o.so_no), h('td', o.buyer), h('td', o.styles), h('td.num', fmt.qty(o.total_qty)),
    h('td', fmt.date(o.nearest_ihod)),
    h('td.num', o.open_flags ? h('span.pill.warn', `⚠ ${o.open_flags}`) : h('span.pill.ok', '✓')),
    h('td', h(`span.ready-pill.pill${o.ready ? '.ok' : ''}`, { title: o.readyReason }, o.ready ? 'Ready to archive' : 'Not ready'), ' ', so(o, 'archive', 'Archive')),
    h('td', so(o, 'fabric', 'Fabric'), ' · ', so(o, 'shipment', 'Shipment'), ' · ', so(o, 'colors', 'Colors'), ' · ', so(o, 'po', 'POs')))));
  el.append(h('div.table-wrap', h('table', { id: 'orders' }, head, body)));
}
