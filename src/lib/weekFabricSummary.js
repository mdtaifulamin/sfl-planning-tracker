// weekFabricSummary.js — the summary above the Shipments week sheet: for the week (or month) shown, how much main fabric and
// how many collars, cuffs, necks, plackets … are still to receive. Pure; works on buildWeekSheet's output (one row per fabric per style).
// Balance still to receive = the sum of max(0, Fabric QTY − Received) per row, so an over-received fabric never hides another one's shortage.
// Depends on: fabricPart. Used by: pages/shipments.js.
import { fabricPart } from './fabricPart.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const ORDER = ['main', 'Collar', 'Cuff', 'Neck', 'Placket', 'Bottom', 'other'];
export const RIB_PARTS = ['Collar', 'Cuff', 'Neck'];
const LABEL = { main: 'Main fabric', other: 'Other trims' };

/** @returns {{groups:{key,label,unit,required,received,balance,openRows,openStyles}[], ribs:{required,received,balance}, topFabric:object[], topTrims:object[]}} (each {soNo,styleName,description,part,unit,balance}) */
export function weekFabricSummary(sheet, { topN = 6 } = {}) {
  const groups = new Map(), open = [];
  for (const b of sheet.blocks ?? []) {
    for (const r of b.fabrics ?? []) {
      const part = fabricPart(r.description);
      const key = part || (r.isTrim ? 'other' : 'main');
      if (!groups.has(key)) groups.set(key, { key, label: LABEL[key] ?? part, units: new Map(), required: 0, received: 0, balance: 0, openRows: 0, styles: new Set() });
      const g = groups.get(key), bal = Math.max(0, (r.fabricQty ?? 0) - (r.received ?? 0) - (r.adjust ?? 0));   // a typed balance adjustment counts
      g.required += r.fabricQty ?? 0; g.received += r.received ?? 0; g.balance += bal;
      g.units.set(r.unit || '', (g.units.get(r.unit || '') ?? 0) + 1);
      if (bal > 0) { g.openRows++; g.styles.add(`${b.soNo}|${b.styleName}`); open.push({ key, soNo: b.soNo, styleName: b.styleName, description: r.description || r.material, part, unit: r.unit ?? '', balance: r3(bal) }); }
    }
  }
  const list = [...groups.values()].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)).map((g) => ({
    key: g.key, label: g.label, unit: [...g.units.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
    required: r3(g.required), received: r3(g.received), balance: r3(g.balance), openRows: g.openRows, openStyles: g.styles.size }));
  const ribs = list.filter((g) => RIB_PARTS.includes(g.key)).reduce((t, g) => ({ required: r3(t.required + g.required), received: r3(t.received + g.received), balance: r3(t.balance + g.balance) }), { required: 0, received: 0, balance: 0 });
  // biggest shortages first, main fabric (kg) and trims (pieces) in separate lists: the two units are not comparable
  const big = (rows) => rows.sort((a, b) => b.balance - a.balance).slice(0, topN);
  return { groups: list, ribs, topFabric: big(open.filter((o) => o.key === 'main')), topTrims: big(open.filter((o) => o.key !== 'main')) };
}
