// sewingWeeks.js — the week-wise part of the Sewing input table: input balance, order qty per shipment week and the planner's
// ✓ / ✗ mark per week (pure). Weeks are named by their Monday (lib/shipmentWeeks).
// Used by: browser/pages/shipmentView.js.
import { weekOf } from './shipmentWeeks.js';
import { isTrim } from './units.js';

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

/**
 * weekLines(rows, styleName, colorCode) → { 'YYYY-MM-DD': [{ po, po3, country, qty }] } — the lines behind a colour's week quantity:
 * one entry per PO + country (items of the same PO and country are added up), in PO then country order. po3 = last 3 digits of the PO.
 */
export function weekLines(rows, styleName, colorCode) {
  const out = {};
  for (const r of rows) {
    if (r.styleName !== styleName || r.colorCode !== colorCode) continue;
    const w = weekOf(r.ihod);
    if (!w) continue;
    const list = (out[w] ??= []);
    const country = r.country ?? '';
    const hit = list.find((x) => x.po === r.poNo && x.country === country);
    if (hit) hit.qty += Number(r.qty) || 0;
    else list.push({ po: r.poNo, po3: String(r.poNo ?? '').slice(-3), country, qty: Number(r.qty) || 0 });
  }
  for (const list of Object.values(out)) list.sort((a, b) => String(a.po).localeCompare(String(b.po)) || a.country.localeCompare(b.country));
  return out;
}

/**
 * fabricsForColor(fabricRows, styleName, code) → the fabrics and trims booked for one style + colour, for the hover on the
 * colour name of the sewing table (owner, 7 Dec 2026), trims after the fabrics. Same numbers as the Fabric page: required = total required, balance = still to get.
 * @param {object[]} fabricRows from buildFabricRows(order).rows
 */
export const fabricsForColor = (fabricRows, styleName, code) => fabricRows
  .filter((r) => r.styleName === styleName && r.group === code)
  .map((r) => ({ description: r.description, unit: r.unit ?? '', required: r.totalReq, received: r.received, balance: r.balance, isTrim: isTrim(r.unit) }))
  .sort((a, b) => Number(a.isTrim) - Number(b.isTrim));   // fabrics first, then trims (owner, 7 Dec 2026: show the trims too)
