// planRows.js — converts a buyer-plan line (camelCase, as parseBuyerPlan makes it) to a database row and back,
// so the demo store and the Supabase store save exactly the same fields. Also the typed week-sheet notes (line notes, fabric notes).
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

// ───────── typed week-sheet notes ─────────
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** database row -> LineNote */
export const noteRowToLine = (r) => ({ poNo: r.po_no, itemNo: r.item_no, seq: r.seq, scanQty: num(r.scan_qty), shortQty: num(r.short_qty), tr: r.tr ?? '', lineNumber: r.line_number ?? '', remarks: r.remarks ?? '', styleOk: r.style_ok === true });

/** database row -> FabricNote */
export const noteRowToFabric = (r) => ({ poNo: r.po_no, itemNo: r.item_no, seq: r.seq, fabricId: r.fabric_id, cuttingStatus: r.cutting_status ?? '', overrideField: r.override_field ?? null, overrideValue: num(r.override_value), reason: r.reason ?? '', balanceAdjust: num(r.balance_adjust) });

/** The given camelCase fields of a line note as database columns (only the fields that were given). */
export function lineNoteValuesToRow(v) {
  const m = { scanQty: 'scan_qty', shortQty: 'short_qty', tr: 'tr', lineNumber: 'line_number', remarks: 'remarks' };
  const out = {};
  for (const [k, col] of Object.entries(m)) if (k in v) out[col] = k === 'scanQty' || k === 'shortQty' ? num(v[k]) : v[k];
  if ('styleOk' in v) out.style_ok = v.styleOk ? true : null;   // the style's "all OK" toggle, kept on each of its lines in the period
  return out;
}

/** The given camelCase fields of a fabric note as database columns; `overrideField: null` also clears value and reason. */
export function fabricNoteValuesToRow(v) {
  const out = {};
  if ('cuttingStatus' in v) out.cutting_status = v.cuttingStatus;
  if ('balanceAdjust' in v) out.balance_adjust = num(v.balanceAdjust) || null;   // 0 = no adjustment
  if ('overrideField' in v) {
    out.override_field = v.overrideField;
    if (v.overrideField === null) Object.assign(out, { override_value: null, reason: null });
  }
  if (v.overrideField !== null) {
    if ('overrideValue' in v) out.override_value = num(v.overrideValue);
    if ('reason' in v) out.reason = v.reason;
  }
  return out;
}

/** true when a fabric note row holds nothing (no cutting status, no correction, no balance adjustment) and can be deleted */
export const fabricRowIsEmpty = (r) => !r.cutting_status && !r.override_field && !Number(r.balance_adjust);

// ───────── shipped file + forecast ─────────
/** shipped-file row (camelCase, from parseShippedRows) -> database row */
export const shippedRowToDb = (r, uploadId) => ({ upload_id: uploadId, ship_date: r.shipDate, po_no: r.poNo || null, so_no: r.soNo || null, file_style: r.fileStyle || null, shipped_qty: r.shipped, excess_qty: r.excess, short_qty: r.short });

/** database row -> shipped-file row */
export const shippedRowFromDb = (d) => ({ shipDate: String(d.ship_date).slice(0, 10), poNo: d.po_no ?? '', soNo: d.so_no ?? '', fileStyle: d.file_style ?? '', shipped: Number(d.shipped_qty ?? 0), excess: Number(d.excess_qty ?? 0), short: Number(d.short_qty ?? 0) });

/** upload log row -> camelCase */
export const uploadFromDb = (u) => ({ id: u.id, fileName: u.file_name, dateFrom: u.date_from ?? null, dateTo: u.date_to ?? null, rowCount: u.row_count ?? 0, uploadedAt: u.uploaded_at });

/** correction row -> {shippedQty, excessQty, shortQty, reason}; a null field keeps the file's number */
export const correctionFromDb = (c) => ({ shippedQty: num(c.shipped_qty), excessQty: num(c.excess_qty), shortQty: num(c.short_qty), reason: c.reason ?? '' });
export const correctionToDb = (poNo, v) => ({ po_no: poNo, shipped_qty: num(v.shippedQty), excess_qty: num(v.excessQty), short_qty: num(v.shortQty), reason: v.reason ?? '' });

/** extra-column row -> camelCase */
export const columnFromDb = (c) => ({ id: c.id, name: c.name, kind: c.kind, formula: c.formula ?? null, position: c.position ?? 0 });
