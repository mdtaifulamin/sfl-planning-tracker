// shipmentLines.js — report data set "Shipment lines": one row per buyer-plan line (PO × item × seq, db.getShipmentPlan) with the risk the
// Shipments screen shows (shipmentRisk as of today, with the planner's typed corrections and item lead days), and the line's ship week and month.
// "Week by" (param basis) works as on the Shipments screen: Proposed IHOD (default, else Actual IHOD), Actual IHOD, or Ex-factory date;
// weeks follow Settings › Shipment week. Country = the Destination without its item number ("CAN Sea 50" → "CAN Sea").
// A seq is its own qty, so every row counts. The loader also reads SOs the plan names that are not in the order list (planOrders).
// Depends on: shipmentRisk, shipmentWeeks, columns. Used by: customReports/datasets.js.

import { shipmentRisk } from '../../shipmentRisk.js';
import { weekOf, monthOf, weekBasisDate } from '../../shipmentWeeks.js';
import { text, date, num, blank } from './columns.js';

const REASONS = [['fabricOpen', 'Fabric open'], ['fabricLate', 'Fabric late'], ['cutBehind', 'Cutting behind']];   // the Shipments screen's names

/** "CAN Sea 50" → "CAN Sea": the buyer plan Destination without the item number it ends with; blank → null */
export function destinationCountry(destination) {
  const t = String(destination ?? '').replace(/\s+\d+\s*$/, '').replace(/\s+/g, ' ').trim();
  return t || null;
}

export const BASES = [['proposed', 'Proposed IHOD'], ['actual', 'Actual IHOD'], ['exfactory', 'Ex-factory date']];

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
  planOrders: true,
  params: [{ key: 'basis', label: 'Week by', type: 'T', default: 'proposed', options: BASES }],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('poNo', 'PO'), text('itemNo', 'Item'), text('seq', 'Seq'), text('destination', 'Destination'), text('country', 'Country'),
    text('trShoNo', 'TR / SHO no'), text('buyerRemarks', 'Buyer remarks'), text('risk', 'Risk'),
    num('orderQty', 'Order qty', { unit: 'pcs' }),
    date('actualIhod', 'Actual IHOD'), date('proposedIhod', 'Proposed IHOD'), date('exfactoryDate', 'Ex-factory date'), date('shipWeek', 'Ship week'),
    text('shipMonth', 'Ship month'),
  ],
  build(loads, params = {}) {
    const orders = loads.orders instanceof Map ? loads.orders : new Map((loads.orders ?? []).map((o) => [o.so_no, o]));
    const ws = loads.weekStart ?? 1;
    const basis = BASES.some(([k]) => k === params?.basis) ? params.basis : 'proposed';
    return (loads.plan?.lines ?? []).map((l) => {
      const d = weekBasisDate(l, basis);
      const risk = shipmentRisk(l, orders.get(l.soNo) ?? null, null, loads.today, loads.notes ?? { lines: [], fabrics: [] }, loads.items);
      return { soNo: blank(l.soNo), styleName: blank(l.styleName), poNo: l.poNo, itemNo: blank(l.itemNo), seq: l.seq === null || l.seq === undefined ? null : String(l.seq),
        destination: blank(l.destination), country: destinationCountry(l.destination), trShoNo: blank(l.trShoNo), buyerRemarks: blank(l.buyerRemarks), risk: riskText(risk),
        orderQty: Number(l.orderQty ?? 0), actualIhod: blank(l.actualIhod), proposedIhod: blank(l.proposedIhod), exfactoryDate: blank(l.exfactoryDate),
        shipWeek: weekOf(d, ws), shipMonth: monthOf(d, ws) };
    });
  },
};
