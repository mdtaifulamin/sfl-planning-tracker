// parseShipDates.js — reads the SAP ship-date export (Sheet1) into SapLine rows.
// One row per SO line (style + color + size + PO + delivery date). Rows without a PO are skipped.
// Depends on: normalize, colorCode, columns. Used by: import wizard, checks.

import { normalizeSo, toIsoDate, parseDeNumber, normalizeSize } from './normalize.js';
import { extractColorCode } from './colorCode.js';
import { requireColumns, cell, text } from './columns.js';

/**
 * @typedef {{so:string, styleName:string, sapItem:string, material:string, colorLabel:string,
 *   colorCode:string|null, size:string, poNo:string, qty:number, deliveryDate:string|null}} SapLine
 */
export const COLS = ['Sales Document', 'Style', 'Item', 'Material', 'Color', 'Size', 'PO', 'Order Quantity', 'Delivery Date'];

/** @param {object[]} rows @returns {SapLine[]} */
export function parseShipDates(rows) {
  requireColumns(rows, COLS);
  return rows
    .filter((r) => text(cell(r, 'PO')) && text(cell(r, 'Material')))
    .map((r) => ({
      so: normalizeSo(text(cell(r, 'Sales Document'))),
      styleName: text(cell(r, 'Style')),
      sapItem: text(cell(r, 'Item')),
      material: text(cell(r, 'Material')),
      colorLabel: text(cell(r, 'Color')),
      colorCode: extractColorCode(text(cell(r, 'Color'))),
      size: normalizeSize(text(cell(r, 'Size'))),
      poNo: text(cell(r, 'PO')),
      qty: parseDeNumber(cell(r, 'Order Quantity')) ?? 0,
      deliveryDate: toIsoDate(cell(r, 'Delivery Date')),
    }));
}
