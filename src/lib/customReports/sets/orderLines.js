// orderLines.js — report data set "Order lines": one row per shipment line (PO item, or SAP delivery date for a PO without a PDF) per colour,
// exactly the rows of the Shipment screen (views.buildShipmentRows), with the ship week from Settings › Shipment week and the style's cutting %.
// Cut / print / emb / sew are the colour's latest totals split over its lines in fill order (allocated).
// Country: the PO PDF's; a SAP-built line (PO without PDF) has none, so it takes the buyer plan Destination(s) of the same PO, item number
// dropped ("CAN Sea / USA Sea" when the PO ships to several) — the plan lines whose Actual IHOD is the SAP date when there are any — else "No PDF".
// Depends on: views, shipmentWeeks, columns, sets/shipmentLines (destinationCountry). Used by: customReports/datasets.js.

import { buildShipmentRows } from '../../views.js';
import { weekOf } from '../../shipmentWeeks.js';
import { text, date, num, allocatedNum, ordersOf, blank } from './columns.js';
import { destinationCountry } from './shipmentLines.js';

export const NO_PDF = 'No PDF';

/** a function (soNo, poNo, ihod) → the plan's country words for a SAP-built line, or "No PDF" */
function planCountries(plan) {
  const byPo = new Map();
  for (const l of plan?.lines ?? []) {
    const c = destinationCountry(l.destination);
    if (!c) continue;
    const k = `${l.soNo}|${l.poNo}`;
    if (!byPo.has(k)) byPo.set(k, []);
    byPo.get(k).push({ c, date: l.actualIhod ?? null });
  }
  const words = (list) => [...new Set(list.map((x) => x.c))].sort().join(' / ');
  return (soNo, poNo, ihod) => {
    const list = byPo.get(`${soNo}|${poNo}`) ?? byPo.get(`|${poNo}`);
    if (!list?.length) return NO_PDF;
    const sameDay = list.filter((x) => x.date && x.date === ihod);
    return words(sameDay.length ? sameDay : list);
  };
}

const pcs = { unit: 'pcs' };

export const orderLines = {
  key: 'orderLines',
  label: 'Order lines',
  grain: 'One row = a ship line (PO item, or SAP date) × colour',
  version: 1,
  needs: ['orders', 'weekStart', 'plan'],
  columns: [
    text('soNo', 'SO'), text('season', 'Season'), text('styleNo', 'Style no'), text('styleName', 'Style'), text('poNo', 'PO'), text('itemNo', 'Item'),
    text('country', 'Country'), text('colorCode', 'Colour code'), text('colorDesc', 'Colour'), text('status', 'Status'),
    date('ihod', 'App IHOD'), date('shipWeek', 'Ship week'),
    num('price', 'Price', { aggs: ['avg', 'min', 'max'] }),
    num('qty', 'Order qty', pcs),
    allocatedNum('cut', 'Cut', pcs), allocatedNum('printIn', 'Print in', pcs), allocatedNum('printOut', 'Print out', pcs),
    allocatedNum('embIn', 'Emb in', pcs), allocatedNum('embOut', 'Emb out', pcs), allocatedNum('sew', 'Sewing input', pcs),
    num('cutBalance', 'Cut balance', pcs), num('sewBalance', 'Sew balance', pcs),
    num('cutPct', 'Cutting allowance %', { unit: '%', aggs: ['avg', 'min', 'max'] }),
  ],
  /** @param {{orders: Map<string, object>, weekStart?: number, plan?: {lines: object[]}}} loads */
  build(loads) {
    const rows = [];
    const countryOf = planCountries(loads.plan);
    for (const order of ordersOf(loads)) {
      const cutPct = new Map(order.styles.map((s) => [s.id, Number(s.cut_pct ?? 4)]));   // same default as buildShipmentRows
      for (const r of buildShipmentRows(order)) {
        rows.push({ soNo: r.soNo, season: blank(r.season), styleNo: blank(r.styleNo), styleName: r.styleName, styleId: r.styleId, poNo: r.poNo,
          itemNo: blank(r.itemNo), country: blank(r.country) ?? (r.fromSap ? countryOf(r.soNo, r.poNo, r.ihod) : null), colorCode: r.colorCode, colorDesc: blank(r.colorDesc), status: r.status,
          ihod: blank(r.ihod), shipWeek: weekOf(r.ihod, loads.weekStart ?? 1), price: r.price, qty: r.qty,
          cut: r.cut, printIn: r.printIn, printOut: r.printOut, embIn: r.embIn, embOut: r.embOut, sew: r.sew,
          cutBalance: r.cutBalance, sewBalance: r.sewBalance, cutPct: cutPct.get(r.styleId) });
      }
    }
    return rows;
  },
};
