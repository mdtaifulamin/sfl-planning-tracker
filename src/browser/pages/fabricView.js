// fabricView.js — "Fabric" screen, like the planners' Fabric sheet: one row per style + fabric with
// linked colors, order qty, required, excess, leftover (editable), total required, then per IHOD week the
// order qty and fabric required. Received/balance arrive in Phase 2. Depends on: db, ui, soNav, flagsPanel, lib/views.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { buildFabricRows } from '../../lib/views.js';

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const tableBox = h('div.table-wrap');
  el.append(soNav(soNo, 'fabric'), h('h1', 'Fabric'),
    h('p.muted.small', 'Week columns: order qty and fabric needed for shipments in that week (Monday date). * = from SAP dates (no PO PDF linked yet). Received and balance come with the daily fabric report (Phase 2).'),
    tableBox, flagsPanel(order));

  const draw = () => {
    const { rows, weeks } = buildFabricRows(order);
    const head1 = h('tr', ['Style', 'Material', 'Description', 'Colors', 'Unit', 'Order qty', 'Required', 'Excess', 'Leftover', 'Total req', 'Received', 'Balance'].map((t) => h('th', { rowSpan: 2 }, t)),
      weeks.map((w) => h('th', { colSpan: 2, className: 'num' }, `Ship wk ${fmt.date(w)}`)));
    const head2 = h('tr', weeks.flatMap(() => [h('th.num', 'Qty'), h('th.num', 'Required')]));
    let lastStyle = null;
    const body = rows.map((r) => {
      const leftover = h('input.cell.leftover', { type: 'number', min: 0, step: 'any', value: String(r.leftover),
        onchange: async () => {
          const v = Number(leftover.value);
          if (Number.isNaN(v) || v < 0) { leftover.value = String(r.leftover); return; }
          await db.updateFabric(r.id, { leftover: v });
          order.styles.flatMap((s) => s.fabrics).find((f) => f.id === r.id).leftover = v;
          draw();
        } });
      const styleCell = h('td', r.styleName === lastStyle ? '' : r.styleName);
      lastStyle = r.styleName;
      return h('tr', { 'data-material': r.material }, styleCell, h('td.small', r.material.replace(/^0+/, '')), h('td', r.description),
        h('td', r.unlinked ? h('span.warn-mark', { title: 'Not linked to an order color — open Colors' }, '⚠ link') : r.linkedCodes.join(', ')),
        h('td', r.unit), h('td.num', fmt.qty(r.orderQty)), h('td.num', fmt.dec(r.required)), h('td.num', fmt.dec(r.excess)),
        h('td.num', leftover), h('td.num', h('strong', fmt.dec(r.totalReq))), h('td.num.muted', '—'), h('td.num.muted', '—'),
        weeks.flatMap((w) => {
          const c = r.weeks[w];
          return [h('td.num', c ? `${fmt.qty(c.qty)}${c.fromSap ? '*' : ''}` : ''), h('td.num', c ? fmt.dec(c.required) : '')];
        }));
    });
    tableBox.replaceChildren(h('table', { id: 'fabric' }, h('thead', head1, head2), h('tbody', body)));
  };
  draw();
}
