// fabricView.js — "Fabric" screen, like the planners' Fabric sheet: one row per style + fabric with
// linked colors, order qty, required, excess, leftover (editable), total required, then per IHOD week the
// order qty and fabric required, coloured by how much received fabric covers it (earliest week first). Depends on: db, ui, soNav, flagsPanel, lib/views.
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
    h('p.muted.small', 'Week columns: order qty and fabric needed for shipments in that week (Monday date). * = from SAP dates (no PO PDF linked yet). Required cell colour: green = covered by fabric received, amber = partly, red = nothing yet (received fabric covers the earliest week first). Hover for covered / short.'),
    tableBox, flagsPanel(order));

  const draw = () => {
    const { rows, weeks } = buildFabricRows(order);
    const head1 = h('tr', ['Style', 'Material', 'Description', 'Colors', 'Unit', 'Order qty', 'Required', 'Excess', 'Leftover', 'Total req', 'Received', 'Balance'].map((t) => h('th', { rowSpan: 2 }, t)),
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
      const styleCell = h('td', r.styleName === lastStyle ? '' : r.styleName);
      const newGroup = r.styleName !== lastStyle || r.group !== lastGroup;
      lastStyle = r.styleName; lastGroup = r.group;
      const header = newGroup ? [h('tr.color-group', h('td', { colSpan: 12 + weeks.length * 2 }, h('strong', r.groupLabel)))] : [];
      return [...header, h('tr', { 'data-material': r.material }, styleCell, h('td.small', r.material.replace(/^0+/, '')), h('td', r.description),
        h('td.colors', r.unlinked ? h('span.warn-mark', { title: 'Not linked to an order color — open Colors' }, '⚠ link') : (r.alsoColors.length ? h('span', { title: `Shared with colors ${r.alsoColors.join(', ')}. This color takes ${Math.round(r.share * 100)}% of the fabric (by order qty). Excess and Leftover are for the whole fabric.` }, `${r.group} (+${r.alsoColors.join(', ')}) ${Math.round(r.share * 100)}%`) : r.linkedCodes.join(', '))),
        h('td', r.unit), h('td.num', fmt.qty(r.orderQty)), h('td.num', fmt.dec(r.required)), h('td.num', manual('excess')),
        h('td.num', manual('leftover')), h('td.num', h('strong', fmt.dec(r.totalReq))), h('td.num.received', fmt.dec(r.received)), h('td.num.balance', r.balance ? h('span.warn-mark', fmt.dec(r.balance)) : h('span.pill.ok', '0')),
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
