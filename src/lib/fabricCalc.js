// fabricCalc.js — fabric totals and per-shipment fabric requirement (spec §9).
// Total required = Required + Excess − Leftover. Per shipment = item color qty ÷ fabric order qty × total required.
// Also groups shipments into ISO weeks (Monday start) for the fabric view columns.
// Depends on: nothing. Used by: fabric view, shipment view.

/** @param {{required:number, excess?:number|null, leftover?:number|null}} f */
export function totalRequired(f) {
  const v = (f.required ?? 0) + (f.excess ?? 0) - (f.leftover ?? 0);
  return Math.round(v * 1000) / 1000;
}

/** Order qty of a fabric = sum of SAP qty for the garment colors linked to it, within one style. */
export function fabricOrderQty(linkedColorCodes, sapLines, styleName) {
  const codes = new Set(linkedColorCodes);
  return sapLines
    .filter((l) => l.styleName === styleName && codes.has(l.colorCode))
    .reduce((s, l) => s + (l.qty ?? 0), 0);
}

export function requiredForShipment(itemColorQty, fabricOrderQty, totalReq) {
  return fabricOrderQty ? (itemColorQty / fabricOrderQty) * totalReq : 0;
}

/**
 * Fabric a shipment needs: SAP consumption x qty / 12, or its share of the booking (required + excess); when both are there the
 * bigger one wins (owner, 6 Dec 2026). @returns {{qty: number, used: 'sap'|'booking'}}
 */
export function fabricNeed(qty, sapCons, fabricOrderQty, grossReq) {
  const booking = requiredForShipment(qty, fabricOrderQty, grossReq);
  if (sapCons == null) return { qty: booking, used: 'booking' };
  const sap = (sapCons * qty) / 12;
  return sap >= booking ? { qty: sap, used: 'sap' } : { qty: booking, used: 'booking' };
}

/** @param {string} isoDate @returns {string} Monday of that week */
export function weekStart(isoDate) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** @param {{ihod:string, qty:number}[]} rows */
export function bucketByWeek(rows) {
  const m = new Map();
  for (const r of rows) {
    const w = weekStart(r.ihod);
    m.set(w, (m.get(w) ?? 0) + r.qty);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, qty]) => ({ week, qty }));
}
