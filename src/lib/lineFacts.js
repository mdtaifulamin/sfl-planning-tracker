// lineFacts.js — the fabric and cutting facts of every shipment line (PO + item) of one order, as of a day.
// Fabric: for each fabric linked to a color, the part each shipment line of that color needs (fabricQty), how much of the
// received fabric covers it (received: earliest line first, the fill order) and the color's cut qty for that line.
// Cut: order qty, cut qty and cutting allowance per PO item. "As of" ignores receipts and cutting days after that day.
// Shared by the risk rules and the week sheet so both always show the same numbers.
// Depends on: views, shipLines, allocate, fabricCalc. Used by: shipmentRisk, shipmentSheet.

import { buildFabricRows, buildShipmentRows } from './views.js';
import { shipLinesForColor } from './shipLines.js';
import { fillOrder } from './allocate.js';
import { fabricNeed } from './fabricCalc.js';
import { sapConsFor } from './sapBom.js';

/** @param {string|null} unit @returns {boolean} true for trims counted in pieces (Pc, Pcs, piece) */
export { isTrim } from './units.js';
import { isTrim } from './units.js';

/** The order as it stood on `asOf`: later fabric receipts and cutting days are dropped. */
export function orderAsOf(order, asOf) {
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

/**
 * @param {object} order from db.getOrder @param {string|null} asOf
 * @returns {Map<string, Array<{fabricId:string,material:string,description:string,unit:string,isTrim:boolean,color:string,colorQty:number,fabricQty:number,received:number,cutQty:number,expected:string|null,itemType:string}>>}
 *   key "PO|item"; app values, before any correction
 */
export function lineFabricFacts(order, asOf) {
  const o = orderAsOf(order, asOf);
  const lastCountry = o.buyer?.last_country ?? null;
  // one ship line = PO + item, or PO + SAP delivery date when the PO has no PDF (itemNo null): the IHOD is part of the key, else the
  // date lines of one PO overwrite each other's cut (review C3, 13 Dec 2026)
  const lineId = (styleId, l, color) => `${styleId}|${l.poNo}|${l.itemNo ?? ''}|${l.itemNo ? '' : l.ihod ?? ''}|${color}`;
  const cutOf = new Map(buildShipmentRows(o).map((r) => [lineId(r.styleId, r, r.colorCode), r.cut]));
  const out = new Map();
  for (const r of buildFabricRows(o).rows) {
    if (r.group === 'other') continue;
    const style = o.styles.find((s) => s.sap_name === r.styleName);
    const fabric = style.fabrics.find((f) => f.id === r.id);
    // same rule as the Fabric screen (owner, 5 Dec 2026): a line needs its share of (required + excess), or SAP consumption x qty / 12;
    // leftover already in stock and received fabric cover the lines in fill order. "Received" on the sheet = what covers the line.
    const stock = Number(r.leftover || 0) * r.share;
    let left = Math.max(0, r.received + stock);
    const sapCons = sapConsFor(style, r.material);   // SAP consumption (BOM) per dozen, when uploaded
    for (const l of fillOrder(shipLinesForColor(style, r.group), lastCountry)) {
      const need = fabricNeed(l.qty, sapCons, r.orderQty, r.totalReq + stock);   // SAP or booking: the bigger (owner, 6 Dec 2026)
      const fabricQty = need.qty;
      const covered = Math.min(fabricQty, left);
      left -= covered;
      const k = `${l.poNo}|${l.itemNo ?? ''}`;
      if (!out.has(k)) out.set(k, []);
      out.get(k).push({ fabricId: r.id, material: r.material, description: r.description, unit: r.unit ?? '', isTrim: isTrim(r.unit), color: r.group, role: r.role ?? '',
        colorQty: l.qty, fabricQty, received: covered, cutQty: cutOf.get(lineId(style.id, l, r.group)) ?? 0,
        expected: fabric.expected_delivery ?? null, expectedFrom: fabric.expected_from ?? null, itemType: style.item_type ?? 'Polo', sapCons, bookingCons: r.bookingCons ?? null, consUsed: need.used });
    }
  }
  return out;
}

/**
 * @param {object} order from db.getOrder @param {string|null} asOf
 * @returns {Map<string, {qty:number,cut:number,cutPct:number,itemType:string}>} key "PO|item"
 */
export function lineCutFacts(order, asOf) {
  const o = orderAsOf(order, asOf);
  const out = new Map();
  for (const row of buildShipmentRows(o)) {
    const style = o.styles.find((s) => s.id === row.styleId);
    const k = `${row.poNo}|${row.itemNo ?? ''}`;
    if (!out.has(k)) out.set(k, { qty: 0, cut: 0, cutPct: 4, itemType: 'Polo' });
    const e = out.get(k);
    e.qty += row.qty;
    e.cut += row.cut;
    e.cutPct = Number(style.cut_pct ?? 4);
    e.itemType = style.item_type ?? 'Polo';
  }
  return out;
}

/**
 * Puts the planner's typed values on the facts of ONE shipment line (PO + item + seq): the cutting status, and a correction
 * (fabricQty / received / cutQty) replacing the app's value. A correction of 0 counts. A fabric shared by several colors is
 * corrected on its first color row only. `corrected` keeps the app's own value so the screen can show it.
 * @param {Array} facts from lineFabricFacts for this line's PO|item
 * @param {{fabrics?: Array}|null|undefined} notes from db.getShipmentNotes
 * @param {{poNo:string,itemNo:string,seq:number}} line
 * @returns {Array} facts + `cuttingStatus` and `corrected: {field, appValue, reason} | null`
 */
export function applyOverrides(facts, notes, line) {
  const mine = new Map((notes?.fabrics ?? []).filter((n) => n.poNo === line.poNo && n.itemNo === line.itemNo && n.seq === line.seq).map((n) => [n.fabricId, n]));
  const used = new Set();
  return facts.map((f) => {
    const n = mine.get(f.fabricId);
    const out = { ...f, cuttingStatus: n?.cuttingStatus ?? '', corrected: null, balanceAdjust: Number(n?.balanceAdjust) || 0 };
    if (n?.overrideField && n.overrideValue !== null && n.overrideValue !== undefined && !used.has(f.fabricId)) {
      used.add(f.fabricId);
      out.corrected = { field: n.overrideField, appValue: f[n.overrideField], reason: n.reason ?? '' };
      out[n.overrideField] = n.overrideValue;
    }
    return out;
  });
}
