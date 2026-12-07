// shipLines.js — the shipment lines of one style + order color, PDF first:
// a PO with a saved PDF gives one line per PO item from the PDF colors linked to this color (with corrections);
// a PO without a PDF (or with no PDF color linked to this color yet) gives one line per SAP delivery date, marked fromSap.
// A PDF colour with exactly the SAP colour code counts as linked when that PO has no links of its own yet (a PO added later).
// Never both for the same PO. Depends on: nothing. Used by: views (fabric, shipment), allocation.

/** @typedef {{poNo:string, itemNo:string|null, poItemId:string|null, country:string|null, ihod:string|null, qty:number, priority:number|null, fromSap:boolean}} ShipLine */

/** @param {object} style a style from db.getOrder @param {string} sapCode @returns {ShipLine[]} */
export function shipLinesForColor(style, sapCode) {
  const poLinks = (style.color_links ?? []).filter((l) => l.target_kind === 'po');
  const linked = new Set(poLinks.filter((l) => l.sap_color_code === sapCode).map((l) => l.target_ref));
  const pdfPos = new Map(style.pos.filter((p) => p.po_items.length).map((p) => [p.po_no, p]));
  // a PO whose PDF came after the colours were linked has no links of its own: its PDF colours with exactly the SAP code count
  // (the same rule the Colors page uses when it links automatically), so the new PO is not left out (7 Dec 2026)
  const hasOwnLinks = new Set(poLinks.map((l) => String(l.target_ref).split('|')[0]));
  for (const [poNo, p] of pdfPos) {
    if (hasOwnLinks.has(poNo)) continue;
    if (p.po_items.some((it) => it.po_item_qty.some((q) => q.color_code === sapCode))) linked.add(`${poNo}|${sapCode}`);
  }
  const lines = [];
  const poNos = [...new Set([...style.sap_lines.map((l) => l.po_no), ...pdfPos.keys()])].sort();
  for (const poNo of poNos) {
    const p = pdfPos.get(poNo);
    const fromPdf = p && [...linked].some((ref) => ref.startsWith(`${poNo}|`));
    if (fromPdf) {
      for (const it of [...p.po_items].sort((a, b) => a.item_no.localeCompare(b.item_no))) {
        const qty = it.po_item_qty.filter((q) => linked.has(`${poNo}|${q.color_code}`)).reduce((t, q) => t + Number(q.qty), 0);
        if (qty) lines.push({ poNo, itemNo: it.item_no, poItemId: it.id, country: it.country, ihod: it.ihod, qty, priority: it.priority ?? null, fromSap: false });
      }
    } else {
      const byDate = new Map();
      for (const l of style.sap_lines) {
        if (l.po_no !== poNo || l.color_code !== sapCode) continue;
        byDate.set(l.delivery_date, (byDate.get(l.delivery_date) ?? 0) + Number(l.qty));
      }
      for (const [ihod, qty] of [...byDate.entries()].sort()) {
        if (qty) lines.push({ poNo, itemNo: null, poItemId: null, country: null, ihod, qty, priority: null, fromSap: true });
      }
    }
  }
  return lines;
}
