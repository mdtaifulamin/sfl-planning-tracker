// shipmentRisk.js — is a buyer-plan shipment line at risk of missing its Proposed IHOD, as of a given day?
// At risk when: (a) fabric for a style+color of the line is still open, (b) that fabric is late (expected delivery after
// the fabric deadline, or still open once the deadline has passed), or (c) cut qty is behind order qty (within 14 days of
// the Proposed IHOD and short by more than the style's cutting allowance).
// Fabric deadline = Proposed IHOD (else Actual IHOD) minus 10 days, 15 for Jacket/Trouser. Received fabric covers the
// earliest shipment line first (same fill order as cutting). "As of" ignores receipts and cutting days after that day.
// The fabric and cut numbers come from lineFacts (shared with the week sheet).
// Typed corrections (notes) replace the app's fabric qty / received / cut qty before anything is judged.
// Depends on: lineFacts, leadDays, shipmentWeeks. Used by: Shipments page.

import { lineFabricFacts, lineCutFacts, applyOverrides } from './lineFacts.js';
import { leadDaysFor } from './leadDays.js';
import { weekBasisDate } from './shipmentWeeks.js';

const OPEN_LIMIT = 0.5;          // less than this much (kg / m / pcs) still open counts as received
const CUT_WINDOW_DAYS = 14;      // cut qty only matters this close to the Proposed IHOD

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (fromIso, toIso) => Math.round((new Date(`${toIso}T00:00:00Z`) - new Date(`${fromIso}T00:00:00Z`)) / 86400000);
const round = (n) => Math.round(n * 100) / 100;

/** Per "PO|item" facts of one order as of one day: open fabrics, cut vs order qty, item type. */
function buildIndex(order, asOf) {
  const index = new Map();
  const at = (k) => {
    if (!index.has(k)) index.set(k, { fabrics: [], qty: 0, cut: 0, cutPct: 4, itemType: 'Polo' });
    return index.get(k);
  };
  for (const [k, facts] of lineFabricFacts(order, asOf)) {
    const e = at(k);
    for (const f of facts) {
      e.itemType = f.itemType;
      e.fabrics.push(f);
    }
  }
  for (const [k, c] of lineCutFacts(order, asOf)) Object.assign(at(k), c);
  return index;
}

const cache = new WeakMap();   // order object -> Map(asOf -> index)
function indexFor(order, asOf) {
  let byDay = cache.get(order);
  if (!byDay) cache.set(order, (byDay = new Map()));
  const k = asOf ?? '';
  if (!byDay.has(k)) byDay.set(k, buildIndex(order, asOf));
  return byDay.get(k);
}

/**
 * @param {object} line PlanLine @param {object|null} order from db.getOrder (null when the SO is not in the app)
 * @param {string|null} asOf 'YYYY-MM-DD' or null = latest @param {string} today day the risk is judged on
 * @param {{fabrics?:object[]}} [notes] the planner's typed corrections (db.getShipmentNotes); they replace the app's fabric qty, received or cut qty
 * @param {{name:string, leadDays:number}[]} [items] the item list with lead days (Settings › Item types; default list when not given)
 * @returns {{inApp:boolean, atRisk:boolean, flags:{fabricOpen:boolean,fabricLate:boolean,cutBehind:boolean}, deadline:string|null, details:string[]}}
 */
export function shipmentRisk(line, order, asOf, today, notes, items) {
  const ihod = weekBasisDate(line, 'proposed');
  const flags = { fabricOpen: false, fabricLate: false, cutBehind: false };
  if (!order) return { inApp: false, atRisk: false, flags, deadline: ihod ? addDays(ihod, -10) : null, details: [] };
  const e = indexFor(order, asOf).get(`${line.poNo}|${line.itemNo}`) ?? indexFor(order, asOf).get(`${line.poNo}|`);
  if (!e) return { inApp: false, atRisk: false, flags, deadline: ihod ? addDays(ihod, -10) : null, details: [] };   // the SO is in the app but this PO is not
  const deadline = ihod ? addDays(ihod, -leadDaysFor(e.itemType, items)) : null;
  const details = [];
  const facts = applyOverrides(e.fabrics, notes, line).map((f) => ({ ...f, balance: Math.max(0, f.fabricQty - f.received) }));
  const cut = e.cut + facts.reduce((t, f) => t + (f.corrected?.field === 'cutQty' ? f.cutQty - f.corrected.appValue : 0), 0);
  for (const f of facts.filter((x) => x.balance > OPEN_LIMIT)) {
    flags.fabricOpen = true;
    const late = deadline && ((f.expected && f.expected > deadline) || today > deadline);
    if (late) flags.fabricLate = true;
    details.push(`${f.description || f.material}: ${round(f.balance)} ${f.unit} open${late ? (f.expected && f.expected > deadline ? `, due ${f.expected} after the ${deadline} deadline` : `, deadline ${deadline} passed`) : ''}`);
  }
  if (ihod && e.qty > 0) {
    const short = e.qty - cut;
    if (short > (e.qty * e.cutPct) / 100 && daysBetween(today, ihod) <= CUT_WINDOW_DAYS) {
      flags.cutBehind = true;
      details.push(`Cut ${round(cut)} of ${round(e.qty)} pcs, ${daysBetween(today, ihod)} days to the Proposed IHOD`);
    }
  }
  return { inApp: true, atRisk: flags.fabricOpen || flags.fabricLate || flags.cutBehind, flags, deadline, details };
}
