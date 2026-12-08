// shipmentSheet.js — builds one shipment week (or month) as the owner's "24-Nov" sheet from the buyer-plan lines, the saved
// orders and the values the planner typed. One block per style (SO + style): its shipment lines (one per country/PO item),
// then ONE cumulative fabric row per fabric (same material + description, all its colors added up) for the whole style (fabrics first, trims after), then a Total per style.
// A fabric row adds up every shipment line of the style in the period (Germany 10 kg + China 15 kg of color 001 = 25 kg); a PO item
// split in several lines counts once. Each row lists its `parts` (the PO items behind it, with the app's own numbers) so a typed
// cutting status or a correction can be saved on them.
// Fabric consumption = Fabric QTY / Colorwise qty x 12 (kg per dozen). Deli. Bal = Fabric QTY - Received - Bal. adj. (typed by the planner). Cut Bal = Colorwise qty - Cut Qty.
// Totals: Order qty, Scan, Short per line; fabric figures (Fabric QTY, Received, Deli. Bal) of fabric rows only, trims are not added to kg;
// Colorwise / Cut / Cut Bal once per color. A PO item split in several lines (seq) is counted once in the fabric and cut totals.
// Depends on: lineFacts, shipmentWeeks. Used by: Shipments page (weekSheet).

import { fabricPart } from './fabricPart.js';
import { lineColors } from './lineColors.js';
import { lineFabricFacts, lineCutFacts, applyOverrides } from './lineFacts.js';
import { weekOf, monthOf, weekBasisDate } from './shipmentWeeks.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
/** the first day of a delivery range (kept when it is the same day as the last day, dropped when it is after it) */
const rangeFrom = (from, to) => (from && to && from <= to ? from : null);
const earlier = (a, b) => (a && b ? (a < b ? a : b) : a ?? b ?? null);
const ZERO = () => ({ orderQty: 0, scanQty: 0, shortQty: 0, fabricQty: 0, received: 0, adjust: 0, deliBal: 0, colorQty: 0, cutQty: 0, cutBal: 0 });

const periodOf = (line, mode, basis, weekStart = 1) => {
  const d = weekBasisDate(line, basis);
  return mode === 'month' ? monthOf(d, weekStart) : weekOf(d, weekStart);
};

/** @returns {string[]} sorted period keys (Mondays, or YYYY-MM in month mode) that have at least one dated line */
export function periodsOf(lines, mode = 'week', basis = 'proposed', weekStart = 1) {
  return [...new Set(lines.map((l) => periodOf(l, mode, basis, weekStart)).filter(Boolean))].sort();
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
  return { fabricId: f.fabricId, material: f.material, description: f.description, unit: f.unit, isTrim: trim, color: f.color, role: f.role ?? '', itemType: f.itemType,
    consumption: trim || !f.colorQty ? null : r3((f.fabricQty / f.colorQty) * 12),
    fabricQty: r3(f.fabricQty), received: r3(f.received), adjust: r3(f.balanceAdjust ?? 0), deliBal: r3(f.fabricQty - f.received - (f.balanceAdjust ?? 0)),
    colorQty: trim ? null : f.colorQty, cutQty: trim ? null : r3(f.cutQty), cutBal: trim ? null : r3(f.colorQty - f.cutQty),
    expected: f.expected, expectedFrom: rangeFrom(f.expectedFrom, f.expected), cuttingStatus: f.cuttingStatus, corrected: f.corrected,
    sapCons: f.sapCons ?? null, bookingCons: f.bookingCons ?? null, consUsed: f.consUsed ?? 'booking' };
}

