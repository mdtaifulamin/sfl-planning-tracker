// poFabric.js — the fabric of ONE PO, for the Excel download on an SO's Fabric tab (owner, 9 Dec 2026): every item of the PO and every
// fabric behind it with the colour qty, the fabric need (same rule as the Fabric screen and the Shipments file: booking share or SAP
// consumption, the bigger), the received fabric that covers it (fill order) and the balance still to come.
// Depends on: lineFacts. Used by: pages/fabricView.js.
import { lineFabricFacts } from './lineFacts.js';
import { withPart } from './fabricPart.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** the PO numbers of an order (PDF POs and SAP POs), sorted */
export function posOf(order) {
  const set = new Set();
  for (const s of order.styles ?? []) {
    for (const p of s.pos ?? []) set.add(p.po_no);
    for (const l of s.sap_lines ?? []) if (l.po_no) set.add(l.po_no);
  }
  return [...set].sort();
}

/** @returns {{name:string, grid:any[][], meta:{kind:string}[]}} */
export function poFabricGrid(order, poNo) {
  const head = ['Style', 'PO', 'Item', 'Country', 'IHOD', 'Color', 'Color qty', 'Unit', 'Fabric', 'Fabric need', 'Received', 'Balance'];
  const grid = [[`Fabric · SO ${order.so_no} · PO ${poNo}`, ...Array(head.length - 1).fill('')], head], meta = [{ kind: 'title' }, { kind: 'header' }];
  const styleOf = new Map(), itemOf = new Map();
  for (const s of order.styles ?? []) {
    for (const f of s.fabrics ?? []) styleOf.set(f.id, s.sap_name);
    for (const p of s.pos ?? []) if (p.po_no === poNo) for (const it of p.po_items ?? []) itemOf.set(it.item_no, it);
  }
  const t = { colorQty: 0, need: 0, received: 0, bal: 0, seen: new Set() };
  const facts = [...lineFabricFacts(order, null).entries()].filter(([k]) => k.split('|')[0] === poNo).sort(([a], [b]) => a.localeCompare(b));
  for (const [key, rows] of facts) {
    const item = key.split('|')[1] ?? '';
    const it = itemOf.get(item);
    const sorted = [...rows].sort((a, b) => Number(a.isTrim) - Number(b.isTrim) || String(a.color).localeCompare(String(b.color)) || String(a.description).localeCompare(String(b.description)));
    for (const f of sorted) {
      const bal = r2(Math.max(0, f.fabricQty - f.received));
      grid.push([styleOf.get(f.fabricId) ?? '', poNo, item, it?.country ?? '', it?.ihod ?? '', f.color, f.colorQty, f.unit, withPart(f.description) || f.material, r2(f.fabricQty), r2(f.received), bal]);
      meta.push({ kind: f.isTrim ? 'trim' : 'line' });
      if (!f.isTrim) {
        t.need += f.fabricQty; t.received += f.received; t.bal += bal;
        if (!t.seen.has(`${item}|${f.color}`)) { t.seen.add(`${item}|${f.color}`); t.colorQty += f.colorQty; }
      }
    }
  }
  grid.push(['Total', '', '', '', '', '', t.colorQty, '', '', r2(t.need), r2(t.received), r2(t.bal)]);
  meta.push({ kind: 'total' });
  return { name: `PO ${poNo}`, grid, meta };
}
