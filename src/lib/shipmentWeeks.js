// shipmentWeeks.js — which shipment week and month a date belongs to.
// A week is named by its opening day (Settings › Shipment week, one setting for everyone; Monday unless changed): the opening day and
// the six days after it belong to it. A month is the month the week opens in. The date used for a line follows a basis (proposed / actual / exfactory).
// Depends on: nothing. Used by: shipment risk, Shipments page.

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** 0 = Sunday … 6 = Saturday; anything else → 1 (Monday) */
export const cleanWeekStart = (n) => (Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) <= 6 && n !== null && n !== '' ? Number(n) : 1);

/** @param {string|null|undefined} iso 'YYYY-MM-DD' @param {number} [start] opening day, 0 = Sunday … 6 = Saturday (default Monday)
 *  @returns {string|null} the opening day of its shipment week */
export function weekOf(iso, start = 1) {
  if (!iso) return null;
  const ws = cleanWeekStart(start);
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - ws + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/** @param {string|null|undefined} iso @param {number} [start] @returns {string|null} 'YYYY-MM' of the week's opening day */
export function monthOf(iso, start = 1) {
  const monday = weekOf(iso, start);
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
