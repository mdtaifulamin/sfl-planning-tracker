// columnFix.js — when an SAP file has a heading the parser needs under another name, the planner says which column it is.
// The chosen column is copied under the expected name, so the parsers stay unchanged. Pure functions.
// Depends on: the three SAP parsers' COLS. Used by: pages/importWizard.js.
import { COLS as SHIP } from './parseShipDates.js';
import { COLS as PRICE } from './parsePrices.js';
import { COLS as FABRIC } from './parseFabricBooking.js';

export const REQUIRED = { ship: SHIP, price: PRICE, fabric: FABRIC };

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SAME = { qty: 'quantity', quantity: 'quantity', no: 'number', num: 'number', ref: 'reference', desc: 'description', req: 'required', un: 'unit' };
const tokens = (s) => norm(s).split(' ').filter(Boolean).map((t) => SAME[t] ?? t);

export const headersOf = (rows) => [...new Set(rows.flatMap((r) => Object.keys(r)).map((k) => k.trim()))];

/** @returns {string[]} the columns the kind's parser needs that the file does not have */
export function missingColumns(kind, rows) {
  const have = new Set(headersOf(rows));
  return (REQUIRED[kind] ?? []).filter((n) => !have.has(n));
}

/** @param {Record<string,string>} map expected name -> the file's heading  @returns {object[]} rows with the expected names added */
export function applyColumnMap(rows, map) {
  return rows.map((r) => {
    const out = { ...r };
    for (const [want, got] of Object.entries(map)) {
      const key = Object.keys(r).find((k) => k.trim() === got);
      if (key !== undefined) out[want] = r[key];
    }
    return out;
  });
}

/** The file heading most alike the expected name (shared words), or '' when none shares a word. */
export function guessHeader(want, headers) {
  const w = new Set(tokens(want));
  let best = '', score = 0;
  for (const h of headers) {
    const s = tokens(h).filter((t) => w.has(t)).length / Math.max(1, new Set([...w, ...tokens(h)]).size);
    if (s > score) { best = h; score = s; }
  }
  return best;
}

/** Same layout (kind + headings in any order) -> same text; used to remember the planner's choice. */
export const mapSignature = (kind, headers) => `so:${kind}|${headers.map(norm).filter(Boolean).sort().join('|')}`;
