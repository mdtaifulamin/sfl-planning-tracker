// missingPos.js — POs in the buyer's shipment file that are not (fully) in the app yet, grouped per SO and reason, earliest ship first:
//   'so'  the whole SO is not imported            → Import SO
//   'po'  the SO is in, but this PO is not in it   → Update the SO from SAP
//   'pdf' the PO is in SAP, but its PDF is missing → Upload PO PDFs
//   'wrong' the file's SO number is wrong: the PO belongs to another SO in the app (matched by lib/soFix) → tell the finishing team
// Depends on: shipmentWeeks (ship date of a line). Used by: pages/shipments.js (Missing POs window), pages/today.js (card).
import { weekBasisDate } from './shipmentWeeks.js';

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const REASONS = { so: 'SO not imported', po: 'PO not in SO', pdf: 'PO PDF missing', wrong: 'Wrong SO in file' };

/**
 * @param {object[]} lines buyer plan lines @param {Map<string, object>} orders SOs in the app (db.getOrder)
 * @param {{today: string, unread?: string[], keep?: (line: object) => boolean, basis?: string}} opt
 *   unread: SOs the database could not send (not called "not imported"); keep: e.g. only one week
 */
export function missingPos(lines, orders, { today, unread = [], keep = () => true, basis = 'proposed' }) {
  const skip = new Set(unread);
  const soon = addDays(today, 14);
  const groups = new Map();
  for (const l of lines) {
    if (!l.soNo || !l.poNo || skip.has(l.soNo) || !keep(l)) continue;
    const o = orders.get(l.soNo);
    let reason;
    if (l.fileSoNo) reason = 'wrong';
    else if (!o) reason = 'so';
    else {
      const styles = o.styles ?? [];
      if (styles.some((s) => s.pos?.some((p) => p.po_no === l.poNo))) continue;          // PDF uploaded: fine
      reason = styles.some((s) => s.sap_lines?.some((x) => x.po_no === l.poNo)) ? 'pdf' : 'po';
    }
    const k = `${l.soNo}|${reason}|${l.fileSoNo ?? ''}`;
    const g = groups.get(k) ?? { soNo: l.soNo, reason, fileSoNo: l.fileSoNo ?? null, pos: new Map() };
    const date = weekBasisDate(l, basis) ?? null;
    const p = g.pos.get(l.poNo) ?? { poNo: l.poNo, qty: 0, firstDate: null, styles: new Set() };
    p.qty += Number(l.orderQty) || 0;
    if (date && (!p.firstDate || date < p.firstDate)) p.firstDate = date;
    if (l.styleName) p.styles.add(l.styleName);
    g.pos.set(l.poNo, p); groups.set(k, g);
  }
  const ORDER = { wrong: 0, so: 1, po: 2, pdf: 3 };
  const out = [...groups.values()].map((g) => {
    const pos = [...g.pos.values()].map((p) => ({ ...p, styles: [...p.styles].sort() })).sort((a, b) => (a.firstDate ?? '9999').localeCompare(b.firstDate ?? '9999') || a.poNo.localeCompare(b.poNo));
    const firstDate = pos.map((p) => p.firstDate).filter(Boolean).sort()[0] ?? null;
    return { soNo: g.soNo, reason: g.reason, fileSoNo: g.fileSoNo, pos, qty: pos.reduce((t, p) => t + p.qty, 0), firstDate, urgent: !!firstDate && firstDate <= soon,
      styles: [...new Set(pos.flatMap((p) => p.styles))].sort() };
  }).sort((a, b) => (a.firstDate ?? '9999').localeCompare(b.firstDate ?? '9999') || ORDER[a.reason] - ORDER[b.reason] || a.soNo.localeCompare(b.soNo));
  const counts = { so: 0, po: 0, pdf: 0, wrong: 0, pos: 0, pcs: 0 };
  for (const g of out) { counts[g.reason] += 1; counts.pos += g.pos.length; counts.pcs += g.qty; }
  return { groups: out, counts };
}
