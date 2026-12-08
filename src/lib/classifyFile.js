// classifyFile.js — says what a dropped file is (SAP SO file, SAP BOM, daily report, buyer plan, shipped-quantity file, PO PDF)
// so one Upload box can send it to the right screen. Looks at headings only; the real screens do the reading.
// Depends on: detectKind, reports/detect, parseBuyerPlan headings, shippedFile. Used by: pages/upload.js.
import { detectExcelKind } from './detectKind.js';
import { detectReport } from './reports/detect.js';
import { findHeaderRow, guessMapping, missingFields } from './shippedFile.js';
import { isSapBom } from './sapBom.js';
import { isStockGrid } from './storeStock.js';

export const PLAN_HEADINGS = ['SEASON', 'SO NO', 'PO No', 'Destination', 'Style No', 'Style Name', 'Order Qty', 'Actual IHOD', 'Proposed IHOD'];
const SO_LABEL = { ship: 'SAP ship-date file', price: 'SAP price file', fabric: 'Fabric booking file' };
const DAILY_LABEL = { fabric: 'Fabric received report', cutting: 'Cutting report', printing: 'Printing report', embroidery: 'Embroidery report' };

/**
 * @param {{rows: Record<string, object[]>, grids: Record<string, any[][]>}} sheets  sheet name -> rows (header = keys) and -> grid
 * @returns {{kind: string, label: string, dest: 'import'|'daily'|'shipments'|'shipped'|'consumption'|'store'}|null}
 */
export function classifySheets({ rows, grids }) {
  for (const r of Object.values(rows)) {
    const k = detectExcelKind(r);
    if (k) return { kind: `so_${k}`, label: SO_LABEL[k], dest: 'import' };
  }
  for (const g of Object.values(grids)) if (isSapBom(g)) return { kind: 'sap_bom', label: 'SAP BOM (consumption)', dest: 'consumption' };
  for (const g of Object.values(grids)) if (isStockGrid(g)) return { kind: 'store_stock', label: 'Store running stock', dest: 'store' };
  const daily = detectReport(grids);
  if (daily) return { kind: `daily_${daily.kind}`, label: DAILY_LABEL[daily.kind], dest: 'daily' };
  for (const r of Object.values(rows)) {
    const heads = new Set(r.slice(0, 3).flatMap((x) => Object.keys(x)).map((k) => k.trim()));
    if (PLAN_HEADINGS.every((n) => heads.has(n))) return { kind: 'buyer_plan', label: 'Buyer ex-factory plan', dest: 'shipments' };
  }
  for (const g of Object.values(grids)) {
    const hr = findHeaderRow(g);
    if (hr >= 0 && missingFields(guessMapping(g[hr])).length === 0) return { kind: 'shipped', label: 'Shipped-quantity file', dest: 'shipped' };
  }
  return null;
}

/** PO number in a PO PDF's file name ("Purchase_order_4901980518_…"), or null. */
export const poFromFileName = (name) => /(?:^|[^0-9])(49\d{8})(?![0-9])/.exec(String(name))?.[1] ?? null;
