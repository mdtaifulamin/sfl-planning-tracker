// parseFabricBooking.js — reads the fabric booking export into Fabric rows.
// One row per SO + style + material. Subtotal rows (no material) are skipped.
// 'Grey Material' column is optional (SO-3538's export has none).
// Color code comes from the description, e.g. "(402 DK NAVY)" -> "402"; null when absent.
// Depends on: normalize, colorCode, columns. Used by: import wizard, fabric view.

import { normalizeSo, parseDeNumber } from './normalize.js';
import { extractColorCode } from './colorCode.js';
import { requireColumns, cell, text } from './columns.js';
import { isCommonItem } from './commonItems.js';

/** @typedef {{so:string, styleName:string, material:string, greyMaterial:string, description:string,
 *   dia:string, unit:string, required:number, excess:number, colorCode:string|null}} Fabric */
export const COLS = ['SO', 'Style', 'Material', 'Material Description', 'Dia', 'UN', 'Required Qty', 'Excess Req'];

/** @param {object[]} rows @returns {Fabric[]} */
export function parseFabricBooking(rows) {
  requireColumns(rows, COLS);
  return rows
    .filter((r) => text(cell(r, 'Material')) && !isCommonItem(text(cell(r, 'Material Description'))))
    .map((r) => ({
      so: normalizeSo(text(cell(r, 'SO'))),
      styleName: text(cell(r, 'Style')),
      material: text(cell(r, 'Material')),
      greyMaterial: text(cell(r, 'Grey Material')),
      description: text(cell(r, 'Material Description')),
      dia: text(cell(r, 'Dia')),
      unit: text(cell(r, 'UN')),
      required: parseDeNumber(cell(r, 'Required Qty')) ?? 0,
      excess: parseDeNumber(cell(r, 'Excess Req')) ?? 0,
      colorCode: extractColorCode(text(cell(r, 'Material Description'))),
    }));
}
