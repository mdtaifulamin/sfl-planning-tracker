// shipmentSheet.js — builds one shipment week (or month) as the owner's "24-Nov" sheet from the buyer-plan lines, the saved
// orders and the values the planner typed. One block per style (SO + style), in it one block per shipment line with its
// fabric rows (fabrics first, trims after) and a Total per style.
// Fabric consumption = Fabric QTY / Colorwise qty x 12 (kg per dozen). Deli. Bal = Fabric QTY - Received. Cut Bal = Colorwise qty - Cut Qty.
// Totals: Order qty, Scan, Short per line; fabric figures (Fabric QTY, Received, Deli. Bal) of fabric rows only, trims are not added to kg;
// Colorwise / Cut / Cut Bal once per color. A PO item split in several lines (seq) is counted once in the fabric and cut totals.
// Depends on: lineFacts, shipmentWeeks. Used by: Shipments page (weekSheet).

import { lineFabricFacts, lineCutFacts, applyOverrides } from './lineFacts.js';
import { weekOf, monthOf, weekBasisDate } from './shipmentWeeks.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const ZERO = () => ({ orderQty: 0, scanQty: 0, shortQty: 0, fabricQty: 0, received: 0, deliBal: 0, colorQty: 0, cutQty: 0, cutBal: 0 });

const periodOf = (line, mode, basis) => {
  const d = weekBasisDate(line, basis);
  return mode === 'month' ? monthOf(d) : weekOf(d);
};

/** @returns {string[]} sorted period keys (Mondays, or YYYY-MM in month mode) that have at least one dated line */
export function periodsOf(lines, mode = 'week', basis = 'proposed') {
  return [...new Set(lines.map((l) => periodOf(l, mode, basis)).filter(Boolean))].sort();
}

const factCache = new WeakMap();   // order object -> Map(asOf -> {fabric, cut})
function factsFor(order, asOf) {
  let byDay = factCache.get(order);
  if (!byDay) factCache.set(order, (byDay = new Map()));
  const k = asOf ?? '';
  if (!byDay.has(k)) byDay.set(k, { fabric: lineFabricFacts(order, asOf), cut: lineCutFacts(order, asOf) });
  return byDay.get(k);
}

function sheetRow(f) {
  const trim = f.isTrim;
  return { fabricId: f.fabricId, material: f.material, description: f.description, unit: f.unit, isTrim: trim, color: f.color, itemType: f.itemType,
    consumption: trim || !f.colorQty ? null : r3((f.fabricQty / f.colorQty) * 12),
    fabricQty: r3(f.fabricQty), received: r3(f.received), deliBal: r3(f.fabricQty - f.received),
    colorQty: trim ? null : f.colorQty, cutQty: trim ? null : r3(f.cutQty), cutBal: trim ? null : r3(f.colorQty - f.cutQty),
    expected: f.expected, cuttingStatus: f.cuttingStatus, corrected: f.corrected };
}

/** adds the figures of `rows` to `t`; `seen` holds what an earlier line of the same style already counted */
function addRows(t, rows, line, seen) {
  for (const r of rows) {
    if (r.isTrim) continue;
    const fk = `${line.poNo}|${line.itemNo}|${r.fabricId}|${r.color}`;
    if (!seen.has(fk)) { seen.add(fk); t.fabricQty += r.fabricQty; t.received += r.received; t.deliBal += r.deliBal; }
    const ck = `${line.poNo}|${line.itemNo}|${r.color}`;
    if (!seen.has(ck)) { seen.add(ck); t.colorQty += r.colorQty; t.cutQty += r.cutQty; t.cutBal += r.cutBal; }
  }
}
const addTo = (t, u) => { for (const k of Object.keys(t)) t[k] = r3(t[k] + u[k]); };

/**
 * @param {{lines:object[], orders:Map<string,object>, notes:{lines:object[],fabrics:object[]}, period:string, mode:'week'|'month', basis:string, asOf:string|null}} p
 * @returns {{blocks: object[], totals: object}} see docs/superpowers/plans/2026-12-02-week-sheet-a.md
 */
export function buildWeekSheet({ lines, orders, notes, period, mode = 'week', basis = 'proposed', asOf = null }) {
  const lineNotes = new Map((notes?.lines ?? []).map((n) => [`${n.poNo}|${n.itemNo}|${n.seq}`, n]));
  const blocks = new Map();
  const mine = lines.filter((l) => periodOf(l, mode, basis) === period)
    .sort((a, b) => (weekBasisDate(a, basis) ?? '').localeCompare(weekBasisDate(b, basis) ?? '') || `${a.poNo}|${a.itemNo}|${String(a.seq).padStart(4, '0')}`.localeCompare(`${b.poNo}|${b.itemNo}|${String(b.seq).padStart(4, '0')}`));
  for (const line of mine) {
    const order = orders.get(line.soNo) ?? null;
    const style = order?.styles.find((s) => s.pos?.some((p) => p.po_no === line.poNo) || s.sap_lines?.some((x) => x.po_no === line.poNo)) ?? null;
    const f = order ? factsFor(order, asOf) : null;
    const key = `${line.poNo}|${line.itemNo}`;
    const inApp = !!f && (f.cut.has(key) || f.fabric.has(key));
    const rows = inApp ? applyOverrides(f.fabric.get(key) ?? [], notes, line).map(sheetRow).sort((a, b) => Number(a.isTrim) - Number(b.isTrim)) : [];
    const bkey = style ? `${line.soNo}|${style.id}` : `${line.soNo}|${line.styleName}`;
    if (!blocks.has(bkey)) blocks.set(bkey, { soNo: line.soNo, styleId: style?.id ?? null, styleName: style?.sap_name ?? line.styleName ?? '', merchandiser: style?.merchandiser ?? '', lines: [], total: ZERO(), seen: new Set() });
    const b = blocks.get(bkey);
    const note = lineNotes.get(`${key}|${line.seq}`) ?? { poNo: line.poNo, itemNo: line.itemNo, seq: line.seq, scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '' };
    const totals = ZERO();
    Object.assign(totals, { orderQty: line.orderQty, scanQty: note.scanQty ?? 0, shortQty: note.shortQty ?? 0 });
    addRows(totals, rows, line, new Set());
    b.lines.push({ line, inApp, note, fabrics: rows, totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, r3(v)])) });
    Object.assign(b.total, { orderQty: b.total.orderQty + line.orderQty, scanQty: b.total.scanQty + (note.scanQty ?? 0), shortQty: b.total.shortQty + (note.shortQty ?? 0) });
    addRows(b.total, rows, line, b.seen);
  }
  const out = [...blocks.values()].sort((a, b) => a.soNo.localeCompare(b.soNo) || a.styleName.localeCompare(b.styleName)).map(({ seen, ...b }) => {
    b.total = Object.fromEntries(Object.entries(b.total).map(([k, v]) => [k, r3(v)]));
    return b;
  });
  const totals = ZERO();
  for (const b of out) addTo(totals, b.total);
  return { blocks: out, totals };
}
