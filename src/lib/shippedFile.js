// shippedFile.js — reads the planner's "shipped quantity" Excel file (daily shipped qty) whatever its column names are.
// Finds the header row, guesses which column is the date / PO / SO / style / shipped / excess / short qty from common spellings,
// and turns the rows into {shipDate, poNo, soNo, fileStyle, shipped, excess, short}. The planner confirms the guess on a mapping screen.
// Depends on: normalize, parseBuyerPlan (SO and PO text). Used by: Shipped tab (pages/shipped.js).

import { toIsoDate } from './normalize.js';
import { appSoNo, poText } from './parseBuyerPlan.js';

export const FIELDS = ['date', 'po', 'so', 'style', 'shipped', 'excess', 'short'];
export const FIELD_LABEL = { date: 'Date', po: 'PO', so: 'SO', style: 'Style', shipped: 'Shipped qty', excess: 'Excess qty', short: 'Short qty' };

/** lower case letters and digits only: "S.O. No" -> "sono" */
const norm = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const has = (n, ...words) => words.some((w) => n.includes(w));
const RULES = {
  excess: (n) => has(n, 'excess', 'extra'),
  short: (n) => has(n, 'short'),
  shipped: (n) => (has(n, 'ship', 'dispatch', 'invoice') && has(n, 'qty', 'quantity', 'pcs', 'pc')) || ['qty', 'quantity', 'shipped', 'pcs', 'shipment'].includes(n),
  po: (n) => ['po', 'pono', 'ponumber', 'ponum', 'buyerpo', 'orderpo'].includes(n) || has(n, 'purchaseorder', 'ponumber', 'orderpo', 'ordernumber'),
  so: (n) => ['so', 'sono', 'sonumber', 'sonum', 'sapso', 'sapsono'].includes(n) || has(n, 'salesorder'),
  date: (n) => has(n, 'date') || n === 'day',
  style: (n) => has(n, 'style') || n === 'article',
};
const ORDER = ['excess', 'short', 'shipped', 'po', 'so', 'date', 'style'];
const DATE_HINT = (n) => (has(n, 'ship', 'invoice', 'dispatch', 'gi', 'exfactory') ? 0 : n === 'date' || n === 'day' ? 1 : 2);

/** The field a heading looks like, or null. @param {string} header */
export function guessField(header) {
  const n = norm(header);
  return n ? ORDER.find((f) => RULES[f](n)) ?? null : null;
}

/** @param {any[][]} grid @returns {number} index of the first row (in the top 30) with at least three recognisable headings, or -1 */
export function findHeaderRow(grid) {
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const fields = new Set((grid[i] ?? []).map((c) => (typeof c === 'string' ? guessField(c) : null)).filter(Boolean));
    if (fields.size >= 3) return i;
  }
  return -1;
}

/** @param {any[]} headers @returns {Record<string, number|null>} field -> column index */
export function guessMapping(headers) {
  const out = Object.fromEntries(FIELDS.map((f) => [f, null]));
  const taken = new Set();
  for (const f of ORDER) {
    let cands = headers.map((h, i) => [i, norm(h)]).filter(([i, n]) => n && !taken.has(i) && RULES[f](n));
    if (f === 'date') cands = cands.sort((a, b) => DATE_HINT(a[1]) - DATE_HINT(b[1]));
    if (f === 'shipped') cands = cands.sort((a, b) => (a[1] === 'qty') - (b[1] === 'qty'));
    if (cands.length) { out[f] = cands[0][0]; taken.add(cands[0][0]); }
  }
  return out;
}

/** The exact list of headings, as one text: the same file layout always gives the same signature. */
export const headerSignature = (headers) => headers.map(norm).filter(Boolean).join('|');

/** @returns {string[]} what the mapping still needs */
export function missingFields(m) {
  const none = (v) => v === null || v === undefined;
  const out = [];
  if (none(m.date)) out.push('Date');
  if (none(m.shipped)) out.push('Shipped qty');
  if (none(m.po) && none(m.so) && none(m.style)) out.push('PO, SO or Style');
  return out;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const year4 = (y) => (y < 100 ? 2000 + y : y);

/** Dates as typed in Excel files: real dates, serials, ISO, 31.12.2026, 31/12/2026 (day first), 5-Dec-26. */
export function looseDate(v) {
  const iso = toIsoDate(v);
  if (iso) return iso;
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (m) return `${year4(Number(m[3]))}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ ,-]*(\d{2,4})$/.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return `${year4(Number(m[3]))}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`;
  return null;
}

/** "1,300" -> 1300, "1.300,5" -> 1300.5, 12 -> 12, blank -> 0 */
export function toQty(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').replace(/\s/g, '');
  if (!s) return 0;
  const t = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {any[][]} grid sheet as rows of cells @param {number} headerRow @param {Record<string, number|null>} mapping
 * @returns {{rows: {rowNo:number, shipDate:string, poNo:string, soNo:string, fileStyle:string, shipped:number, excess:number, short:number}[], warnings: string[]}}
 */
export function parseShippedRows(grid, headerRow, mapping) {
  const at = (r, f) => (mapping[f] === null || mapping[f] === undefined ? null : r[mapping[f]] ?? null);
  const rows = [];
  const warnings = [];
  for (let i = headerRow + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (r.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    const rowNo = i + 1;
    const shipped = toQty(at(r, 'shipped')), excess = toQty(at(r, 'excess')), short = toQty(at(r, 'short'));
    if (!shipped && !excess && !short) continue;
    const shipDate = looseDate(at(r, 'date'));
    const poNo = poText(at(r, 'po')), soNo = at(r, 'so') === null ? '' : appSoNo(at(r, 'so')), fileStyle = String(at(r, 'style') ?? '').trim();
    if (!shipDate) { warnings.push(`Row ${rowNo}: no readable date — skipped`); continue; }
    if (!poNo && !soNo && !fileStyle) { warnings.push(`Row ${rowNo}: no PO, SO or style — skipped`); continue; }
    rows.push({ rowNo, shipDate, poNo, soNo, fileStyle, shipped, excess, short });
  }
  return { rows, warnings };
}
