// soNav.js — the menu at the top of every SO screen: ◀ SO switcher ▶ (same screen, other SO, in SO-number order) and the SO's pages
// (POs · Colors · Edit data · Fabric · Shipment · Archive). Depends on: db.js, ui.js, lib/orderList. Used by: poReview, colorMatch, editData, fabricView, shipmentView, archiveSo.
import { db } from '../db.js';
import { h } from '../ui.js';
import { sortOrders, neighbours } from '../../lib/orderList.js';
import { newSoLayout, styleFromHash } from '../layout.js';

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
  if (newSoLayout()) return newNav(soNo, active, h('span.switcher', prev, pick, next));
  return h('nav.so-nav', h('span.switcher', prev, pick, next), h('span.pages', link('po', 'PO PDFs'), link('colors', 'Colors'), link('edit', 'Edit data'), link('fabric', 'Fabric'), link('shipment', 'Production'), link('update', 'Update'), link('archive', 'Archive')));
}

// New SO layout (Settings switch): Orders › SO › page trail, then ◀ SO ▶ and the tabs Overview · Fabric · Production · Setup ▾.
const SETUP = [['po', 'PO PDFs', 'Add or check the PO PDFs'], ['colors', 'Colors', 'Link PO colours to SAP colours'], ['edit', 'Edit data', 'Fix a colour, ship date or price'],
  ['update', 'Update from SAP', 'Bring in later SAP changes']];
const NAMES = { overview: 'Overview', fabric: 'Fabric', shipment: 'Production', archive: 'Archive', ...Object.fromEntries(SETUP.map(([k, t]) => [k, t])) };
let closerOn = false;

function newNav(soNo, active, switcher) {
  const href = (page) => `#/so/${encodeURIComponent(soNo)}/${page}`;
  const tab = (page, text) => h('a', { href: href(page), className: `so-tab${page === active ? ' active' : ''}` }, text);
  const inSetup = SETUP.some(([k]) => k === active) || active === 'archive';
  const style = styleFromHash();
  const setup = h('details.so-setup', h('summary', { className: inSetup ? 'active' : '' }, inSetup ? `Setup: ${NAMES[active]} ▾` : 'Setup ▾'),
    h('div.so-menu', h('div.so-menu-head', 'SET UP THIS SO'),
      SETUP.map(([k, t, d]) => h('a', { href: href(k), className: k === active ? 'on' : '' }, h('b', t), h('span', d))),
      h('hr'), h('a', { href: href('archive'), className: `danger${active === 'archive' ? ' on' : ''}` }, h('b', 'Archive this SO…'), h('span', 'Save to PC, then remove (admin)'))));
  if (!closerOn) {   // a tap anywhere else closes the Setup menu
    closerOn = true;
    document.addEventListener('click', (e) => { document.querySelectorAll('details.so-setup[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  }
  const crumbs = h('div.so-crumbs', h('a', { href: '#/orders' }, 'Orders'), h('span.sep', '›'),
    active === 'overview' ? h('b', `SO ${soNo}`) : h('a', { href: href('overview') }, h('b', `SO ${soNo}`)), h('span.sep', '›'), h('span', NAMES[active] ?? active),
    style ? [h('span.sep', '›'), h('b', style)] : '');
  return h('nav.so-nav.v2', crumbs, h('div.so-bar', switcher, h('span.so-tabs', tab('overview', 'Overview'), tab('fabric', 'Fabric'), tab('shipment', 'Production'), setup)));
}