/** One row per fabric + color for a whole style: the fabric rows of all its lines added up (a PO item split in parts counts once). */
function perColorRows(lines) {
  const reps = new Map();          // PO|item -> its first line (lowest part)
  for (const lb of lines) if (!reps.has(`${lb.line.poNo}|${lb.line.itemNo}`)) reps.set(`${lb.line.poNo}|${lb.line.itemNo}`, lb);
  const rows = new Map();
  for (const lb of reps.values()) for (const f of lb.fabrics) {
    const k = `${f.fabricId}|${f.color}`;
    if (!rows.has(k)) rows.set(k, { ...f, fabricQty: 0, received: 0, adjust: 0, colorQty: 0, cutQty: 0, expected: null, expectedFrom: null, cuttingStatus: '', corrected: null, parts: [] });
    const r = rows.get(k);
    const app = (field) => (f.corrected?.field === field ? f.corrected.appValue : f[field]) ?? 0;
    r.parts.push({ poNo: lb.line.poNo, itemNo: lb.line.itemNo, seq: lb.line.seq, fabricId: f.fabricId, counted: true, colorQty: f.colorQty ?? 0, app: { fabricQty: app('fabricQty'), received: app('received'), cutQty: app('cutQty') }, corrected: f.corrected, adjust: f.adjust ?? 0 });
    r.fabricQty += f.fabricQty; r.received += f.received; r.adjust += f.adjust ?? 0; r.colorQty += f.colorQty ?? 0; r.cutQty += f.cutQty ?? 0;
    if (f.expected && (!r.expected || f.expected > r.expected)) r.expected = f.expected;
    r.expectedFrom = earlier(r.expectedFrom, rangeFrom(f.expectedFrom, f.expected));
    if (!r.cuttingStatus && f.cuttingStatus) r.cuttingStatus = f.cuttingStatus;
  }
  // the other parts of a split PO item hold no numbers of their own, but a cutting status typed on one of them shows too
  for (const lb of lines) {
    if (reps.get(`${lb.line.poNo}|${lb.line.itemNo}`) === lb) continue;
    for (const f of lb.fabrics) {
      const r = rows.get(`${f.fabricId}|${f.color}`);
      if (!r) continue;
      r.parts.push({ poNo: lb.line.poNo, itemNo: lb.line.itemNo, seq: lb.line.seq, fabricId: f.fabricId, counted: false, app: { fabricQty: 0, received: 0, cutQty: 0 }, corrected: null, adjust: 0 });
      if (!r.cuttingStatus && f.cuttingStatus) r.cuttingStatus = f.cuttingStatus;
    }
  }
  return [...rows.values()].map((r) => {
    const first = r.parts.find((p) => p.corrected);
    const corrected = first ? { field: first.corrected.field, appValue: r3(r.parts.reduce((t, p) => t + p.app[first.corrected.field], 0)), reason: first.corrected.reason } : null;
    return { ...r, fabricQty: r3(r.fabricQty), received: r3(r.received), adjust: r3(r.adjust), deliBal: r3(r.fabricQty - r.received - r.adjust),
      consumption: r.isTrim || !r.colorQty ? null : r3((r.fabricQty / r.colorQty) * 12),
      colorQty: r.isTrim ? null : r3(r.colorQty), cutQty: r.isTrim ? null : r3(r.cutQty), cutBal: r.isTrim ? null : r3(r.colorQty - r.cutQty), corrected };
  }).sort((a, b) => Number(a.isTrim) - Number(b.isTrim));
}

/**
 * The same fabric (material + description + unit) shows ONCE per style, whatever colors or booking lines it is behind: the
 * per-color rows are added up. Color qty / Cut qty count each color once (two booking lines of one color do not double them).
 */
function mergeSameFabric(rows) {
  const out = new Map();
  for (const r of rows) {
    const k = `${r.material}|${r.description}|${r.unit}|${r.isTrim}`;
    if (!out.has(k)) { out.set(k, { ...r, fabricQty: 0, received: 0, adjust: 0, expected: null, expectedFrom: null, cuttingStatus: '', parts: [], byColor: new Map() }); }
    const m = out.get(k);
    m.fabricQty += r.fabricQty; m.received += r.received; m.adjust += r.adjust ?? 0;
    m.parts.push(...r.parts);
    if (!m.byColor.has(r.color)) m.byColor.set(r.color, { colorQty: r.colorQty ?? 0, cutQty: r.cutQty ?? 0 });
    if (r.role === 'body') m.role = 'body';   // a fabric that is the body of any colour counts as body
    if (r.expected && (!m.expected || r.expected > m.expected)) m.expected = r.expected;
    m.expectedFrom = earlier(m.expectedFrom, r.expectedFrom);
    if (!m.cuttingStatus && r.cuttingStatus) m.cuttingStatus = r.cuttingStatus;
  }
  return [...out.values()].map((m) => {
    const first = m.parts.find((p) => p.corrected);
    const corrected = first ? { field: first.corrected.field, appValue: r3(m.parts.filter((p) => p.counted).reduce((t, p) => t + p.app[first.corrected.field], 0)), reason: first.corrected.reason } : null;
    const colorQty = r3([...m.byColor.values()].reduce((t, c) => t + c.colorQty, 0)), cutQty = r3([...m.byColor.values()].reduce((t, c) => t + c.cutQty, 0));
    const { byColor, ...row } = m;
    const cuts = !m.isTrim && m.role === 'body';   // only a body fabric gets the colour's Cut Qty box (owner, 9 Dec 2026)
    return { ...row, fabricQty: r3(m.fabricQty), received: r3(m.received), adjust: r3(m.adjust), deliBal: r3(m.fabricQty - m.received - m.adjust),
      consumption: m.isTrim || !colorQty ? null : r3((m.fabricQty / colorQty) * 12),
      colorQty: m.isTrim ? null : colorQty, cutQty: cuts ? cutQty : null, cutBal: cuts ? r3(colorQty - cutQty) : null, corrected };
  }).sort(sheetOrder);
}

