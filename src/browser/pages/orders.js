// orders.js — the start page: every SO with buyer, styles, total qty, nearest IHOD and open flags.
// Depends on: db.js, ui.js. Used by: app.js route #/orders.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';

export async function render(el) {
  const orders = await db.listOrders();
  el.append(h('div.row', h('h1', 'Orders'), h('span.spacer'), h('a.btn.primary', { href: '#/import' }, '+ Import SO')));
  if (!orders.length) {
    el.append(h('div.card', h('p', 'No orders yet. '), h('a', { href: '#/import' }, 'Import the first SO')));
    return;
  }
  const so = (o, page, text) => h('a', { href: `#/so/${encodeURIComponent(o.so_no)}/${page}` }, text);
  const head = h('thead', h('tr', ['SO', 'Buyer', 'Styles', 'Total qty', 'Nearest IHOD', 'Open flags', 'Open'].map((t) => h('th', t))));
  const body = h('tbody', orders.map((o) => h('tr',
    h('td', o.so_no), h('td', o.buyer), h('td', o.styles), h('td.num', fmt.qty(o.total_qty)),
    h('td', fmt.date(o.nearest_ihod)),
    h('td.num', o.open_flags ? h('span.pill.warn', `⚠ ${o.open_flags}`) : h('span.pill.ok', '✓')),
    h('td', so(o, 'fabric', 'Fabric'), ' · ', so(o, 'shipment', 'Shipment'), ' · ', so(o, 'colors', 'Colors'), ' · ', so(o, 'po', 'POs')))));
  el.append(h('div.table-wrap', h('table', { id: 'orders' }, head, body)));
}
