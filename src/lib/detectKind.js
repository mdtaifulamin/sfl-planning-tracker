// detectKind.js — tells which SO file an Excel sheet is, from its column headers,
// so planners can drop the files in any order. Returns 'ship' | 'price' | 'fabric' | null.
// Depends on: nothing. Used by: import wizard.

const SIGNATURES = [
  ['price', ['Net Price', 'Customer Reference']],
  ['fabric', ['Required Qty', 'Material Description']],
  ['ship', ['Order Quantity', 'Delivery Date', 'PO']],
];

/** @param {object[]} rows */
export function detectExcelKind(rows) {
  const headers = new Set(rows.slice(0, 5).flatMap((r) => Object.keys(r)).map((k) => k.trim()));
  for (const [kind, needed] of SIGNATURES) if (needed.every((n) => headers.has(n))) return kind;
  return null;
}
