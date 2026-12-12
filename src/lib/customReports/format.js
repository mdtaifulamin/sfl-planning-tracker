// customReports/format.js — how one report value reads on screen: whole numbers "1,284", decimals "1,284.5" / "3.00", per cent "95.5%",
// dates "05 Dec 2026", text as is. Blank → empty, divided by zero → "–", a total over different units → "mixed units".
// Depends on: formula (DIV0). Used by: customReports/engine (group labels), report viewer, charts, drill drawer, customReports/excel.
import { DIV0 } from '../formula.js';

export const FORMATS = ['int', 'dec1', 'dec2', 'pct', 'date', 'text'];
/** the Excel number format that matches each screen format (for customReports/excel) */
export const EXCEL_FMT = { int: '#,##0', dec1: '#,##0.0', dec2: '#,##0.00', pct: '0.#%', date: 'dd mmm yyyy', text: '@' };

const nf = (min, max) => new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
const NF = { int: nf(0, 0), dec1: nf(1, 1), dec2: nf(2, 2), pct: nf(0, 1), plain: nf(0, 2) };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const noMinusZero = (s) => (/^-0([.,]0*)?%?$/.test(s) ? s.slice(1) : s);

/** @param {*} v a report value @param {'int'|'dec1'|'dec2'|'pct'|'date'|'text'} [fmt] @returns {string} */
export function formatValue(v, fmt) {
  if (v === null || v === undefined || v === '') return '';
  if (v === DIV0) return '–';
  if (typeof v === 'object' && v.mixed) return 'mixed units';
  if (fmt === 'text') return String(v);
  if (fmt === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
    return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : String(v);
  }
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
  if (fmt === 'pct') return `${noMinusZero(NF.pct.format(v * 100))}%`;
  return noMinusZero((NF[fmt] ?? NF.plain).format(v));
}
