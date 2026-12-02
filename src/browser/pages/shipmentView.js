// shipmentView.js — "Shipment & production", like the planners' Sewing sheet: one row per shipment line + color
// (PO item from the PDF, or SAP date marked * when the PO has no PDF yet) with country, IHOD, price, qty, manual
// priority, and cutting / print / emb / sewing split over the lines in fill order, balances and status.
// Below: sewing input per style + color (typed, or "Use ▸" the cutting report's Total Input) and allowances.
// Depends on: db, ui, soNav, flagsPanel, lib/views, lib/progress.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { styleFilter } from './styleFilter.js';
import { buildShipmentRows } from '../../lib/views.js';
import { latestByColor } from '../../lib/progress.js';
import { columnFilters } from '../columnFilter.js';

const today = () => new Date().toLocaleDateString('en-CA');   // local date, YYYY-MM-DD

const partsTitle = (parts, kind) => Object.values(parts?.[kind] ?? {}).map((p) => `${p.name ?? 'part'}: in ${p.in}, out ${p.out}`).join('\n');

export async function render(el, { soNo }) {
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const rows = buildShipmentRows(order);
  // Grouped by style: a header per style (tap to fold), its lines (PO / item / colour), then a subtotal; a grand total at the bottom.
  const cols = ['PO', 'Item', 'Form', 'Country', 'IHOD', 'Color', 'Price', 'Qty', 'Priority',
    'Cutting', 'Cut bal', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Sew bal', 'Status'];
  const sum = (list, f) => list.reduce((t, r) => t + (Number(r[f]) || 0), 0);
  const totalsRow = (cls, label, list) => {
    const covered = list.filter((r) => r.status === 'covered').length;
    return h(`tr.${cls}`, h('td', { colSpan: 7 }, label), h('td.num', fmt.qty(sum(list, 'qty'))), h('td'),
      h('td.num.cut-sub', fmt.qty(sum(list, 'cut'))), h('td.num', fmt.qty(Math.round(sum(list, 'cutBalance')))),
      h('td.num', fmt.qty(sum(list, 'printIn'))), h('td.num', fmt.qty(sum(list, 'printOut'))), h('td.num', fmt.qty(sum(list, 'embIn'))), h('td.num', fmt.qty(sum(list, 'embOut'))),
      h('td.num.sew-sub', fmt.qty(sum(list, 'sew'))), h('td.num', fmt.qty(Math.round(sum(list, 'sewBalance')))), h('td.small', `${covered} of ${list.length} covered`));
  };
  const lineRow = (r) => {
    let pr = '';
    if (r.poItemId) {
      pr = h('input.cell.priority', { type: 'number', min: 1, step: 1, value: r.priority ?? '', title: 'Blank = automatic (earliest IHOD first, last-country last). 1 = filled first.',
        onchange: async () => {
          const v = pr.value === '' ? null : Math.max(1, Math.round(Number(pr.value)));
          await db.setPriority(r.poItemId, v);
          location.reload();
        } });
    }
    const statusCls = r.status === 'covered' ? 'pill.ok' : r.status === 'not started' ? 'pill' : 'pill.warn';
    return h('tr.line', { 'data-frow': 1 }, h('td.nowrap', `${r.poNo}${r.fromSap ? '*' : ''}`), h('td', r.itemNo ?? ''),
      h('td', r.formName ?? ''), h('td', r.country ?? (r.fromSap ? '' : h('span.warn-mark', '⚠'))), h('td.nowrap', fmt.date(r.ihod)), h('td', `${r.colorCode} ${r.colorDesc ?? ''}`),
      h('td.num', fmt.dec(r.price)), h('td.num', fmt.qty(r.qty)), h('td.num', pr),
      h('td.num.cut', fmt.qty(r.cut)), h('td.num', fmt.qty(Math.round(r.cutBalance))),
      h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printIn)), h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printOut)),
      h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embIn)), h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embOut)),
      h('td.num.sew', fmt.qty(r.sew)), h('td.num', fmt.qty(Math.round(r.sewBalance))), h('td', h(`span.${statusCls}`, r.status)));
  };
  const styleNames = [...new Set(rows.map((r) => r.styleName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const bodies = styleNames.map((name) => {
    const list = rows.filter((r) => r.styleName === name);
    const season = list.find((r) => r.season)?.season, styleNo = list.find((r) => r.styleNo)?.styleNo;
    const head = h('tr.style-head', { onclick: (e) => { const tb = e.currentTarget.parentElement; tb.classList.toggle('folded'); e.currentTarget.querySelector('.chev').textContent = tb.classList.contains('folded') ? '▶' : '▼'; } },
      h('td', { colSpan: cols.length }, h('span.chev', '▼'), ' ', h('strong', name), h('span.muted.small', `  ${[styleNo, season].filter(Boolean).join(' · ')}  ${list.length} lines · ${fmt.qty(sum(list, 'qty'))} pcs`)));
    return h('tbody', { 'data-style': name }, head, ...list.map(lineRow), totalsRow('style-sub', `${name} subtotal`, list));
  });

  // Style filter: rows and sewing blocks carry data-style and are hidden/shown in place (no redraw).
  const filter = styleFilter(order.styles.map((s) => s.sap_name), () => {
    const seen = new Set();
    el.querySelectorAll('[data-style]').forEach((n) => { const ok = filter.matches(n.dataset.style); n.hidden = !ok; if (ok) seen.add(n.dataset.style); });
    filter.shown(seen.size);
  });
  const table = h('table', { id: 'shipment' }, h('thead', h('tr', cols.map((t) => h('th', t)))), ...bodies, h('tfoot', totalsRow('grand-total', 'Total (all styles)', rows)));
  const filterBar = h('div.filter-bar', { hidden: true });
  const filters = columnFilters({ onChange: ({ shown, total, active }) => {
    filterBar.hidden = !active;
    filterBar.replaceChildren(h('span.small', `Filtered: ${shown} of ${total} lines. Subtotals still show every line of the style.`), h('button', { type: 'button', onclick: () => filters.clear() }, 'Clear filters'));
  } });
  filters.attach(table, 'tbody tr[data-frow]');
  el.append(soNav(soNo, 'shipment'), h('h1', 'Shipment & production'), filter.el,
    h('p.muted.small', '* = PO without a PDF yet (SAP quantities and dates). Production totals are split over the lines in fill order: priority → earliest IHOD → ' +
      `${order.buyer?.last_country ?? 'last country'} last → PO → item. Hover print/emb figures for each part (the lowest part counts).`),
    filterBar,
    h('div.table-wrap', table),
    sewingPanel(order),
    allowancesPanel(order),
    flagsPanel(order));
}

function sewingPanel(order) {
  const box = h('div.card', h('h3', 'Sewing input (running total per color)'),
    h('p.muted.small', 'Type the total sewing input to date, or use the figure from the latest cutting report. Nothing is copied automatically.'));
  for (const s of order.styles) {
    const latest = latestByColor(s.daily_progress ?? []);
    const codes = [...new Set(s.sap_lines.map((l) => l.color_code))].sort();
    const save = async (code, value, source) => { await db.setSewInput(s.id, code, today(), value, source); location.reload(); };
    const table = h('table.sewing', { 'data-style': s.sap_name },
      h('colgroup', ['26%', '12%', '12%', '16%', '10%', '14%', '10%'].map((w) => h('col', { style: { width: w } }))),
      h('thead', h('tr', ['Color', 'Order qty', 'Cutting', 'Cutting report input', '', 'Sewing input', 'Source'].map((t) => h('th', t)))),
      h('tbody', codes.map((code) => {
        const p = latest.get(`${s.id}|${code}`) ?? {};
        const report = p.sew_input_report;
        const input = h('input.cell.sew', { type: 'number', min: 0, step: 1, value: p.sew_input ?? '',
          onchange: () => { if (input.value !== '' && Number(input.value) >= 0) save(code, Math.round(Number(input.value)), 'manual'); } });
        const label = s.sap_lines.find((l) => l.color_code === code)?.color_label ?? code;
        return h('tr', { 'data-code': code }, h('td', label),
          h('td.num', fmt.qty(s.sap_lines.filter((l) => l.color_code === code).reduce((t, l) => t + Number(l.qty), 0))),
          h('td.num', fmt.qty(p.cut_total)), h('td.num', report === undefined ? '—' : fmt.qty(report)),
          h('td', report === undefined ? '' : h('button', { onclick: () => save(code, Number(report), `cutting report ${p.day}`) }, 'Use ▸')),
          h('td.num', input), h('td.small.source', p.sew_source ?? ''));
      })));
    const fillAll = h('button', { onclick: async () => {
      for (const code of codes) {
        const p = latest.get(`${s.id}|${code}`);
        if (p?.sew_input_report !== undefined) await db.setSewInput(s.id, code, today(), Number(p.sew_input_report), `cutting report ${p.day}`);
      }
      location.reload();
    } }, 'Fill all from cutting report');
    box.append(h('div', { 'data-style': s.sap_name }, h('div.row', h('h3', s.sap_name), fillAll), table));
  }
  return box;
}

function allowancesPanel(order) {
  return h('div.card', h('h3', 'Allowances per style'), h('table', { id: 'allowances' },
    h('thead', h('tr', h('th', 'Style'), h('th.num', 'Cutting allowance %'), h('th.num', 'Sewing allowance %'))),
    h('tbody', order.styles.map((s) => {
      const cut = h('input.cell.cut', { type: 'number', min: 0, step: 'any', value: String(s.cut_pct) });
      const sew = h('input.cell.sew-pct', { type: 'number', min: 0, step: 'any', value: String(s.sew_pct) });
      const save = async () => { await db.saveStyleAllowances(s.id, Number(cut.value), Number(sew.value)); s.cut_pct = Number(cut.value); s.sew_pct = Number(sew.value); };
      cut.addEventListener('change', save); sew.addEventListener('change', save);
      return h('tr', h('td', s.sap_name), h('td.num', cut), h('td.num', sew));
    }))));
}
