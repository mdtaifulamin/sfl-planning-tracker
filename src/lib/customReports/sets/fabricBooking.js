// fabricBooking.js — report data set "Fabric booking": one row per style × fabric × linked colour slice, exactly the rows of the Fabric screen
// (views.buildFabricRows). A fabric linked to several colours is split by each colour's order qty; Excess and Leftover are the slice's share
// (excessShare / leftoverShare), so the slices of a fabric add up to the fabric. Order qty is the colour's qty, the same on every fabric of
// that colour, so it is counted once per style + colour.
// Depends on: views, columns. Used by: customReports/datasets.js.

import { buildFabricRows } from '../../views.js';
import { text, date, num, ordersOf, blank } from './columns.js';

export const ROLE = { body: 'Body', trimFabric: 'Trim fabric', piece: 'Piece', '': '' };   // as the Fabric screen names them

export const fabricBooking = {
  key: 'fabricBooking',
  label: 'Fabric booking',
  grain: 'One row = a style × fabric × linked colour',
  version: 1,
  needs: ['orders'],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('colour', 'Colour'), text('role', 'Role'), text('material', 'Material'),
    text('description', 'Description'), text('unit', 'Unit'),
    num('orderQty', 'Order qty', { unit: 'pcs', onceKey: (r) => `${r.styleId}|${r.colorGroup}`, onceLabel: 'style/colour' }),
    num('required', 'Required'),
    num('excessShare', 'Excess (allocated)', { allocated: true }),
    num('leftoverShare', 'Leftover (allocated)', { allocated: true }),
    num('totalReq', 'Total required'), num('received', 'Received'), num('balance', 'Balance'),
    num('sapCons', 'SAP cons / dozen', { aggs: ['avg', 'min', 'max'] }), num('bookingCons', 'Booking cons / dozen', { aggs: ['avg', 'min', 'max'] }),
    num('consDiffPct', 'Cons difference %', { unit: '%', aggs: ['avg'] }),
    date('expected', 'Expected delivery'),
  ],
  build(loads) {
    const rows = [];
    for (const order of ordersOf(loads)) {
      const byName = new Map(order.styles.map((s) => [s.sap_name, s]));
      for (const r of buildFabricRows(order).rows) {
        const style = byName.get(r.styleName);
        const fabric = style?.fabrics.find((f) => f.id === r.id);
        rows.push({ soNo: order.so_no, styleName: r.styleName, styleId: style?.id ?? null, fabricId: r.id, colorGroup: r.group,
          colour: r.group === 'other' ? 'Not linked to a colour' : r.groupLabel, role: ROLE[r.role ?? ''] ?? r.role, material: r.material,
          description: blank(r.description), unit: blank(r.unit), orderQty: r.orderQty, required: r.required, excessShare: r.excessShare,
          leftoverShare: r.leftoverShare, totalReq: r.totalReq, received: r.received, balance: r.balance, sapCons: r.sapCons ?? null,
          bookingCons: r.bookingCons ?? null, consDiffPct: r.consDiffPct ?? null, expected: blank(fabric?.expected_delivery ?? null) });
      }
    }
    return rows;
  },
};
