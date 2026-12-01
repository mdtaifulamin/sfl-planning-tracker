// shipmentDiff.js — what the buyer changed between two uploads of the plan file ("Moved by buyer").
// Lines are matched by PO + item + seq. Reports changed Proposed/Actual IHOD, Ex-factory date and order qty,
// lines that are new ("added") and lines that vanished ("removed"). The first upload reports nothing.
// Depends on: nothing. Used by: data layer (saveBuyerPlan).

const FIELDS = ['proposedIhod', 'actualIhod', 'exfactoryDate', 'orderQty'];
const key = (l) => `${l.poNo}|${l.itemNo}|${l.seq}`;
const show = (v) => (v === null || v === undefined ? '' : String(v));

/** @param {object[]} prevLines @param {object[]} newLines @returns {{poNo:string,itemNo:string,seq:number,field:string,oldValue:string,newValue:string}[]} */
export function diffPlans(prevLines, newLines) {
  if (!prevLines.length) return [];
  const prev = new Map(prevLines.map((l) => [key(l), l]));
  const next = new Map(newLines.map((l) => [key(l), l]));
  const out = [];
  for (const [k, n] of next) {
    const p = prev.get(k);
    const base = { poNo: n.poNo, itemNo: n.itemNo, seq: n.seq };
    if (!p) { out.push({ ...base, field: 'added', oldValue: '', newValue: '' }); continue; }
    for (const f of FIELDS) if (show(p[f]) !== show(n[f])) out.push({ ...base, field: f, oldValue: show(p[f]), newValue: show(n[f]) });
  }
  for (const [k, p] of prev) if (!next.has(k)) out.push({ poNo: p.poNo, itemNo: p.itemNo, seq: p.seq, field: 'removed', oldValue: '', newValue: '' });
  return out;
}
