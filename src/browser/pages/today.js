// today.js — the "Today" screen, made for the phone: one shipment week at a glance (this week, next week, or any week).
// Pieces shipping, styles marked All OK, lines at risk, fabric still to get, and one card per style with what is short and why.
// "Open in Shipments file" jumps to that week on the full sheet. Depends on: db, allOrders, lib/shipmentSheet, shipmentRisk, weekFabricSummary, todaySummary.
import { db } from '../db.js';
import { h, fmt, showError, clear, loadingView } from '../ui.js';
import { readOrders } from '../allOrders.js';
import { buildWeekSheet, periodsOf } from '../../lib/shipmentSheet.js';
import { shipmentRisk } from '../../lib/shipmentRisk.js';
import { weekFabricSummary } from '../../lib/weekFabricSummary.js';
import { todaySummary } from '../../lib/todaySummary.js';
import { weekOf, weekBasisDate } from '../../lib/shipmentWeeks.js';
import { newSoLayout, styleHref } from '../layout.js';
import { missingPos } from '../../lib/missingPos.js';

const today = () => new Date().toLocaleDateString('en-CA');
const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 1 });
const shortSo = (so) => (/^3000\d{4}$/.test(so ?? '') ? so.slice(4) : so ?? '');
const weekName = (w) => `Week of ${fmt.date(w)}`;

