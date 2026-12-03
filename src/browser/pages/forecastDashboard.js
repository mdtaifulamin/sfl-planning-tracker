// forecastDashboard.js — the summary at the top of the Forecast tab: headline cards, a bar per month, and the styles that need attention.
// Everyone can read it at a glance; it follows the month range chosen above. Numbers: lib/forecastSummary.js.
// Depends on: ui.js, lib/forecastSummary. Used by: pages/forecast.js.
import { h, fmt } from '../ui.js';
import { summarizeForecast, compact } from '../../lib/forecastSummary.js';

const card = (cls, label, big, sub, bar) => h(`div.dash-card.${cls}`, h('div.dc-label', label), h('div.dc-big', big), sub ? h('div.dc-sub', sub) : null,
  bar === undefined ? null : h('div.dc-bar', h('div.dc-fill', { style: { width: `${Math.max(2, bar)}%` } })));

function ranked(title, list, key, fmtVal, unitNote, cls) {
  const max = Math.max(1, ...list.map((x) => x[key]));
  return h(`div.dash-panel.${cls}`, h('h3', title),
    list.length ? h('ol', list.map((x) => h('li', h('div.rk-name', h('span.rk-style', x.styleName), h('span.rk-so', ` ${String(x.soNo).replace(/^3000/, '')}`)),
      h('div.rk-bar', h('div.rk-fill', { style: { width: `${Math.max(3, (x[key] / max) * 100)}%` } })), h('div.rk-val', fmtVal(x[key]))))) : h('p.muted.small', unitNote));
}

/** @returns {HTMLElement} the dashboard for a forecast model */
export function forecastDashboard(model) {
  const s = summarizeForecast(model), k = s.kpis;
  const cards = h('div.dash-cards',
    card('c-navy', 'Styles', fmt.qty(k.styles), `${compact(k.orderQty)} pcs ordered`),
    card('c-green', 'Shipped', compact(k.shipped), `${k.shippedPct}% of the order`, k.shippedPct),
    card('c-blue', 'Open balance', compact(k.balance), `${compact(k.later)} later / no date`),
    card(k.pastDue > 0 ? 'c-red' : 'c-green', 'Past due', compact(k.pastDue), k.balance ? `${k.pastDuePct}% of the open balance` : 'nothing open', k.pastDuePct),
    card('c-teal', 'Planned in range', compact(k.plannedQty), `value ${compact(k.plannedValue)}${k.peakMonth ? ` · peak ${k.peakMonth}` : ''}`),
    card(k.fabricBal > 0 ? 'c-amber' : 'c-green', 'Fabric still to get', compact(k.fabricBal), `${compact(k.fabricRec)} of ${compact(k.fabricReq)} received (${k.fabricRecPct}%)`, k.fabricRecPct),
    card(k.flags ? 'c-amber' : 'c-green', 'Flags', fmt.qty(k.flags), k.flags ? 'open the Flags button to review' : 'all clear'));
  const bars = h('div.month-bars', s.months.map((m) => h('div.mb', { title: `${m.label}: ${fmt.qty(m.qty)} pcs, value ${fmt.qty(m.value)}, fabric required ${fmt.dec(m.fabReq)}, still to get ${fmt.dec(m.fabBal)}` },
    h('div.mb-val', compact(m.value)),
    h('div.mb-col', h('div.mb-fill', { style: { height: `${s.maxMonthValue ? Math.max(m.value ? 4 : 0, (m.value / s.maxMonthValue) * 100) : 0}%` } })),
    h('div.mb-label', m.label), h('div.mb-qty', `${compact(m.qty)} pcs`), m.fabBal > 0 ? h('div.mb-fab', `fabric ${compact(m.fabBal)} to get`) : h('div.mb-fab.ok', m.qty ? 'fabric covered' : ''))));
  return h('section.dashboard', { id: 'forecast-dashboard' }, cards,
    h('div.dash-row', h('div.dash-panel.wide', h('h3', 'Shipment value by month'), bars),
      ranked('Most past due', s.topPastDue, 'pastDue', compact, 'Nothing is past due.', 'p-red'),
      ranked('Biggest shipments coming', s.topValue, 'value', compact, 'No shipments planned in this range.', 'p-blue'),
      ranked('Most fabric still to get', s.topFabric, 'fabricBal', compact, 'All fabric is covered.', 'p-amber')));
}
