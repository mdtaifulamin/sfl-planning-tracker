// shipped.js — report data set "Shipped": one row per shipped-file row (ship date × PO × file style, db.getShippedRows), as saved from the
// Shipped file tab, with the ship week from Settings › Shipment week.
// Depends on: shipmentWeeks, columns. Used by: customReports/datasets.js.

import { weekOf } from '../../shipmentWeeks.js';
import { text, date, num, blank } from './columns.js';

const pcs = { unit: 'pcs' };

export const shipped = {
  key: 'shipped',
  label: 'Shipped',
  grain: 'One row = a ship date × PO × file style',
  version: 1,
  needs: ['shipped', 'weekStart'],
  columns: [
    date('shipDate', 'Ship date'), date('shipWeek', 'Ship week'), text('poNo', 'PO'), text('soNo', 'SO'), text('fileStyle', 'Style (file)'),
    num('shipped', 'Shipped', pcs), num('excess', 'Excess', pcs), num('short', 'Short', pcs),
  ],
  build(loads) {
    return (loads.shipped ?? []).map((r) => ({ shipDate: r.shipDate, shipWeek: weekOf(r.shipDate, loads.weekStart ?? 1), poNo: blank(r.poNo),
      soNo: blank(r.soNo), fileStyle: blank(r.fileStyle), shipped: Number(r.shipped) || 0, excess: Number(r.excess) || 0, short: Number(r.short) || 0 }));
  },
};
