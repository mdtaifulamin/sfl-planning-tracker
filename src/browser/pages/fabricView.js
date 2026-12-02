// fabricView.js — "Fabric" screen, like the planners' Fabric sheet: one row per style + fabric with
// linked colors, order qty, required, excess, leftover (editable), total required, then per IHOD week the
// order qty and fabric required, coloured by how much received fabric covers it (earliest week first). Depends on: db, ui, soNav, flagsPanel, lib/views.
import { fabricPart } from '../../lib/fabricPart.js';
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { styleFilter } from './styleFilter.js';
import { buildFabricRows } from '../../lib/views.js';
import { ITEM_TYPES } from '../../lib/leadDays.js';

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const tableBox = h('div.table-wrap');
  const closed = new Set();                       // style names the planner has collapsed
  const filter = styleFilter(order.styles.map((s) => s.sap_name), () => draw());
  const bulk = (collapse) => { closed.clear(); if (collapse) order.styles.forEach((s) => closed.add(s.sap_name)); draw(); };
  el.append(soNav(soNo, 'fabric'), h('h1', 'Fabric'), filter.el,
    h('div.style-filter', h('button', { type: 'button', id: 'expand-all', onclick: () => bulk(false) }, 'Expand all'),
      h('button', { type: 'button', id: 'collapse-all', onclick: () => bulk(true) }, 'Collapse all')),
    h('p.muted.small', 'Week columns: order qty and fabric needed for shipments in that week (Monday date). * = from SAP dates (no PO PDF linked yet). Required cell colour: green = covered by fabric received, amber = partly, red = nothing yet (received fabric covers the earliest week first). Hover for covered / short.'),
    tableBox, flagsPanel(order));

  // Item type per style (Jacket/Trouser need fabric 15 days before shipment, others 10) and expected fabric delivery per fabric.
  const styleOf = (name) => order.styles.find((s) => s.sap_name === name);
  const fabricOf = (id) => order.styles.flatMap((s) => s.fabrics).find((f) => f.id === id);
  const itemTypeSelect = (name) => h('select.item-type', { title: 'Item type', 'data-style': name, onclick: (e) => e.stopPropagation(),
    onchange: async (e) => { await db.setStyleItemType(styleOf(name).id, e.target.value); styleOf(name).item_type = e.target.value; } },
    ITEM_TYPES.map((t) => h('option', { value: t, selected: (styleOf(name).item_type ?? 'Polo') === t }, t)));
  const expectedInput = (id) => h('input.cell.expected', { type: 'date', value: fabricOf(id).expected_delivery ?? '',
    onchange: async (e) => { await db.setFabricExpectedDelivery(id, e.target.value || null); fabricOf(id).expected_delivery = e.target.value || null; draw(); } });

  const draw = () => {
    const all = buildFabricRows(order);
    const weeks = all.weeks;
    const rows = all.rows.filter((r) => filter.matches(r.styleName));
    filter.shown(new Set(rows.map((r) => r.styleName)).size);
    const head1 = h('tr', ['Material', 'Description', 'Colors', 'Unit', 'Order qty', 'Required', 'Excess', 'Leftover', 'Total req', 'Received', 'Balance', 'Expected delivery'].map((t) => h('th', { rowSpan: 2 }, t)),
      weeks.map((w) => h('th', { colSpan: 2, className: 'num' }, `Ship wk ${fmt.date(w)}`)));
    const head2 = h('tr', weeks.flatMap(() => [h('th.num', 'Qty'), h('th.num', 'Required')]));
    let lastStyle = null, lastGroup = null;
    const body = rows.flatMap((r) => {
      // Excess and leftover are typed by the planner (not taken from SAP); a re-import keeps them.
      const manual = (field) => {
        const input = h(`input.cell.${field}`, { type: 'number', min: 0, step: 'any', value: String(r[field]),
          onchange: async () => {
            const v = Number(input.value);
            if (Number.isNaN(v) || v < 0) { input.value = String(r[field]); return; }
            await db.updateFabric(r.id, { [field]: v });
            order.styles.flatMap((s) => s.fabrics).find((f) => f.id === r.id)[field] = v;
            draw();
          } });
        return input;
      };
      const span = 12 + weeks.length * 2;
      const newStyle = r.styleName !== lastStyle;
      const newGroup = newStyle || r.group !== lastGroup;
      lastStyle = r.styleName; lastGroup = r.group;
      const mine = rows.filter((x) => x.styleName === r.styleName);
      const unlinked = mine.filter((x) => x.unlinked).length;
      const styleHead = newStyle ? [h('tr.style-head', { 'data-style': r.styleName, onclick: () => { closed.has(r.styleName) ? closed.delete(r.styleName) : closed.add(r.styleName); draw(); } },
        h('td', { colSpan: span }, `${closed.has(r.styleName) ? '▶' : '▼'} `, h('strong', r.styleName), h('span.muted.small', `  ${mine.length} fabric lines`),
          unlinked ? h('span.warn-mark', `  ⚠ ${unlinked} not linked`) : '', '  ', itemTypeSelect(r.styleName)))] : [];
      if (closed.has(r.styleName)) return styleHead;
      const header = newGroup ? [h('tr.color-group', h('td', { colSpan: span }, h('strong', r.groupLabel)))] : [];
      return [...styleHead, ...header, h('tr', { 'data-material': r.material }, h('td.small', r.material.replace(/^0+/, '')), h('td', r.description, fabricPart(r.description) ? h('span.part', ` ${fabricPart(r.description)}`) : ''),
        h('td.colors', r.unlinked ? h('span.warn-mark', { title: 'Not linked to an order color — open Colors' }, '⚠ link') : (r.alsoColors.length ? h('span', { title: `Shared with colors ${r.alsoColors.join(', ')}. This color takes ${Math.round(r.share * 100)}% of the fabric (by order qty). Excess and Leftover are for the whole fabric.` }, `${r.group} (+${r.alsoColors.join(', ')}) ${Math.round(r.share * 100)}%`) : r.linkedCodes.join(', '))),
        h('td', r.unit), h('td.num', fmt.qty(r.orderQty)), h('td.num', fmt.dec(r.required)), h('td.num', manual('excess')),
        h('td.num', manual('leftover')), h('td.num', h('strong', fmt.dec(r.totalReq))), h('td.num.received', fmt.dec(r.received)), h('td.num.balance', r.balance ? h('span.warn-mark', fmt.dec(r.balance)) : h('span.pill.ok', '0')),
        h('td', expectedInput(r.id)),
        weeks.flatMap((w) => {
          const c = r.weeks[w];
          const cls = !c ? '' : c.short <= 0.0005 ? 'cov-ok' : c.covered > 0 ? 'cov-part' : 'cov-none';
          return [h('td.num', c ? `${fmt.qty(c.qty)}${c.fromSap ? '*' : ''}` : ''),
            h(`td.num${cls ? `.${cls}` : ''}`, { title: c ? `covered ${fmt.dec(c.covered)}, short ${fmt.dec(c.short)}` : '' }, c ? fmt.dec(c.required) : '')];
        }))];
    });
    tableBox.replaceChildren(h('table', { id: 'fabric' }, h('thead', head1, head2), h('tbody', body)));
  };
  draw();
}
