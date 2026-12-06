// newInPlan.js — the "New in buyer file" report: POs that are new in the buyer's shipment file (not in the previous upload), or that
// the buyer moved into another shipment week, when it happened (upload date), and the fabric each needs (fabrication, need, covered,
// balance; trims left out). Built from the changes saved at every upload (diffPlans) and the same fabric rule as the Shipments file.
// Depends on: shipmentWeeks. Used by: pages/newDialog.js.
import { weekOf } from './shipmentWeeks.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const key = (x) => `${x.poNo}|${x.itemNo}|${x.seq}`;
const t = (iso) => Date.parse(iso);   // the database writes +00:00, the browser Z: compare as times, not text

/**
 * @param {{lines: object[], changes: object[], since: string|null, weekStart: number, fabricFor: (line) => object[]|null}} p
 *   changes carry uploadedAt and fileName; fabricFor gives the line's fabric facts (lineFabricFacts) or null when it is not in the app
 * @returns {{type:'new'|'moved', at:string, fileName:string, week:string, fromWeek?:string, line:object, fabrics:object[]|null}[]}
 */
export function newInPlan({ lines, changes, since, weekStart, fabricFor }) {
  const byKey = new Map(lines.map((l) => [key(l), l]));
  const found = new Map();
  for (const c of changes) {
    if (since && t(c.uploadedAt) < t(since)) continue;
    const l = byKey.get(key(c));
    if (!l) continue;                                   // no longer in the buyer file
    let ev = null;
    if (c.field === 'added') ev = { type: 'new' };
    else if (c.field === 'proposedIhod' && c.oldValue && c.newValue && weekOf(c.oldValue, weekStart) !== weekOf(c.newValue, weekStart)) ev = { type: 'moved', fromWeek: weekOf(c.oldValue, weekStart) };
    if (!ev) continue;
    const prev = found.get(key(c));
    // one row per line: "new" wins over a later move; among moves the latest counts
    if (prev && (prev.type === 'new' || (ev.type === 'moved' && t(prev.at) > t(c.uploadedAt)))) continue;
    found.set(key(c), { ...ev, at: c.uploadedAt, fileName: c.fileName ?? '', line: l });
  }
  const out = [...found.values()].map((e) => {
    const facts = fabricFor(e.line);
    const fabrics = facts == null ? null : facts.filter((f) => !f.isTrim).map((f) => ({
      description: f.description, color: f.color, unit: f.unit, consPerDz: f.colorQty ? r3((f.fabricQty / f.colorQty) * 12) : null,
      need: r3(f.fabricQty), covered: r3(f.received), balance: r3(f.fabricQty - f.received) }));
    return { ...e, week: weekOf(e.line.proposedIhod, weekStart), fabrics };
  });
  return out.sort((a, b) => (a.week ?? '9999').localeCompare(b.week ?? '9999') || a.line.soNo.localeCompare(b.line.soNo)
    || (a.line.styleName ?? '').localeCompare(b.line.styleName ?? '') || key(a.line).localeCompare(key(b.line)));
}

/** per ship week: POs, pcs, lines not in the app, fabric need and balance per unit */
export function weekSummary(rows) {
  const weeks = new Map();
  for (const r of rows) {
    const w = weeks.get(r.week) ?? { week: r.week, pos: 0, pcs: 0, notInApp: 0, units: new Map() };
    w.pos += 1; w.pcs += Number(r.line.orderQty) || 0;
    if (r.fabrics == null) w.notInApp += 1;
    for (const f of r.fabrics ?? []) { const u = w.units.get(f.unit) ?? { unit: f.unit, need: 0, balance: 0 }; u.need += f.need; u.balance += f.balance; w.units.set(f.unit, u); }
    weeks.set(r.week, w);
  }
  return [...weeks.values()].map((w) => ({ ...w, units: [...w.units.values()].map((u) => ({ unit: u.unit, need: r3(u.need), balance: r3(u.balance) })) }));
}
