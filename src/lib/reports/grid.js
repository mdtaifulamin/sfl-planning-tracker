// grid.js — shared helpers for reading report sheets as grids (array of rows of cells):
// find header rows and columns by their text (never by fixed position) and read the report date.
// Depends on: normalize. Used by: the four report parsers and detect.js.
import { toIsoDate } from '../normalize.js';

export const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export const text = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** index of the first row (within maxRows) for which test(rowOfNormalizedCells) is true, else -1 */
export function findRow(grid, test, maxRows = 30) {
  for (let i = 0; i < Math.min(grid.length, maxRows); i++) if (test((grid[i] ?? []).map(norm))) return i;
  return -1;
}

/** column index of the first cell equal to (or starting with) name in a row */
export function col(row, name, startsWith = false) {
  const n = norm(name);
  return (row ?? []).findIndex((c) => (startsWith ? norm(c).startsWith(n) : norm(c) === n));
}

/** the "Total" column under a group heading: header row has the group label, the row below has Today/Total */
export function totalUnder(head, sub, group) {
  const g = col(head, group, true);
  if (g < 0) return -1;
  for (let i = g; i < Math.max(head.length, sub.length); i++) {
    if (i > g && norm(head[i])) break;            // next group started
    if (norm(sub[i]) === 'total') return i;
  }
  return -1;
}

/** value of the first non-empty cell to the right of a label starting with `label`, as ISO date */
export function dateNear(grid, label, maxRows = 5) {
  for (let r = 0; r < Math.min(grid.length, maxRows); r++) {
    const row = grid[r] ?? [];
    const i = row.findIndex((c) => norm(c).startsWith(norm(label)));
    if (i >= 0) for (let j = i + 1; j < row.length; j++) if (row[j] !== null && row[j] !== '') return toIsoDate(row[j]);
  }
  return null;
}

export const num = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '')) || 0);
