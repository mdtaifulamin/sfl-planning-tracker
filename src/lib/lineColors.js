// lineColors.js — colour-wise qty of one shipment line (PO + item), for the hover on the Destination cell of the Shipments sheet
// (owner, 7 Dec 2026). From the PO PDF when the app has it (that item only, sizes added up); otherwise from SAP for the whole PO (marked fromSap).
// Depends on: nothing. Used by: shipmentSheet.

/** @param {object|null} style from db.getOrder @param {string} poNo @param {string|null} itemNo
 *  @returns {{fromSap:boolean, colors:{code:string, name:string, qty:number}[]}} */
export function lineColors(style, poNo, itemNo) {
  const add = (m, code, name, qty) => { const c = m.get(code) ?? { code, name, qty: 0 }; c.qty += Number(qty) || 0; m.set(code, c); };
  const done = (m, fromSap) => ({ fromSap, colors: [...m.values()].filter((c) => c.qty).sort((a, b) => String(a.code).localeCompare(String(b.code))) });
  if (!style) return { fromSap: false, colors: [] };
  const item = (style.pos ?? []).find((p) => p.po_no === poNo)?.po_items?.find((it) => it.item_no === itemNo);
  if (item) {
    const m = new Map();
    for (const q of item.po_item_qty ?? []) add(m, q.color_code, q.color_desc ?? '', q.qty);
    return done(m, false);
  }
  const m = new Map();
  for (const l of style.sap_lines ?? []) if (l.po_no === poNo) add(m, l.color_code, String(l.color_label ?? '').replace(new RegExp(`^${l.color_code}\\s*-?\\s*`), ''), l.qty);
  return done(m, true);
}
