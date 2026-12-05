// weekFabricSummary.js — the summary above the Shipments week sheet: for the week (or month) shown, how much main fabric and
// how many collars, cuffs, necks, plackets … are still to receive. Pure; works on buildWeekSheet's output (one row per fabric per style).
// Balance still to receive = the sum of max(0, Fabric QTY − Received) per row, so an over-received fabric never hides another one's shortage.
// Depends on: fabricPart. Used by: pages/shipments.js.
import { fabricPart } from './fabricPart.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const ORDER = ['main', 'Collar', 'Cuff', 'Neck', 'Placket', 'Bottom', 'other'];
export const RIB_PARTS = ['Collar', 'Neck'];   // collar + neck are counted together (owner, 5 Dec 2026); cuff has its own card
const LABEL = { main: 'Main fabric', other: 'Other trims' };

/** @returns {{groups:{key,label,unit,required,received,balance,openRows,openStyles}[], ribs:{required,received,balance}, topFabric:object[], topFabricOther:object[], topTrims:object[]}} (each {soNo,styleName,description,part,unit,balance}) */
export function weekFabricSummary(sheet, { topN = 6 } = {}) {
  const groups = new Map(), open = [];
  const OPEN = 0.5;   // under half a unit still to get counts as nothing (same limit as the sheet's red Deli. Bal)
  for (const b of sheet.blocks ?? []) {
    for (const r of b.fabrics ?? []) {
      const part = fabricPart(r.description);
      const key = part || (r.isTrim ? 'other' : 'main');
      const unit = (r.unit || '').toUpperCase();
      const gk = `${key}|${unit}`;   // one group per part AND unit: kg, yd, pieces … are never added together
      if (!groups.has(gk)) groups.set(gk, { key, label: LABEL[key] ?? part, unit, required: 0, received: 0, balance: 0, openRows: 0, styles: new Set() });
      const g = groups.get(gk);
      let bal = Math.max(0, (r.fabricQty ?? 0) - (r.received ?? 0) - (r.adjust ?? 0));   // a typed balance adjustment counts
      if (bal < OPEN) bal = 0;
      g.required += r.fabricQty ?? 0; g.received += r.received ?? 0; g.balance += bal;
      if (bal > 0) { g.openRows++; g.styles.add(`${b.soNo}|${b.styleName}`); open.push({ key, soNo: b.soNo, styleName: b.styleName, description: r.description || r.material, part, unit: r.unit ?? '', balance: r3(bal) }); }
    }
  }
  // main fabric in kg first, then other main-fabric units (yd, m …), then the parts; inside a part the unit with most to get first
  const rank = (g) => ORDER.indexOf(g.key) * 10 + (g.key === 'main' && g.unit === 'KG' ? 0 : 1);
  const list = [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.balance - a.balance).map((g) => ({
    key: g.key, label: g.label, unit: g.unit, required: r3(g.required), received: r3(g.received), balance: r3(g.balance), openRows: g.openRows, openStyles: g.styles.size }));
  // collar + cuff + neck combined: pieces only
  const ribs = list.filter((g) => RIB_PARTS.includes(g.key) && (g.unit === 'PC' || !g.unit)).reduce((t, g) => ({ required: r3(t.required + g.required), received: r3(t.received + g.received), balance: r3(t.balance + g.balance) }), { required: 0, received: 0, balance: 0 });
  // biggest shortages first, never mixing units: main fabric in kg, main fabric in other units, trims
  const big = (rows) => rows.sort((a, b) => b.balance - a.balance).slice(0, topN);
  const isKg = (o) => (o.unit || '').toUpperCase() === 'KG';
  return { groups: list, ribs, topFabric: big(open.filter((o) => o.key === 'main' && isKg(o))), topFabricOther: big(open.filter((o) => o.key === 'main' && !isKg(o))), topTrims: big(open.filter((o) => o.key !== 'main')) };
}
