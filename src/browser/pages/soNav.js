// soNav.js — the menu at the top of every SO screen: ◀ SO switcher ▶ (same screen, other SO, in SO-number order) and the SO's pages
// (POs · Colors · Edit data · Fabric · Shipment · Archive). Depends on: db.js, ui.js, lib/orderList. Used by: poReview, colorMatch, editData, fabricView, shipmentView, archiveSo.
import { db } from '../db.js';
import { h } from '../ui.js';
import { sortOrders, neighbours } from '../../lib/orderList.js';

export function soNav(soNo, active) {
  const go = (so) => `#/so/${encodeURIComponent(so)}/${active}`;
  const link = (page, text) => h('a', { href: `#/so/${encodeURIComponent(soNo)}/${page}`, className: page === active ? 'active' : '' }, text);
  const prev = h('a.step.disabled', { id: 'so-prev', title: 'Previous SO' }, '◀');
  const next = h('a.step.disabled', { id: 'so-next', title: 'Next SO' }, '▶');
  const pick = h('select', { id: 'so-switch', title: 'Go to another SO', onchange: (e) => { location.hash = go(e.target.value); } }, h('option', { value: soNo }, `SO ${soNo}`));
  // The list of SOs arrives a moment later; the current SO is shown meanwhile.
  db.listOrders().then((list) => {
    const sorted = sortOrders(list, 'so');
    if (!sorted.some((o) => o.so_no === soNo)) return;
    pick.replaceChildren(...sorted.map((o) => h('option', { value: o.so_no, selected: o.so_no === soNo }, `SO ${o.so_no}`)));
    const n = neighbours(list, soNo);
    for (const [btn, to] of [[prev, n.prev], [next, n.next]]) { if (to) { btn.href = go(to); btn.className = 'step'; } }
  }).catch(() => {});
  return h('nav.so-nav', h('span.switcher', prev, pick, next), h('span.pages', link('po', 'PO PDFs'), link('colors', 'Colors'), link('edit', 'Edit data'), link('fabric', 'Fabric'), link('shipment', 'Production'), link('update', 'Update'), link('archive', 'Archive')));
}
