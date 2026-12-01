// planRows.js — converts a buyer-plan line (camelCase, as parseBuyerPlan makes it) to a database row and back,
// so the demo store and the Supabase store save exactly the same fields.
// Depends on: nothing. Used by: dbDemo, dbSupabase.

/** @param {object} l PlanLine @param {string} uploadId */
export function lineToRow(l, uploadId) {
  return {
    po_no: l.poNo, item_no: l.itemNo, seq: l.seq, so_no: l.soNo, season: l.season, style_no: l.styleNo, style_name: l.styleName,
    destination: l.destination, order_qty: l.orderQty, actual_ihod: l.actualIhod, proposed_ihod: l.proposedIhod, exfactory_date: l.exfactoryDate,
    tr_sho_no: l.trShoNo, buyer_remarks: l.buyerRemarks, buyer_comments: l.buyerComments, last_upload_id: uploadId, removed_at: null,
  };
}

/** @param {object} r database row @returns {object} PlanLine */
export function rowToLine(r) {
  return {
    seq: r.seq, soNo: r.so_no ?? '', poNo: r.po_no, itemNo: r.item_no, season: r.season ?? '', styleNo: r.style_no ?? '', styleName: r.style_name ?? '',
    destination: r.destination ?? '', orderQty: Number(r.order_qty ?? 0), actualIhod: r.actual_ihod ?? null, proposedIhod: r.proposed_ihod ?? null,
    exfactoryDate: r.exfactory_date ?? null, trShoNo: r.tr_sho_no ?? '', buyerRemarks: r.buyer_remarks ?? '', buyerComments: r.buyer_comments ?? '',
  };
}

/** Stable order for lists: PO, item, seq. */
export const byKey = (a, b) => `${a.poNo}|${a.itemNo}|${String(a.seq).padStart(4, '0')}`.localeCompare(`${b.poNo}|${b.itemNo}|${String(b.seq).padStart(4, '0')}`);

/** @param {{field:string,old_value?:string,new_value?:string}} c database change row @returns camelCase change */
export const rowToChange = (c) => ({ poNo: c.po_no, itemNo: c.item_no, seq: c.seq, field: c.field, oldValue: c.old_value ?? '', newValue: c.new_value ?? '' });
