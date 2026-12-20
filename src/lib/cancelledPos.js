// cancelledPos.js — POs that were cancelled by the buyer and taken off a sales order (owner, 20 Dec 2026).
// A cancelled PO is remembered per SO, so importing the SAP files again (which may still list it) does not bring it back.
// Depends on: nothing. Used by: both db stores (saveImport), pages/editData.js, pages/importWizard.js, pages/updateSo.js.

const norm = (v) => String(v ?? '').trim();

/** the set of cancelled PO numbers from the rows of the cancelled_pos table */
export function cancelledSet(rows) {
  return new Set((rows ?? []).map((r) => norm(r.po_no)).filter(Boolean));
}

/** one summary row per PO of an order (from its SAP lines and PO-PDF data): qty, line count, styles, and whether a PDF is saved */
export function poSummary(order) {
  const byPo = new Map();
  const get = (poNo) => {
    if (!byPo.has(poNo)) byPo.set(poNo, { poNo, qty: 0, lines: 0, styles: new Set(), pdf: false });
    return byPo.get(poNo);
  };
  for (const st of order?.styles ?? []) {
    for (const l of st.sap_lines ?? []) {
      const po = norm(l.po_no);
      if (!po) continue;
      const r = get(po);
      r.qty += Number(l.qty) || 0; r.lines += 1; r.styles.add(st.sap_name);
    }
    for (const p of st.pos ?? []) {
      const po = norm(p.po_no);
      if (!po) continue;
      const r = get(po);
      r.pdf = true; r.styles.add(st.sap_name);
    }
  }
  return [...byPo.values()].map((r) => ({ ...r, styles: [...r.styles] })).sort((a, b) => a.poNo.localeCompare(b.poNo));
}

/** lines of an import without the cancelled POs */
export function withoutCancelled(lines, cancelled) {
  return (lines ?? []).filter((l) => !cancelled.has(norm(l.po_no)));
}

/**
 * Takes the lines of cancelled POs out of an import group (the result of groupImport), in place.
 * @returns {{poNo: string, lines: number}[]} what was skipped, one entry per PO
 */
export function skipCancelled(group, cancelled) {
  const skipped = new Map();
  if (!cancelled?.size) return [];
  for (const st of group?.styles ?? []) {
    const keep = [];
    for (const l of st.lines ?? []) {
      const po = norm(l.po_no);
      if (cancelled.has(po)) skipped.set(po, (skipped.get(po) ?? 0) + 1); else keep.push(l);
    }
    st.lines = keep;
  }
  return [...skipped].map(([poNo, lines]) => ({ poNo, lines }));
}
