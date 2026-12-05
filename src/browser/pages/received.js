// received.js — the "Fabric received" tab: watch fabric receipts date by date (from the SAP Fabric Received uploads).
// Pick a date range (or Today / Last 7 days / This month), search by SO, style, fabric, colour or batch, see the daily bars,
// every receipt grouped under its date with a day total, and download it as Excel. Depends on: db, ui, lib/fabricReceivedLog.
import { db } from '../db.js';
import { h, fmt, showError, loadingView, helpNote } from '../ui.js';
import { downloadBlob } from '../files.js';
import { styledWorkbookBlob } from '../styledExcel.js';
import { receivedLog, receivedLogLayout, quickRange, unitText } from '../../lib/fabricReceivedLog.js';

const today = () => new Date().toLocaleDateString('en-CA');
const num = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const dayName = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortSo = (so) => (/^3000\d{4}$/.test(so ?? '') ? so.slice(4) : so ?? '');
const daysIn = (from, to) => { const out = []; for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to && out.length < 400; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };

export async function render(el) {
  const err = h('div.error');
  let range = quickRange('month', today()), rows = [];
  try { const saved = JSON.parse(localStorage.getItem('received-range') ?? 'null'); if (saved?.from && saved?.to) range = saved; } catch { /* this month */ }
  const fromIn = h('input', { id: 'rc-from', type: 'date', value: range.from, onchange: () => setRange({ from: fromIn.value, to: toIn.value }) });
  const toIn = h('input', { id: 'rc-to', type: 'date', value: range.to, onchange: () => setRange({ from: fromIn.value, to: toIn.value }) });
  const search = h('input', { id: 'rc-search', type: 'search', placeholder: 'SO, style, fabric, colour or batch', oninput: () => draw() });
  const quick = (kind, label) => h('button', { type: 'button', 'data-range': kind, onclick: () => setRange(quickRange(kind, today())) }, label);
  const dl = h('button', { id: 'rc-download', type: 'button', 'data-icon': 'download', onclick: async () => {
    try { downloadBlob(`Fabric_received_${range.from}_${range.to}.xlsx`, await styledWorkbookBlob([receivedLogLayout(receivedLog(rows, { search: search.value }), range)])); } catch (ex) { showError(err, ex); }
  } }, 'Download (Excel)');
  const kpis = h('div.dash-cards', { id: 'rc-kpis' }), chart = h('div.dash-panel', { id: 'rc-chart' }), list = h('div', { id: 'rc-list' });

  async function setRange(r) {
    if (!r.from || !r.to) return;
    if (r.from > r.to) [r.from, r.to] = [r.to, r.from];
    range = r; fromIn.value = r.from; toIn.value = r.to;
    try { localStorage.setItem('received-range', JSON.stringify(r)); } catch { /* not saved */ }
    await load();
  }
  async function load() {
    err.textContent = ''; list.replaceChildren(loadingView('Loading fabric receipts…'));
    try { rows = await db.listReceipts(range.from, range.to); draw(); } catch (ex) { list.replaceChildren(); showError(err, ex); }
  }
  function draw() {
    const log = receivedLog(rows, { search: search.value });
    const main = Object.entries(log.totals).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]?.[0];
    const busiest = [...log.days].sort((a, b) => (b.totals[main] ?? 0) - (a.totals[main] ?? 0))[0];
    const card = (cls, label, big, sub) => h(`div.dash-card.${cls}`, h('div.dc-label', label), h('div.dc-big', big), h('div.dc-sub', sub));
    kpis.replaceChildren(
      card('blue', 'Fabric received', main ? `${num(log.totals[main])} ${main}` : '0', Object.keys(log.totals).length > 1 ? unitText(log.totals) : `${dayName(range.from)} – ${dayName(range.to)}`),
      card('green', 'Receipts', String(log.count), `${log.dayCount} day${log.dayCount === 1 ? '' : 's'} with fabric in`),
      card('teal', 'Busiest day', busiest ? dayName(busiest.date) : '—', busiest ? unitText(busiest.totals) : 'nothing received'));
    // daily bars (main unit); every day of the range is shown when it is up to two months long
    const byDay = new Map(log.days.map((d) => [d.date, d.totals[main] ?? 0]));
    const days = daysIn(range.from, range.to);
    const shown = days.length <= 62 ? days : [...byDay.keys()].sort();
    const max = Math.max(1, ...shown.map((d) => byDay.get(d) ?? 0));
    chart.replaceChildren(h('h3', `Received per day${main ? ` (${main})` : ''}`), h('div.rc-bars', shown.map((d) => {
      const q = byDay.get(d) ?? 0;
      return h('button.rc-bar', { type: 'button', title: `${dayName(d)}: ${num(q)} ${main ?? ''}`, 'data-day': d, disabled: !q, onclick: () => list.querySelector(`[data-day-head="${d}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) },
        h('span.rc-fill', { style: `height:${Math.max(q > 0 ? 3 : 0, (q / max) * 100)}%` }), h('span.rc-d', d.slice(8)));
    })));
    if (!log.days.length) { list.replaceChildren(h('p.muted', { id: 'rc-empty' }, rows.length ? 'Nothing matches the search.' : 'No fabric received in these dates. Upload the SAP Fabric Received file on Daily uploads.')); return; }
    const head = h('thead', h('tr', ['SO', 'Style', 'Fabric', 'Description', 'Colour', 'Batch', 'Mvt', 'Qty', 'Unit'].map((t) => h('th', t))));
    const body = log.days.flatMap((d) => [
      h('tr.rc-day', { 'data-day-head': d.date }, h('td', { colspan: 7 }, h('b', dayName(d.date)), h('span.muted', ` · ${d.rows.length} receipt${d.rows.length === 1 ? '' : 's'}`)), h('td.num', { colspan: 2 }, h('b', unitText(d.totals)))),
      ...d.rows.map((r) => h('tr', h('td', shortSo(r.soNo)), h('td', r.style), h('td', r.material), h('td.small', r.description), h('td', r.color), h('td', r.batch), h('td', r.movement),
        h(`td.num${r.qty < 0 ? '.neg' : ''}`, num(r.qty)), h('td', r.unit))),
    ]);
    list.replaceChildren(h('div.table-wrap', h('table', { id: 'rc-table' }, head, h('tbody', body))));
  }

  el.append(h('h1', 'Fabric received'), err,
    h('div.controls', h('label', 'From ', fromIn), h('label', 'To ', toIn), quick('today', 'Today'), quick('7d', 'Last 7 days'), quick('month', 'This month'), h('span.spacer'), search, dl),
    h('section.dashboard', kpis, chart), list,
    helpNote('From the SAP Fabric Received files (Daily uploads). Quantities are added as SAP gives them, so returns (102, 302) are already negative. Click a bar to jump to that day.'));
  await load();
}
