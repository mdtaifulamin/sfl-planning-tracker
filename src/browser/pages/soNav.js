// soNav.js — the small menu at the top of every SO screen (POs · Colors · Fabric · Shipment · Archive).
// Depends on: ui.js. Used by: poReview, colorMatch, fabricView, shipmentView.
import { h } from '../ui.js';

export function soNav(soNo, active) {
  const link = (page, text) => h('a', { href: `#/so/${encodeURIComponent(soNo)}/${page}`, className: page === active ? 'active' : '' }, text);
  return h('nav.so-nav', h('strong', `SO ${soNo}`), link('po', 'PO PDFs'), link('colors', 'Colors'), link('edit', 'Edit data'), link('fabric', 'Fabric'), link('shipment', 'Shipment & production'), link('archive', 'Archive'));
}
