// detect.js — recognises which daily report a workbook is (fabric received, cutting, printing, embroidery)
// from header text, and returns the sheet grid to read. Depends on: grid.js. Used by: daily uploads screen.
import { findRow } from './grid.js';

const RULES = [
  ['fabric', (r) => r.includes('sales order') && r.includes('posting date') && r.includes('movement type')],
  ['cutting', (r) => r[0] === 'buyer' && r[1] === 'so' && r.includes('color')],
  ['printing', (r) => r.includes('pro. area') && r.some((c) => c.startsWith('color & code'))],
  ['embroidery', (r) => r.includes('emb part')],
];

/** @param {Record<string, any[][]>} sheets @returns {{kind:string, grid:any[][], sheet:string}|null} */
export function detectReport(sheets) {
  for (const [sheet, grid] of Object.entries(sheets)) {
    for (const [kind, test] of RULES) if (findRow(grid, test, 10) >= 0) return { kind, grid, sheet };
  }
  return null;
}
