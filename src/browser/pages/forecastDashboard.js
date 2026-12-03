// forecastDashboard.js — the summary at the top of the Forecast tab: headline cards, a bar per month, and the styles that need attention.
// Everyone can read it at a glance; it counts only the month range chosen above (no past shipments, no past-due quantity). Numbers: lib/forecastSummary.js.
// Depends on: ui.js, lib/forecastSummary. Used by: pages/forecast.js.
import { h, fmt } from '../ui.js';
import { summarizeForecast, compact } from '../../lib/forecastSummary.js';

// A number that counts up from 0 when the dashboard appears (the text is already the final value, so nothing is lost if it never animates).
const counter = (tag, n) => h(tag, { 'data-n': String(n ?? 0) }, compact(n));
const card = (cls, label, n, sub, bar) => h(`div.dash-card.${cls}`, h('div.dc-label', label), counter('div.dc-big', n), sub ? h('div.dc-sub', sub) : null,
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
    card('c-blue', 'Shipments in range', k.qty, `${k.styles} style${k.styles === 1 ? '' : 's'} shipping`),
    card('c-green', 'Shipment value', k.value, k.peakMonth ? `peak month ${k.peakMonth} (${compact(k.peakValue)})` : 'nothing planned'),
    card('c-navy', 'Fabric required', k.fabReq, 'for these shipments'),
    card('c-teal', 'Fabric received', k.fabRec, `${k.fabCoveredPct}% of what these shipments need`, k.fabCoveredPct),
    card(k.fabBal > 0 ? 'c-amber' : 'c-green', 'Fabric still to get', k.fabBal, k.fabBal > 0 ? 'for the shipments in range' : 'all covered'));
  const now = new Date(), thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const bars = h('div.month-bars', s.months.map((m, i) => h(`div.mb${m.month === thisMonth ? '.now' : ''}`, { style: `--i:${i}`, title: `${m.label}: ${fmt.qty(m.qty)} pcs, value ${fmt.qty(m.value)}, fabric required ${fmt.dec(m.fabReq)}, still to get ${fmt.dec(m.fabBal)}` },
    m.month === thisMonth ? h('div.mb-now', 'This month') : h('div.mb-now.empty'),
    counter('div.mb-val', m.value),
    h('div.mb-col', h('div.mb-fill', { style: { height: `${s.maxMonthValue ? Math.max(m.value ? 4 : 0, (m.value / s.maxMonthValue) * 100) : 0}%` } })),
    h('div.mb-label', m.label), h('div.mb-qty', `${compact(m.qty)} pcs`), m.fabBal > 0 ? h('div.mb-fab', `fabric ${compact(m.fabBal)} to get`) : h('div.mb-fab.ok', m.qty ? 'fabric covered' : ''))));
  const root = h('section.dashboard', { id: 'forecast-dashboard' }, cards,
    h('div.dash-row', h('div.dash-panel.wide', h('h3', 'Shipment value by month'), bars),
      ranked('Biggest by value', s.topValue, 'value', compact, 'No shipments in this range.', 'p-blue'),
      ranked('Biggest by quantity', s.topQty, 'qty', compact, 'No shipments in this range.', 'p-green'),
      ranked('Most fabric still to get', s.topFabric, 'fabricBal', compact, 'All fabric is covered.', 'p-amber')));
  countUp(root);
  return root;
}

/** Counts every [data-n] number up from 0 over about a second (skipped when the device asks for less motion). */
function countUp(root) {
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = [...root.querySelectorAll('[data-n]')];
  const t0 = performance.now(), dur = 1100;
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - (1 - p) ** 3;
    for (const el of els) el.textContent = compact(p < 1 ? Number(el.dataset.n) * e : Number(el.dataset.n));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