// order of a style's fabric rows (owner, 9 Dec 2026): body fabrics by colour, then trim fabrics, then pieces: Collar, Cuff, Placket, Neck,
// Bottom, then anything else; inside each, by colour code
const PIECE_ORDER = ['Collar', 'Cuff', 'Placket', 'Neck', 'Bottom'];
const groupRank = (r) => (r.isTrim ? 2 : r.role === 'body' ? 0 : 1);
const pieceRank = (r) => { const i = PIECE_ORDER.indexOf(fabricPart(r.description)); return i === -1 ? PIECE_ORDER.length : i; };
const sheetOrder = (a, b) => groupRank(a) - groupRank(b) || (groupRank(a) === 2 ? pieceRank(a) - pieceRank(b) : 0)
  || String(a.color ?? '').localeCompare(String(b.color ?? '')) || String(a.description).localeCompare(String(b.description));

/** adds the figures of `rows` to `t`; `seen` holds what an earlier line of the same style already counted */
function addRows(t, rows, line, seen) {
  for (const r of rows) {
    if (r.isTrim) continue;
    const fk = `${line.poNo}|${line.itemNo}|${r.fabricId}|${r.color}`;
    if (!seen.has(fk)) { seen.add(fk); t.fabricQty += r.fabricQty; t.received += r.received; t.adjust += r.adjust ?? 0; t.deliBal += r.deliBal; }
    const ck = `${line.poNo}|${line.itemNo}|${r.color}`;
    if (!seen.has(ck)) { seen.add(ck); t.colorQty += r.colorQty; t.cutQty += r.cutQty; t.cutBal += r.cutBal; }
  }
}
const addTo = (t, u) => { for (const k of Object.keys(t)) t[k] = r3(t[k] + u[k]); };

/**
 * @param {{lines:object[], orders:Map<string,object>, notes:{lines:object[],fabrics:object[]}, period:string, mode:'week'|'month', basis:string, asOf:string|null}} p
 * @returns {{blocks: object[], totals: object}} see docs/superpowers/plans/2026-12-02-week-sheet-a.md
 */