export async function render(el) {
  const err = h('div.error');
  const body = h('div', { id: 'today-body' }, loadingView('Loading this week…'));
  const weekSel = h('select', { id: 'today-week', onchange: () => draw(weekSel.value) });
  const chips = h('div.today-chips');
  el.append(h('div.today-head', h('h1', 'Today'), h('div.today-sub', { id: 'today-sub' }, fmt.date(today()))), err, h('div.row.today-weeks', chips, weekSel), body);

  let plan, notes, items, weekStart = 1, orders = new Map(), unread = [];
  try {
    const notesP = db.getShipmentNotes().catch(() => ({ lines: [], fabrics: [] }));
    const weekStartP = db.getWeekStart().catch(() => 1);   // same weeks as the Shipments file
    const itemsP = db.getItemTypes().catch(() => undefined);
    plan = await db.getShipmentPlan();
    notes = await notesP; weekStart = await weekStartP; items = await itemsP;
  } catch (ex) { clear(body); showError(err, ex); return; }
  const weeks = periodsOf(plan.lines, 'week', 'proposed', weekStart);
  if (!weeks.length) { clear(body).append(h('div.card', h('p', 'No buyer plan yet. Upload it on the Shipments file tab.'))); return; }
  const now = weekOf(today(), weekStart);
  const thisWeek = weeks.find((w) => w >= now) ?? weeks.at(-1);
  const nextWeek = weeks[weeks.indexOf(thisWeek) + 1];
  weekSel.append(...weeks.map((w) => h('option', { value: w, selected: w === thisWeek }, weekName(w))));
  const chip = (w, label) => (w ? h('button.today-chip', { type: 'button', 'data-week': w, onclick: () => { weekSel.value = w; draw(w); } }, label) : '');
  chips.append(chip(thisWeek, thisWeek === now ? 'This week' : 'Next shipment'), chip(nextWeek, 'Following week'));

  async function draw(week) {
    chips.querySelectorAll('.today-chip').forEach((c) => c.classList.toggle('on', c.dataset.week === week));
    const lines = plan.lines.filter((l) => weekOf(weekBasisDate(l, 'proposed') ?? '', weekStart) === week);
    // only the SOs of this week are read: quick, even on a phone
    const need = [...new Set(lines.map((l) => l.soNo).filter((so) => so && !orders.has(so)))];
    if (need.length) {
      const wait = loadingView('Loading orders…');
      clear(body).append(wait);
      const read = await readOrders(db, need, { onProgress: (n, of) => wait.say(`Loading orders… ${n} of ${of}`) });
      for (const o of read.orders) orders.set(o.so_no, o);
      unread = read.failed.map((f) => f.soNo);
    }
    const sheet = buildWeekSheet({ lines: plan.lines, orders, notes, period: week, mode: 'week', basis: 'proposed', asOf: null, weekStart });
    const risks = lines.map((l) => ({ l, risk: shipmentRisk(l, orders.get(l.soNo) ?? null, null, today(), notes, items) }));
    const t = todaySummary(sheet, risks);
    const fabric = weekFabricSummary(sheet);
    const main = fabric.groups.filter((g) => g.key === 'main');
    const miss = missingPos(lines, orders, { today: today(), unread });   // this week's POs not in the app yet
    document.getElementById('today-sub').textContent = `${weekName(week)} · ${q(t.pcs)} pcs · ${t.styleCount} styles`;

    const kpi = (cls, label, big, sub) => h(`div.dash-card.${cls}`, h('div.dc-label', label), h('div.dc-big', big), h('div.dc-sub', sub));
    const cards = h('div.dash-cards.today-kpis',
      kpi('c-blue', 'Shipping', q(t.pcs), `pcs in ${lines.length} line${lines.length === 1 ? "" : "s"}`),
      kpi(t.okCount === t.styleCount ? 'c-green' : 'c-teal', 'Styles All OK', `${t.okCount} / ${t.styleCount}`, t.okCount === t.styleCount ? 'every style is ready' : `${t.styleCount - t.okCount} still to check`),
      kpi(t.riskLines ? 'c-red' : 'c-green', 'At risk', String(t.riskLines), t.riskLines ? 'lines: fabric or cutting behind' : 'nothing at risk'),
      ...main.map((g) => kpi(g.balance > 0 ? 'c-amber' : 'c-green', `Fabric to get (${g.unit})`, g.balance > 0 ? q(g.balance) : 'All in', g.balance > 0 ? `${g.openStyles} style${g.openStyles === 1 ? '' : 's'} short` : 'covered')),
      miss.counts.pos ? h('a.dash-card.c-red.missing-card', { href: '#/shipments?missing=1', id: 'today-missing', title: 'Open the Missing POs list (all weeks)' },
        h('div.dc-label', 'Missing POs'), h('div.dc-big', String(miss.counts.pos)), h('div.dc-sub', `${q(miss.counts.pcs)} pcs this week not in the app · open list →`)) : '');

    const open = () => { try { localStorage.setItem('shipments-period-week', week); } catch { /* ignore */ } location.hash = '#/shipments'; };
    const styleCard = (s) => h(`div.today-style${s.allOk ? '.ok' : s.riskLines ? '.risk' : ''}`, { 'data-style': s.styleName },
      h('div.ts-top', h('div', h('div.ts-name', s.inApp && newSoLayout() ? h('a.style-link', { href: styleHref(s.soNo, s.styleName, 'fabric'), title: 'Open this style on the Fabric page' }, s.styleName) : s.styleName), h('div.ts-so', s.inApp ? `SO ${shortSo(s.soNo)}` : 'Not in the app (SO or PO missing)')), h('div.ts-pcs', h('b', q(s.pcs)), h('span', 'pcs'))),
      h('div.ts-tags',
        s.allOk ? h('span.tag.ok', '✓ All OK') : '',
        s.riskLines ? h('span.tag.risk', `${s.riskLines} line${s.riskLines === 1 ? '' : 's'} at risk`) : '',
        ...s.short.map((x) => h('span.tag.short', `${q(x.qty)} ${x.unit} short`)),
        !s.allOk && !s.riskLines && !s.short.length && s.inApp ? h('span.tag.fine', 'Fabric in · not marked OK yet') : ''),
      s.why.length ? h('ul.ts-why', s.why.slice(0, 3).map((w) => h('li', w))) : '',
      s.inApp && newSoLayout() ? h('div.ts-links', h('a', { href: styleHref(s.soNo, s.styleName, 'fabric') }, 'Open Fabric →'), h('a', { href: styleHref(s.soNo, s.styleName, 'shipment') }, 'Production'), h('a', { href: `#/so/${encodeURIComponent(s.soNo)}/overview` }, 'SO overview')) : '');

    clear(body).append(
      unread.length ? h('p.error', `The database was busy: SO ${unread.join(', ')} could not be read. Pull down or reopen to try again.`) : '',
      cards,
      h('div.today-section', h('h2', `Needs attention (${t.attention.length})`), t.attention.length ? h('div.today-list', t.attention.map(styleCard)) : h('p.muted', 'Every style this week is marked All OK.')),
      t.ok.length ? h('details.today-section.today-ok', h('summary', h('h2', `All OK (${t.ok.length})`)), h('div.today-list', t.ok.map(styleCard))) : '',
      h('button.primary.today-open', { type: 'button', 'data-icon': 'columns', onclick: open }, 'Open this week in Shipments file'));
  }
  try { await draw(thisWeek); } catch (ex) { showError(err, ex); }
}
