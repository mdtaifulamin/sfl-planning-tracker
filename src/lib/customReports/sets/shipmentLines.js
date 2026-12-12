// shipmentLines.js — report data set "Shipment lines": one row per buyer-plan line (PO × item × seq, db.getShipmentPlan) with the risk the
// Shipments screen shows (shipmentRisk as of today, with the planner's typed corrections and item lead days), and the line's ship week and month
// (Proposed IHOD, else Actual IHOD; Settings › Shipment week). A seq is its own qty, so every row counts.
// Depends on: shipmentRisk, shipmentWeeks, columns. Used by: customReports/datasets.js.

import { shipmentRisk } from '../../shipmentRisk.js';
import { weekOf, monthOf, weekBasisDate } from '../../shipmentWeeks.js';
import { text, date, num, blank } from './columns.js';

const REASONS = [['fabricOpen', 'Fabric open'], ['fabricLate', 'Fabric late'], ['cutBehind', 'Cutting behind']];   // the Shipments screen's names

/** the risk in words: "Fabric open, Cutting behind", "OK", or "Not in app" (SO or PO not saved in the app) */
export function riskText(risk) {
  if (!risk.inApp) return 'Not in app';
  return risk.atRisk ? REASONS.filter(([k]) => risk.flags[k]).map(([, t]) => t).join(', ') : 'OK';
}

export const shipmentLines = {
  key: 'shipmentLines',
  label: 'Shipment lines',
  grain: 'One row = a buyer-plan line (PO × item × seq)',
  version: 1,
  needs: ['plan', 'notes', 'orders', 'weekStart', 'today', 'items'],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('poNo', 'PO'), text('itemNo', 'Item'), text('seq', 'Seq'), text('destination', 'Destination'),
    text('trShoNo', 'TR / SHO no'), text('buyerRemarks', 'Buyer remarks'), text('risk', 'Risk'),
    num('orderQty', 'Order qty', { unit: 'pcs' }),
    date('actualIhod', 'Actual IHOD'), date('proposedIhod', 'Proposed IHOD'), date('exfactoryDate', 'Ex-factory date'), date('shipWeek', 'Ship week'),
    text('shipMonth', 'Ship month'),
  ],
  build(loads) {
    const orders = loads.orders instanceof Map ? loads.orders : new Map((loads.orders ?? []).map((o) => [o.so_no, o]));
    const ws = loads.weekStart ?? 1;
    return (loads.plan?.lines ?? []).map((l) => {
      const d = weekBasisDate(l, 'proposed');
      const risk = shipmentRisk(l, orders.get(l.soNo) ?? null, null, loads.today, loads.notes ?? { lines: [], fabrics: [] }, loads.items);
      return { soNo: blank(l.soNo), styleName: blank(l.styleName), poNo: l.poNo, itemNo: blank(l.itemNo), seq: l.seq === null || l.seq === undefined ? null : String(l.seq),
        destination: blank(l.destination), trShoNo: blank(l.trShoNo), buyerRemarks: blank(l.buyerRemarks), risk: riskText(risk),
        orderQty: Number(l.orderQty ?? 0), actualIhod: blank(l.actualIhod), proposedIhod: blank(l.proposedIhod), exfactoryDate: blank(l.exfactoryDate),
        shipWeek: weekOf(d, ws), shipMonth: monthOf(d, ws) };
    });
  },
};