export function buildWeekSheet({ lines, orders, notes, period, mode = 'week', basis = 'proposed', asOf = null, weekStart = 1 }) {
  const lineNotes = new Map((notes?.lines ?? []).map((n) => [`${n.poNo}|${n.itemNo}|${n.seq}`, n]));
  const blocks = new Map();
  const mine = lines.filter((l) => periodOf(l, mode, basis, weekStart) === period)
    .sort((a, b) => (weekBasisDate(a, basis) ?? '').localeCompare(weekBasisDate(b, basis) ?? '') || `${a.poNo}|${a.itemNo}|${String(a.seq).padStart(4, '0')}`.localeCompare(`${b.poNo}|${b.itemNo}|${String(b.seq).padStart(4, '0')}`));
  for (const line of mine) {
    const order = orders.get(line.soNo) ?? null;
    const style = order?.styles.find((s) => s.pos?.some((p) => p.po_no === line.poNo) || s.sap_lines?.some((x) => x.po_no === line.poNo)) ?? null;
    const f = order ? factsFor(order, asOf) : null;
    const key = `${line.poNo}|${line.itemNo}`;
    const inApp = !!f && (f.cut.has(key) || f.fabric.has(key));
    const rows = inApp ? applyOverrides(f.fabric.get(key) ?? [], notes, line).map(sheetRow).sort((a, b) => Number(a.isTrim) - Number(b.isTrim)) : [];
    const bkey = style ? `${line.soNo}|${style.id}` : `${line.soNo}|${line.styleName}`;
    if (!blocks.has(bkey)) blocks.set(bkey, { soNo: line.soNo, styleId: style?.id ?? null, styleName: style?.sap_name ?? line.styleName ?? '', merchandiser: style?.merchandiser ?? '', lines: [], total: ZERO() });
    const b = blocks.get(bkey);
    const note = lineNotes.get(`${key}|${line.seq}`) ?? { poNo: line.poNo, itemNo: line.itemNo, seq: line.seq, scanQty: null, shortQty: null, tr: '', lineNumber: '', remarks: '' };
    const totals = ZERO();
    Object.assign(totals, { orderQty: line.orderQty, scanQty: note.scanQty ?? 0, shortQty: note.shortQty ?? 0 });
    addRows(totals, rows, line, new Set());
    b.lines.push({ line, inApp, note, colors: lineColors(style, line.poNo, line.itemNo), fabrics: rows, totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, r3(v)])) });
    Object.assign(b.total, { orderQty: b.total.orderQty + line.orderQty, scanQty: b.total.scanQty + (note.scanQty ?? 0), shortQty: b.total.shortQty + (note.shortQty ?? 0) });
  }
  const out = [...blocks.values()].sort((a, b) => a.soNo.localeCompare(b.soNo) || a.styleName.localeCompare(b.styleName)).map((b) => {
    b.allOk = b.lines.length > 0 && b.lines.every((lb) => lb.note.styleOk === true);   // the planner's "all OK" for this style in the period
    const byColor = perColorRows(b.lines);
    b.fabrics = mergeSameFabric(byColor);
    const t = b.total;
    const colors = new Set();
    for (const r of byColor) {
      if (r.isTrim) continue;
      t.fabricQty += r.fabricQty; t.received += r.received; t.adjust += r.adjust ?? 0; t.deliBal += r.deliBal;
      if (!colors.has(r.color)) { colors.add(r.color); t.colorQty += r.colorQty; t.cutQty += r.cutQty; t.cutBal += r.cutBal; }
    }
    b.total = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, r3(v)]));
    return b;
  });
  const totals = ZERO();
  for (const b of out) addTo(totals, b.total);
  return { blocks: out, totals };
}

/**
 * The note saves needed to correct a cumulative fabric row. The typed number is shared between the PO items behind the row in
 * proportion to their need (Fabric QTY and Received: the item's Fabric QTY; Cut Qty: its color qty; the last item takes the rounding
 * remainder), so the risk rules (per PO item) and the cumulative row agree. Earlier corrections behind the row are cleared first.
 * `c` null = clear the correction.
 * @param {object} row a block.fabrics row @param {{field:string,value:number,reason:string}|null} c
 * @returns {{poNo:string,itemNo:string,seq:number,fabricId:string,values:object}[]} in the order they must be saved
 */
export function correctionWrites(row, c) {
  const counted = row.parts.filter((p) => p.counted);
  const at = (p, values) => ({ poNo: p.poNo, itemNo: p.itemNo, seq: p.seq, fabricId: p.fabricId, values });
  const writes = counted.filter((p) => p.corrected).map((p) => at(p, { overrideField: null }));
  if (c) {
    const weight = (p) => (c.field === 'cutQty' ? p.colorQty : p.app.fabricQty);
    const total = counted.reduce((t, p) => t + weight(p), 0);
    let left = c.value;
    counted.forEach((p, i) => {
      const value = i === counted.length - 1 ? r3(left) : r3((c.value * (total ? weight(p) / total : 1 / counted.length)));
      left -= value;
      if (value !== p.app[c.field]) writes.push(at(p, { overrideField: c.field, overrideValue: value, reason: c.reason }));
    });
  }
  return writes;
}

/**
 * The note saves for a balance adjustment typed on a cumulative fabric row: the qty taken off Deli. Bal (negative adds to it), shared
 * between the PO items behind the row by their Fabric QTY (the last takes the rounding remainder). null or 0 clears it.
 * @param {object} row a block.fabrics row @param {number|null} value
 * @returns {{poNo:string,itemNo:string,seq:number,fabricId:string,values:{balanceAdjust:number|null}}[]}
 */
export function adjustWrites(row, value) {
  const counted = row.parts.filter((p) => p.counted);
  const at = (p, v) => ({ poNo: p.poNo, itemNo: p.itemNo, seq: p.seq, fabricId: p.fabricId, values: { balanceAdjust: v } });
  if (!value) return row.parts.filter((p) => p.adjust).map((p) => at(p, null));
  const total = counted.reduce((t, p) => t + p.app.fabricQty, 0);
  let left = value;
  return counted.map((p, i) => {
    const v = i === counted.length - 1 ? r3(left) : r3(value * (total ? p.app.fabricQty / total : 1 / counted.length));
    left -= v;
    return at(p, v);
  });
}
