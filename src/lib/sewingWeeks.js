// sewingWeeks.js — the week-wise part of the Sewing input table: input balance, order qty per shipment week and the planner's
// ✓ / ✗ mark per week (pure). Weeks are named by their Monday (lib/shipmentWeeks).
// Used by: browser/pages/shipmentView.js.
import { weekOf } from './shipmentWeeks.js';

/** inputBalance(orderQty, input, allowancePct) → what is still to be put into sewing: order qty with the allowance, minus the input so far. */
export const inputBalance = (orderQty, input, allowancePct = 3) => (Number(orderQty) || 0) * (1 + (Number(allowancePct) || 0) / 100) - (Number(input) || 0);

/** weeksOf(rows) → sorted Mondays of every shipment week that has a line (rows: shipment rows with `ihod`). */
export const weeksOf = (rows) => [...new Set(rows.map((r) => weekOf(r.ihod)).filter(Boolean))].sort();

/** weekQty(rows, styleName, colorCode) → { 'YYYY-MM-DD': order qty } of that colour's lines per shipment week. */
export function weekQty(rows, styleName, colorCode) {
  const out = {};
  for (const r of rows) {
    if (r.styleName !== styleName || r.colorCode !== colorCode) continue;
    const w = weekOf(r.ihod);
    if (w) out[w] = (out[w] ?? 0) + (Number(r.qty) || 0);
  }
  return out;
}

/** nextMark(mark) → the planner's tap cycle for a week: none → 'ok' → 'not' → none. */
export const nextMark = (mark) => (mark === 'ok' ? 'not' : mark === 'not' ? null : 'ok');
