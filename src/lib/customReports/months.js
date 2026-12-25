// months.js — month arithmetic of the report viewer's month picker (25 Dec 2026): is a text a month, and the month before / after one.
// Pure: no DOM, no database. Depends on: nothing. Used by: browser/reports/viewer.js.

/** 'YYYY-MM' with a month 01–12 */
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 'YYYY-MM' moved by n months (n may be negative); across year ends */
export function shiftMonth(ym, n) {
  const [y, m] = String(ym).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
