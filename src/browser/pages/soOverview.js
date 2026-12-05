// soOverview.js — "Overview", the first page of an SO in the new SO layout (Settings switch): cards for the next shipment week,
// fabric still to get, cutting, sewing input still to go and flags; the styles with their next date and fabric status (tap one to open
// it on the Fabric page); what needs attention; pieces per coming shipment week. Depends on: db, ui, soNav, layout, lib/views, lib/soOverview.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { styleHref } from '../layout.js';
import { buildFabricRows, buildShipmentRows } from '../../lib/views.js';
import { soOverview } from '../../lib/soOverview.js';

const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 1 });
const short = (d) => (d ? fmt.date(d).replace(/ \d{4}$/, '') : '—');   // 07 Dec
const today = () => new Date().toLocaleDateString('en-CA');

export async function render(el, { soNo }) {
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const o = soOverview({ shipRows: buildShipmentRows(order), fabricRows: buildFabricRows(order).rows, flags: order.flags ?? [], today: today() });
  const kpi = (cls, label, big, sub) => h(`div.dash-card.${cls}`, h('div.dc-label', label), h('div.dc-big', big), h('div.dc-sub', sub));
  const main = o.fabricShort[0];
  const flagTotal = o.openChecks + o.noPdfPos.length;
  const cards = h('div.dash-cards.so-kpis',
    kpi('c-blue', 'Next shipment week', o.next ? short(o.next.week) : 'None', o.next ? `${q(o.next.pcs)} pcs · ${o.next.styles} style${o.next.styles === 1 ? '' : 's'}` : 'nothing left to ship'),
    kpi(main ? 'c-amber' : 'c-green', 'Fabric to get', main ? `${q(main.qty)} ${main.unit}` : 'All in',
      main ? [o.fabricShort.slice(1).map((u) => `${q(u.qty)} ${u.unit} · `).join(''), `${new Set(o.shortages.map((s) => s.style)).size} style(s) short`].join('') : 'received fabric covers every week'),
    kpi(o.cutPct >= 100 ? 'c-green' : 'c-teal', 'Cutting', `${o.cutPct}%`, `${q(o.cut)} of ${q(o.pcs)} pcs`),
    kpi('c-blue', 'Sewing input to go', q(o.sewBalance), 'pcs, allowance included'),
    kpi(flagTotal ? 'c-red' : 'c-green', 'Flags', String(flagTotal), flagTotal ? `${o.noPdfPos.length} PO(s) without PDF · ${o.openChecks} open check(s)` : 'nothing open'));

  const statusOf = (s) => (s.short.length ? h('span.tag.short', s.short.map((x) => `${q(x.qty)} ${x.unit}`).join(' · ') + ' short') : h('span.tag.ok', 'Fabric in'));
  const styleTable = h('div.table-wrap', h('table', { id: 'so-styles' },
    h('thead', h('tr', h('th', 'Style'), h('th', 'Next shipment'), h('th.num', 'Pcs'), h('th.num', 'Cut'), h('th', 'Fabric'))),
    h('tbody', o.styles.map((s) => h('tr', { 'data-style': s.name },
      h('td', h('a.style-link', { href: styleHref(soNo, s.name, 'fabric'), title: 'Open this style on the Fabric page' }, s.name),
        h('a.prod-link.small', { href: styleHref(soNo, s.name, 'shipment'), title: 'Open this style on the Production page' }, 'Production')),
      h('td', s.next ? fmt.date(s.next) : h('span.muted', 'shipped')), h('td.num', q(s.pcs)), h('td.num', `${s.cutPct}%`), h('td', statusOf(s)))))));

  const attention = [
    ...o.shortages.slice(0, 4).map((x) => h('li', h('a', { href: styleHref(soNo, x.style, 'fabric') }, x.style), `${x.firstWeek ? ` · ${x.color}` : ''}: ${q(x.qty)} ${x.unit} ${x.description} still to get`, x.firstWeek ? ` (from week of ${short(x.firstWeek)})` : ' (not linked to a colour yet)')),
    o.noPdfPos.length ? h('li', `${o.noPdfPos.length} PO(s) without a PDF: ${o.noPdfPos.slice(0, 4).join(', ')}${o.noPdfPos.length > 4 ? '…' : ''} · `, h('a', { href: `#/so/${encodeURIComponent(soNo)}/po` }, 'PO PDFs')) : '',
    o.openChecks ? h('li', `${o.openChecks} open check(s) between SAP, price file and PO PDFs · `, h('a', { href: `#/so/${encodeURIComponent(soNo)}/fabric` }, 'see Checks at the bottom of Fabric')) : '',
  ].filter(Boolean);

  const top = Math.max(1, ...o.weeks.map((w) => w.pcs));
  const weeks = o.weeks.slice(0, 8);
  const chart = weeks.length ? h('div.so-weeks', weeks.map((w, i) => h(`div.so-week${i === 0 ? '.now' : ''}`,
    h('span.wk-n', q(w.pcs)), h('div.wk-bar', { style: { height: `${Math.max(6, Math.round((w.pcs / top) * 110))}px` } }), h('span.wk-d', short(w.week)))))
    : h('p.muted', 'No shipment weeks left.');

  el.append(soNav(soNo, 'overview'),
    h('div.row.compact', h('h1', 'Overview'), h('span.muted', `${order.buyer?.name ?? ''} · ${o.styleCount} styles · ${q(o.pcs)} pcs`)),
    cards,
    h('div.so-grid',
      h('section.card', h('h2', 'Styles'), styleTable, h('p.muted.small', 'Tap a style to open it on the Fabric page.')),
      h('div.so-side',
        h('section.card', { id: 'so-attention' }, h('h2', 'Needs your attention'), attention.length ? h('ul', attention) : h('p.notice.ok', 'Nothing needs attention.')),
        h('section.card', h('h2', 'Shipment weeks'), chart))));
}
