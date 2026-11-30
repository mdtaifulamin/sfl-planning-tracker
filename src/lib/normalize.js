// normalize.js — turns numbers, dates and SO numbers from any source into one format.
// German numbers ("1.390", "10,75") -> Number; dates (Excel serial, Date, "DD.MM.YYYY") -> "YYYY-MM-DD";
// SO numbers ("0030003525", 3525.0) -> string without leading zeros; sizes "3XL" -> "XXXL".
// Depends on: nothing. Used by: every parser in src/lib.

/** @param {string|number|null|undefined} s @returns {number|null} */
export function parseDeNumber(s) {
  if (s === null || s === undefined) return null;
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = String(s).trim().replace(/\s/g, '');
  if (!t) return null;
  const n = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');

/** @param {string} s "DD.MM.YYYY" @returns {string|null} */
export function parseDeDate(s) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(s ?? '').trim());
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : null;
}

/** @param {Date|number|string|null|undefined} v @returns {string|null} */
export function toIsoDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // SheetJS dates can land a few seconds before midnight; round to the nearest day.
    const d = new Date(Math.round(v.getTime() / 86400000) * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    return toIsoDate(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000));
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return parseDeDate(s);
}

/** @param {string|number} v @returns {string} */
export function normalizeSo(v) {
  const s = typeof v === 'number' ? String(Math.trunc(v)) : String(v ?? '').trim();
  return s.replace(/^0+(?=\d)/, '');
}

const SIZE_ALIASES = { '2XL': 'XXL', '3XL': 'XXXL' };
/** One name per size across SAP and PDFs ("3XL" and "XXXL" are the same size). */
export function normalizeSize(s) {
  const t = String(s ?? '').trim().toUpperCase();
  return SIZE_ALIASES[t] ?? t;
}

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '4XL', '5XL', '6XL', '7XL',
  'SA', 'MA', 'LA', 'XLA', 'XXLA', '3XLA', '4XLA', '5XLA'];
/** Sort comparator: XS, S, M, L, XL, …, then long sizes (SA…), then anything else alphabetically. */
export function compareSizes(a, b) {
  const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return String(a).localeCompare(String(b));
}
