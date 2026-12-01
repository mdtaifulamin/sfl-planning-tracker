// shipmentRisk.js — is a buyer-plan shipment line at risk of missing its Proposed IHOD, as of a given day?
// At risk when: (a) fabric for a style+color of the line is still open, (b) that fabric is late (expected delivery after
// the fabric deadline, or still open once the deadline has passed), or (c) cut qty is behind order qty (within 14 days of
// the Proposed IHOD and short by more than the style's cutting allowance).
// Fabric deadline = Proposed IHOD (else Actual IHOD) minus 10 days, 15 for Jacket/Trouser. Received fabric covers the
// earliest shipment line first (same fill order as cutting). "As of" ignores receipts and cutting days after that day.
// Depends on: views, shipLines, allocate, fabricCalc, leadDays, shipmentWeeks. Used by: Shipments page.

import { buildFabricRows, buildShipmentRows } from './views.js';
import { shipLinesForColor } from './shipLines.js';
import { fillOrder } from './allocate.js';
import { requiredForShipment } from './fabricCalc.js';
import { leadDaysFor } from './leadDays.js';
import { weekBasisDate } from './shipmentWeeks.js';

const OPEN_LIMIT = 0.5;          // less than this much (kg / m / pcs) still open counts as received
const CUT_WINDOW_DAYS = 14;      // cut qty only matters this close to the Proposed IHOD

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (fromIso, toIso) => Math.round((new Date(`${toIso}T00:00:00Z`) - new Date(`${fromIso}T00:00:00Z`)) / 86400000);
const round = (n) => Math.round(n * 100) / 100;

/** The order as it stood on `asOf`: later fabric receipts and cutting days are dropped. */
function orderAsOf(order, asOf) {
  if (!asOf) return order;
  return {
    ...order,
    styles: order.styles.map((s) => ({
      ...s,
      daily_progress: (s.daily_progress ?? []).filter((p) => p.day <= asOf),
      fabrics: s.fabrics.map((f) => ({ ...f, fabric_receipts: (f.fabric_receipts ?? []).filter((r) => r.posting_date <= asOf) })),
    })),
  };
}

/** Per "PO|item" facts of one order as of one day: open fabrics, cut vs order qty, item type. */
function buildIndex(order, asOf) {
  const o = orderAsOf(order, asOf);
  const index = new Map();
  const at = (poNo, itemNo) => {
    const k = `${poNo}|${itemNo ?? ''}`;
    if (!index.has(k)) index.set(k, { fabrics: [], qty: 0, cut: 0, cutPct: 4, itemType: 'Polo' });
    return index.get(k);
  };
  const lastCountry = o.buyer?.last_country ?? null;
  for (const r of buildFabricRows(o).rows) {
    if (r.group === 'other') continue;
    const style = o.styles.find((s) => s.sap_name === r.styleName);
    const fabric = style.fabrics.find((f) => f.id === r.id);
    let left = Math.max(0, r.received);
    for (const l of fillOrder(shipLinesForColor(style, r.group), lastCountry)) {
      const required = requiredForShipment(l.qty, r.orderQty, r.totalReq);
      const covered = Math.min(required, left);
      left -= covered;
      const e = at(l.poNo, l.itemNo);
      e.itemType = style.item_type ?? 'Polo';
      e.fabrics.push({ material: r.material, description: r.description, unit: r.unit ?? '', color: r.group, balance: Math.max(0, required - covered), expected: fabric.expected_delivery ?? null });
    }
  }
  for (const row of buildShipmentRows(o)) {
    const style = o.styles.find((s) => s.id === row.styleId);
    const e = at(row.poNo, row.itemNo);
    e.qty += row.qty;
    e.cut += row.cut;
    e.cutPct = Number(style.cut_pct ?? 4);
    e.itemType = style.item_type ?? e.itemType;
  }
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
 * @returns {{inApp:boolean, atRisk:boolean, flags:{fabricOpen:boolean,fabricLate:boolean,cutBehind:boolean}, deadline:string|null, details:string[]}}
 */
export function shipmentRisk(line, order, asOf, today) {
  const ihod = weekBasisDate(line, 'proposed');
  const flags = { fabricOpen: false, fabricLate: false, cutBehind: false };
  if (!order) return { inApp: false, atRisk: false, flags, deadline: ihod ? addDays(ihod, -10) : null, details: [] };
  const e = indexFor(order, asOf).get(`${line.poNo}|${line.itemNo}`) ?? indexFor(order, asOf).get(`${line.poNo}|`);
  if (!e) return { inApp: false, atRisk: false, flags, deadline: ihod ? addDays(ihod, -10) : null, details: [] };   // the SO is in the app but this PO is not
  const deadline = ihod ? addDays(ihod, -leadDaysFor(e.itemType)) : null;
  const details = [];
  for (const f of e.fabrics.filter((x) => x.balance > OPEN_LIMIT)) {
    flags.fabricOpen = true;
    const late = deadline && ((f.expected && f.expected > deadline) || today > deadline);
    if (late) flags.fabricLate = true;
    details.push(`${f.description || f.material}: ${round(f.balance)} ${f.unit} open${late ? (f.expected && f.expected > deadline ? `, due ${f.expected} after the ${deadline} deadline` : `, deadline ${deadline} passed`) : ''}`);
  }
  if (ihod && e.qty > 0) {
    const short = e.qty - e.cut;
    if (short > (e.qty * e.cutPct) / 100 && daysBetween(today, ihod) <= CUT_WINDOW_DAYS) {
      flags.cutBehind = true;
      details.push(`Cut ${round(e.cut)} of ${round(e.qty)} pcs, ${daysBetween(today, ihod)} days to the Proposed IHOD`);
    }
  }
  return { inApp: true, atRisk: flags.fabricOpen || flags.fabricLate || flags.cutBehind, flags, deadline, details };
}
