// sewingLines.js — what the planner types per shipment line on the Production screen (pure): sewing input, two remarks and an ok / not-ok mark.
// A colour with typed line figures uses them (blank = 0) and its running total is their sum; a colour without any keeps the automatic split in fill order.
// Used by: browser/pages/shipmentView.js.
import { weekOf } from './shipmentWeeks.js';

export const lineId = (styleId, colorCode, poNo, itemNo) => `${styleId}|${colorCode}|${poNo}|${itemNo ?? ''}`;
/** itemKey(row) → the item part of a line's identity: the item number, or for a PO that is only in SAP (one line per delivery date) the date. */
export const itemKey = (r) => r.itemNo ?? `@${r.ihod ?? ''}`;
const keyOf = (r) => lineId(r.styleId, r.colorCode, r.poNo, itemKey(r));
const colourKey = (r) => `${r.styleId}|${r.colorCode}`;

/**
 * applyLineSewing(rows, notes, sewPctOf) → rows with the planner's per-line notes attached (`note`) and, for every colour that has typed
 * sewing figures, `sew`, `sewBalance` and `status` taken from them. notes: [{ styleId, colorCode, poNo, itemNo, sewInput, remarks1, remarks2, mark }].
 */
export function applyLineSewing(rows, notes, sewPctOf = () => 3) {
  const byLine = new Map((notes ?? []).map((n) => [lineId(n.styleId, n.colorCode, n.poNo, n.itemNo), n]));
  const typed = new Set((notes ?? []).filter((n) => n.sewInput !== null && n.sewInput !== undefined).map((n) => `${n.styleId}|${n.colorCode}`));
  return rows.map((r) => {
    const note = byLine.get(keyOf(r)) ?? null;
    if (!typed.has(colourKey(r))) return { ...r, note, sewManual: false };
    const sew = Number(note?.sewInput) || 0;
    const status = !r.cut ? 'not started' : sew >= r.qty ? 'covered' : `short by ${r.qty - sew}`;
    return { ...r, note, sewManual: true, sew, sewBalance: r.qty * (1 + Number(sewPctOf(r.styleId) ?? 3) / 100) - sew, status };
  });
}

/** colourSewTotal(rows, styleId, colorCode) → the sum of the colour's line figures (what the running total becomes). */
export const colourSewTotal = (rows, styleId, colorCode) => rows.filter((r) => r.styleId === styleId && r.colorCode === colorCode).reduce((t, r) => t + (Number(r.sew) || 0), 0);

/** weekMark(rows, styleId, colorCode, week, storedMark) → 'ok' | 'not' | 'part' | null for one colour in one shipment week:
 *  from the lines' own marks when any line has one (any ✗ → 'not'; all ✓ → 'ok'; otherwise 'part'), else the mark stored for the whole week. */
export function weekMark(rows, styleId, colorCode, week, storedMark = null) {
  const lines = rows.filter((r) => r.styleId === styleId && r.colorCode === colorCode && weekOf(r.ihod) === week);
  const marks = lines.map((r) => r.note?.mark ?? null);
  if (!marks.some(Boolean)) return storedMark ?? null;
  if (marks.includes('not')) return 'not';
  return marks.every((m) => m === 'ok') ? 'ok' : 'part';
}
