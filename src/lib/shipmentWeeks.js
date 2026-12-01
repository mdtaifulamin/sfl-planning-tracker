// shipmentWeeks.js — which shipment week and month a date belongs to.
// A week is named by its Monday. Monday–Thursday belong to that Monday; Friday–Sunday belong to the Monday BEFORE.
// A month is the month of the shipment Monday. The date used for a line follows a basis (proposed / actual / exfactory).
// Depends on: nothing. Used by: shipment risk, Shipments page.

/** @param {string|null|undefined} iso 'YYYY-MM-DD' @returns {string|null} Monday of its shipment week */
export function weekOf(iso) {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** @param {string|null|undefined} iso @returns {string|null} 'YYYY-MM' of the shipment Monday */
export function monthOf(iso) {
  const monday = weekOf(iso);
  return monday ? monday.slice(0, 7) : null;
}

/**
 * The date that decides a line's week.
 * proposed (default): Proposed IHOD, else Actual IHOD. actual: Actual IHOD. exfactory: Ex-factory date, else Proposed IHOD.
 * @param {{proposedIhod?:string|null, actualIhod?:string|null, exfactoryDate?:string|null}} line
 * @param {'proposed'|'actual'|'exfactory'} [basis]
 */
export function weekBasisDate(line, basis = 'proposed') {
  if (basis === 'actual') return line.actualIhod ?? null;
  if (basis === 'exfactory') return line.exfactoryDate ?? line.proposedIhod ?? line.actualIhod ?? null;
  return line.proposedIhod ?? line.actualIhod ?? null;
}
