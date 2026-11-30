// shipmentView.js — "Shipment & production" screen, like the planners' Sewing sheet: one row per PO item + color
// with season, style no, PO, form name, country, IHOD, price, qty and manual priority (blank = automatic fill order).
// Cutting/print/emb/sewing columns arrive with the daily reports (Phase 2). Per-style cutting/sewing allowances
// are edited here too. Depends on: db, ui, soNav, flagsPanel, lib/views.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { buildShipmentRows } from '../../lib/views.js';

export async function render(el, { soNo }) {
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const rows = buildShipmentRows(order);
  const phase2 = ['Cutting', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Status'];
  const head = h('tr', ['Season', 'Style no', 'Style', 'PO', 'Item', 'Form', 'Country', 'IHOD', 'Color', 'Price', 'Qty', 'Priority'].map((t) => h('th', t)),
    phase2.map((t) => h('th.muted', t)));
  const body = rows.map((r) => {
    const pr = h('input.cell.priority', { type: 'number', min: 1, step: 1, value: r.priority ?? '', title: 'Blank = automatic (earliest IHOD first, last-country last). 1 = filled first.',
      onchange: async () => {
        const v = pr.value === '' ? null : Math.max(1, Math.round(Number(pr.value)));
        await db.setPriority(r.poItemId, v);
        for (const x of el.querySelectorAll(`input.priority[data-item="${r.poItemId}"]`)) x.value = v ?? '';
      } });
    pr.dataset.item = r.poItemId;
    return h('tr', h('td', r.season ?? ''), h('td', r.styleNo ?? ''), h('td', r.styleName), h('td', r.poNo), h('td', r.itemNo), h('td', r.formName ?? ''),
      h('td', r.country ?? h('span.warn-mark', '⚠')), h('td', fmt.date(r.ihod)), h('td', `${r.colorCode} ${r.colorDesc ?? ''}`),
      h('td.num', fmt.dec(r.price)), h('td.num', fmt.qty(r.qty)), h('td.num', pr), phase2.map(() => h('td.muted', '—')));
  });
  const allowances = h('table', { id: 'allowances' }, h('thead', h('tr', h('th', 'Style'), h('th.num', 'Cutting allowance %'), h('th.num', 'Sewing allowance %'))),
    h('tbody', order.styles.map((s) => {
      const cut = h('input.cell.cut', { type: 'number', min: 0, step: 'any', value: String(s.cut_pct) });
      const sew = h('input.cell.sew', { type: 'number', min: 0, step: 'any', value: String(s.sew_pct) });
      const save = async () => { await db.saveStyleAllowances(s.id, Number(cut.value), Number(sew.value)); s.cut_pct = Number(cut.value); s.sew_pct = Number(sew.value); };
      cut.addEventListener('change', save); sew.addEventListener('change', save);
      return h('tr', h('td', s.sap_name), h('td.num', cut), h('td.num', sew));
    })));
  el.append(soNav(soNo, 'shipment'), h('h1', 'Shipment & production'),
    rows.length ? h('div.table-wrap', h('table', { id: 'shipment' }, h('thead', head), h('tbody', body)))
      : h('div.card', 'No PO PDFs saved yet — ', h('a', { href: `#/so/${encodeURIComponent(soNo)}/po` }, 'upload them first'), '.'),
    h('div.card', h('h3', 'Allowances per style'), allowances),
    flagsPanel(order));
}
