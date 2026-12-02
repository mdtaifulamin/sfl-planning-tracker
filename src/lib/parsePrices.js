// parsePrices.js — reads the SAP price export (Sheet1) into PriceLine rows.
// Rows without a customer reference (PO) are skipped.
// Depends on: normalize, columns. Used by: import wizard, checks.

import { normalizeSo, toIsoDate, parseDeNumber } from './normalize.js';
import { requireColumns, cell, text } from './columns.js';

/** @typedef {{so:string, styleName:string, poNo:string, sapItem:string, qty:number, netPrice:number|null, deliveryDate:string|null}} PriceLine */
export const COLS = ['Sales Document', 'Material Description', 'Customer Reference', 'Sales Document Item',
  'Order Quantity (Schedule Line)', 'Net Price', 'Delivery Date'];

/** @param {object[]} rows @returns {PriceLine[]} */
export function parsePrices(rows) {
  requireColumns(rows, COLS);
  return rows
    .filter((r) => text(cell(r, 'Customer Reference')))
    .map((r) => ({
      so: normalizeSo(text(cell(r, 'Sales Document'))),
      styleName: text(cell(r, 'Material Description')),
      poNo: text(cell(r, 'Customer Reference')),
      sapItem: text(cell(r, 'Sales Document Item')),
      qty: parseDeNumber(cell(r, 'Order Quantity (Schedule Line)')) ?? 0,
      netPrice: parseDeNumber(cell(r, 'Net Price')),
      deliveryDate: toIsoDate(cell(r, 'Delivery Date')),
    }));
}
