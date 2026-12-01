// parseBuyerPlan.js — reads the buyer's ex-factory plan file (sheet "Ex-factory for all SFL") into shipment lines.
// One line per row. Item number = last word of Destination ("CAN Sea 50" -> 00050). The same PO + item can appear twice
// (a split shipment), so each line also carries seq = its order among rows with the same PO + item.
// SO "SO-3525" becomes the app's SO number 30003525. Dates (Excel serials or Dates) become ISO text.
// Depends on: normalize, columns. Used by: Shipments page, data layer.

import { toIsoDate } from './normalize.js';
import { requireColumns, cell, text } from './columns.js';

const REQUIRED = ['SEASON', 'SO NO', 'PO No', 'Destination', 'Style No', 'Style Name', 'Order Qty', 'Actual IHOD', 'Proposed IHOD'];

/** @typedef {{seq:number, soNo:string, poNo:string, itemNo:string, season:string, styleNo:string, styleName:string,
 *   destination:string, orderQty:number, actualIhod:string|null, proposedIhod:string|null, exfactoryDate:string|null,
 *   trShoNo:string, buyerRemarks:string, buyerComments:string}} PlanLine */

/** "SO-3525" / "SO 3525" / 3525 -> "30003525"; an already full number is kept. */
export function appSoNo(v) {
  const digits = text(v).replace(/\D/g, '');
  if (!digits) return '';
  return digits.length <= 4 ? `3000${digits.padStart(4, '0')}` : digits.replace(/^0+/, '');
}

/** "4901977294.0" or 4901977294 -> "4901977294" */
export const poText = (v) => text(v).replace(/\.0+$/, '');

/** Last word of Destination as a 5-digit item number, '' when it is not a number. */
function itemOf(destination) {
  const last = destination.split(/\s+/).pop() ?? '';
  return /^\d+$/.test(last) ? last.padStart(5, '0') : '';
}

/** @param {object[]} rows @returns {{lines: PlanLine[], warnings: string[]}} */
export function parseBuyerPlan(rows) {
  requireColumns(rows, REQUIRED);
  const lines = [];
  const warnings = [];
  const seen = new Map();
  rows.forEach((r, i) => {
    const poNo = poText(cell(r, 'PO No'));
    const destination = text(cell(r, 'Destination'));
    const itemNo = itemOf(destination);
    if (!poNo || !itemNo) { warnings.push(`Row ${i + 2}: no PO or item number — skipped`); return; }
    const key = `${poNo}|${itemNo}`;
    const seq = (seen.get(key) ?? 0) + 1;
    seen.set(key, seq);
    lines.push({
      seq, soNo: appSoNo(cell(r, 'SO NO')), poNo, itemNo,
      season: text(cell(r, 'SEASON')), styleNo: poText(cell(r, 'Style No')), styleName: text(cell(r, 'Style Name')), destination,
      orderQty: Number(cell(r, 'Order Qty')) || 0,
      actualIhod: toIsoDate(cell(r, 'Actual IHOD')), proposedIhod: toIsoDate(cell(r, 'Proposed IHOD')), exfactoryDate: toIsoDate(cell(r, 'Ex-factory date')),
      trShoNo: text(cell(r, 'TR & SHO NO')), buyerRemarks: text(cell(r, 'Remarks')), buyerComments: text(cell(r, 'Comments')),
    });
  });
  return { lines, warnings };
}
