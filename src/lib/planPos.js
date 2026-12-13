// planPos.js — the buyer plan's lines grouped per PO (for the Delete POs window on the Shipments file).
// Depends on: nothing. Used by: pages/deletePosDialog.js.

/** one row per PO of the buyer plan: its SO, styles, destinations, earliest Proposed IHOD, pcs and number of lines */
export function poList(lines) {
  const by = new Map();
  for (const l of lines) {
    const p = by.get(l.poNo) ?? by.set(l.poNo, { poNo: l.poNo, soNos: new Set(), styles: new Set(), dests: new Set(), ihod: null, qty: 0, lines: 0 }).get(l.poNo);
    if (l.soNo) p.soNos.add(l.soNo);
    if (l.styleName) p.styles.add(l.styleName);
    if (l.destination) p.dests.add(l.destination);
    if (l.proposedIhod && (!p.ihod || l.proposedIhod < p.ihod)) p.ihod = l.proposedIhod;
    p.qty += Number(l.orderQty) || 0; p.lines++;
  }
  return [...by.values()].map((p) => ({ ...p, soNos: [...p.soNos].join(', '), styles: [...p.styles].join(', '), dests: [...p.dests].join(', ') }))
    .sort((a, b) => (a.ihod ?? '9').localeCompare(b.ihod ?? '9') || String(a.poNo).localeCompare(String(b.poNo)));
}


/** PO numbers (10 digits, as Hugo Boss uses) found anywhere in pasted text: those in the plan (`known`) and those that are not */
export function posInText(text, known) {
  const have = new Set(known.map(String));
  const seen = [...new Set(String(text).match(/\b\d{10}\b/g) ?? [])];
  return { found: seen.filter((p) => have.has(p)), unknown: seen.filter((p) => !have.has(p)) };
}
