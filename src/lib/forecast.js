// forecast.js — the numbers of the Shipment forecast tab: one row per style with order qty (all colors, plus excess shipped), shipped, short,
// balance, price/pcs, fabric required/received/balance, what is past due, and per month (and per day) the shipped + planned qty, its value
// and the fabric required/received/balance for the shipments still to go. Shipped rows come from the planner's shipped file (matched by
// PO, then SO + style, then alias). Dates: the buyer plan's Proposed IHOD (fallback Actual, then the app's PO date); a month is the calendar
// month of the exact date (the Shipments tab's Monday weeks are not used here). Excess shipped is added on top of the order; short shipped is counted as short, not open.
// Depends on: views, lineFacts, shipLines, shipmentWeeks, shippedMatch. Used by: Forecast tab, forecastGrid.

import { buildFabricRows, buildShipmentRows } from './views.js';
import { lineFabricFacts, isTrim } from './lineFacts.js';
import { shipLinesForColor } from './shipLines.js';
import { weekBasisDate } from './shipmentWeeks.js';

/** The forecast plots every quantity on its exact date, so its month is the calendar month of that date (the Shipments tab keeps its Monday weeks). */
const monthOf = (iso) => (iso ? iso.slice(0, 7) : null);

/** The date a qty is plotted on: its exact date, or (week mode) the opening day of its week; weekStart 0 = Sunday … 6 = Saturday. */
export function plotDate(iso, weekStart = null) {
  if (!iso || weekStart == null) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekStart + 7) % 7));
  return d.toISOString().slice(0, 10);
}
import { buildIndex, matchShipped } from './shippedMatch.js';

export const LATE_DAYS = 14;
const r3 = (n) => Math.round(n * 1000) / 1000;
const NUM = ['orderQty', 'excess', 'shipped', 'short', 'balance', 'pastDue', 'later', 'fabricReq', 'fabricRec', 'fabricBal'];
const MONTH_KEYS = ['qty', 'value', 'fabReq', 'fabRec', 'fabBal'];
const emptyMonth = () => ({ qty: 0, value: 0, fabReq: 0, fabRec: 0, fabBal: 0 });
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

/** 'YYYY-MM' list from..to inclusive */
export function monthRange(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  while (`${y}-${String(m).padStart(2, '0')}` <= to && out.length < 36) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } }
  return out;
}

/** The shipment lines of a style (all colors added up) with the date that counts: buyer plan first, then the app's PO date. */
function forecastLines(style, planByKey) {
  const merged = new Map();
  for (const code of new Set(style.sap_lines.map((l) => l.color_code))) {
    for (const l of shipLinesForColor(style, code)) {
      const k = l.itemNo ? `${l.poNo}|${l.itemNo}` : `${l.poNo}||${l.ihod}`;
      const m = merged.get(k) ?? { poNo: l.poNo, itemNo: l.itemNo, ihod: l.ihod, qty: 0 };
      m.qty += l.qty;
      merged.set(k, m);
    }
  }
  const out = [];
  for (const l of merged.values()) {
    const fabKey = `${l.poNo}|${l.itemNo ?? ''}`;
    const plans = l.itemNo ? planByKey.get(fabKey) ?? [] : [];
    if (!plans.length) { out.push({ poNo: l.poNo, itemNo: l.itemNo, seq: 1, qty: l.qty, date: l.ihod ?? null, fabKey }); continue; }
    const total = plans.reduce((t, p) => t + (Number(p.orderQty) || 0), 0);
    let left = l.qty;
    plans.forEach((p, i) => {
      const qty = i === plans.length - 1 ? left : Math.round(total > 0 ? (l.qty * (Number(p.orderQty) || 0)) / total : l.qty / plans.length);
      left -= qty;
      out.push({ poNo: l.poNo, itemNo: l.itemNo, seq: p.seq ?? i + 1, qty, date: weekBasisDate(p, 'proposed') ?? l.ihod ?? null, fabKey });
    });
  }
  return out;
}

const byDate = (a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')) || a.poNo.localeCompare(b.poNo) || String(a.itemNo ?? '').localeCompare(String(b.itemNo ?? ''));

/**
 * @param {{orders: object[], plan: object[], shipped: object[], aliases: Record<string,string>, corrections: Record<string,{shippedQty:number|null,excessQty:number|null,shortQty:number|null,reason:string}>,
 *   today: string, from: string, to: string, weekStart?: number|null, notes?: {lines: object[], fabrics: object[]}|null}} a  orders from db.getOrder; plan = buyer plan lines; shipped = rows from parseShippedRows (stored); from/to 'YYYY-MM'
 */
export function buildForecast({ orders, plan = [], shipped = [], aliases = {}, corrections = {}, today, from, to, weekStart = null, notes = null }) {
  const ws = Number.isInteger(weekStart) && weekStart >= 0 && weekStart <= 6 ? weekStart : null;   // null = plot on the exact date
  const months = monthRange(from, to);
  const inRange = new Set(months);
  const planByKey = new Map();
  for (const p of [...plan].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    const k = `${p.poNo}|${p.itemNo}`;
    if (!planByKey.has(k)) planByKey.set(k, []);
    planByKey.get(k).push(p);
  }
  const matched = matchShipped(shipped, buildIndex(orders), aliases);
  const unmatched = matched.filter((r) => !r.match && !r.foreign);
  const flags = [];
  const rows = [];

  for (const order of orders) {
    const facts = lineFabricFacts(order, null);
    const fabricRows = buildFabricRows(order).rows;
    const priceRows = buildShipmentRows(order);
    for (const style of order.styles) {
      const lines = forecastLines(style, planByKey);
      // ───────── prices
      const priceOf = new Map(), poPrice = new Map();
      const acc = (map, k, r) => { const m = map.get(k) ?? { v: 0, q: 0 }; m.v += r.price * r.qty; m.q += r.qty; map.set(k, m); };
      for (const r of priceRows.filter((x) => x.styleId === style.id && x.price !== null)) { acc(priceOf, `${r.poNo}|${r.itemNo ?? ''}`, r); acc(poPrice, r.poNo, r); }
      const avg = (m) => (m && m.q ? m.v / m.q : null);
      for (const l of lines) l.price = avg(priceOf.get(l.fabKey));
      const priced = lines.filter((l) => l.price !== null);
      const price = priced.length ? r3(priced.reduce((t, l) => t + l.price * l.qty, 0) / priced.reduce((t, l) => t + l.qty, 0)) : null;
      if (lines.length && price === null) flags.push({ kind: 'noprice', styleName: style.sap_name, soNo: order.so_no, text: 'No price found for this style (PO PDF or SAP), so its value shows 0.' });

      // ───────── shipped rows of this style, per PO (and style-only rows without a known PO)
      const mine = matched.filter((r) => r.match?.styleId === style.id);
      const perPo = new Map(), styleOnly = { shipped: 0, excess: 0, short: 0 };
      const poSlot = (po) => { if (!perPo.has(po)) perPo.set(po, { shipped: 0, excess: 0, short: 0, corrected: false, reason: '' }); return perPo.get(po); };
      for (const l of lines) poSlot(l.poNo);
      for (const r of mine) {
        const t = r.by === 'po' ? poSlot(r.poNo) : styleOnly;
        t.shipped += r.shipped; t.excess += r.excess; t.short += r.short;
        if (r.by === 'po' && r.styleDiffers && !flags.some((f) => f.kind === 'style' && f.poNo === r.poNo && f.fileStyle === r.fileStyle)) {
          flags.push({ kind: 'style', poNo: r.poNo, styleName: style.sap_name, soNo: order.so_no, fileStyle: r.fileStyle, text: `The file calls this PO "${r.fileStyle}"; the app has "${style.sap_name}".` });
        }
      }
      for (const [po, c] of Object.entries(corrections)) {
        if (!perPo.has(po)) continue;
        const t = perPo.get(po);
        if (c.shippedQty !== null && c.shippedQty !== undefined) t.shipped = c.shippedQty;
        if (c.excessQty !== null && c.excessQty !== undefined) t.excess = c.excessQty;
        if (c.shortQty !== null && c.shortQty !== undefined) t.short = c.shortQty;
        t.corrected = true; t.reason = c.reason;
      }

      // ───────── what is still open on each line (shipped + short consume a PO's lines earliest first; excess adds room on its last line)
      const open = new Map(lines.map((l) => [l, l.qty]));
      const pos = [];
      for (const [po, t] of perPo) {
        const mineLines = lines.filter((l) => l.poNo === po).sort(byDate);
        const ordered = mineLines.reduce((t2, l) => t2 + l.qty, 0);
        let left = t.shipped + t.short;
        mineLines.forEach((l, i) => {
          const cap = l.qty + (i === mineLines.length - 1 ? t.excess : 0);
          const used = Math.min(cap, left);
          left -= used;
          open.set(l, cap - used);
        });
        const over = Math.max(0, t.shipped + t.short - (ordered + t.excess));
        if (over > 0) flags.push({ kind: 'over', poNo: po, styleName: style.sap_name, soNo: order.so_no, shipped: t.shipped + t.short, ordered: ordered + t.excess, text: `Shipped ${t.shipped + t.short} but the PO is ${ordered + t.excess} (order + excess).` });
        pos.push({ poNo: po, ordered, excess: t.excess, shipped: t.shipped, short: t.short, open: 0, over, corrected: t.corrected, reason: t.reason });
      }
      // style-only rows take the open qty of the earliest lines
      let rest = styleOnly.shipped + styleOnly.short;
      for (const l of [...lines].sort(byDate)) { const used = Math.min(open.get(l), rest); open.set(l, open.get(l) - used); rest -= used; }
      const overStyle = Math.max(0, rest - styleOnly.excess);
      if (overStyle > 0) flags.push({ kind: 'over', poNo: '', styleName: style.sap_name, soNo: order.so_no, shipped: styleOnly.shipped + styleOnly.short, ordered: 0, text: `Rows matched by style name only shipped ${overStyle} more than is open.` });
      for (const p of pos) p.open = lines.filter((l) => l.poNo === p.poNo).reduce((t2, l) => t2 + open.get(l), 0);

      // ───────── fabric of the order and of the lines (non-trim fabrics only)
      const fabs = fabricRows.filter((r) => r.styleName === style.sap_name && !isTrim(r.unit));
      const unit = (() => { const c = new Map(); for (const r of fabs) c.set(r.unit ?? '', (c.get(r.unit ?? '') ?? 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; })();
      const group = new Map();
      for (const l of lines) { const g = group.get(l.fabKey) ?? { qty: 0, req: 0, rec: 0, adj: 0 }; g.qty += l.qty; group.set(l.fabKey, g); }
      // what is typed on the Shipments file counts too (owner, 5 Dec 2026): a corrected Fabric QTY / Received, and the balance adjustment
      for (const [k, g] of group) {
        const [po, item] = k.split('|');
        const typed = (notes?.fabrics ?? []).filter((n) => n.poNo === po && n.itemNo === item);
        for (const f of (facts.get(k) ?? []).filter((x) => !x.isTrim)) {
          const mine = typed.filter((n) => n.fabricId === f.fabricId);
          const fix = mine.find((n) => n.overrideField && n.overrideValue !== null && n.overrideValue !== undefined);
          g.req += fix?.overrideField === 'fabricQty' ? Number(fix.overrideValue) : f.fabricQty;
          g.rec += fix?.overrideField === 'received' ? Number(fix.overrideValue) : f.received;
          g.adj += mine.reduce((t, n) => t + (Number(n.balanceAdjust) || 0), 0);
        }
      }

      // ───────── buckets
      const row = { styleId: style.id, styleName: style.sap_name, soNo: order.so_no, unit, price,
        orderQty: lines.reduce((t, l) => t + l.qty, 0) + [...perPo.values()].reduce((t, p) => t + p.excess, 0) + styleOnly.excess,
        excess: [...perPo.values()].reduce((t, p) => t + p.excess, 0) + styleOnly.excess,
        shipped: [...perPo.values()].reduce((t, p) => t + p.shipped, 0) + styleOnly.shipped,
        short: [...perPo.values()].reduce((t, p) => t + p.short, 0) + styleOnly.short,
        balance: 0, pastDue: 0, later: 0, noDate: 0,
        fabricReq: r3(fabs.reduce((t, r) => t + r.totalReq, 0)), fabricRec: r3(fabs.reduce((t, r) => t + r.received, 0)), fabricBal: r3(fabs.reduce((t, r) => t + r.balance, 0)),
        byMonth: Object.fromEntries(months.map((m) => [m, emptyMonth()])), byDay: {}, pos };
      const day = (d) => (row.byDay[d] ??= { qty: 0, value: 0, month: monthOf(d) });
      for (const l of lines) {
        const o = open.get(l);
        if (o <= 0) continue;
        row.balance += o;
        if (!l.date) { row.later += o; row.noDate += o; flags.push({ kind: 'nodate', poNo: l.poNo, styleName: style.sap_name, soNo: order.so_no, open: o, text: `${o} pcs have no shipment date.` }); continue; }
        if (l.date < today && daysBetween(l.date, today) > LATE_DAYS) flags.push({ kind: 'late', poNo: l.poNo, styleName: style.sap_name, soNo: order.so_no, open: o, date: l.date, text: `${o} pcs were due ${l.date} and have not shipped.` });
        // open qty stays in its own month when that month is shown, even if its date has passed; Past due only holds what is before the range
        const pd = plotDate(l.date, ws), m = monthOf(pd);
        if (!inRange.has(m)) { if (l.date < today && m < months[0]) row.pastDue += o; else row.later += o; continue; }
        const mm = row.byMonth[m], dd = day(pd);
        const value = o * (l.price ?? 0);
        mm.qty += o; mm.value += value; dd.qty += o; dd.value += value;
        const g = group.get(l.fabKey), share = g.qty ? l.qty / g.qty : 0, f = l.qty ? o / l.qty : 0;
        const req = g.req * share, rec = g.rec * share, reqOpen = req * f, covered = Math.min(reqOpen, Math.max(0, rec - req * (1 - f)));
        const adjOpen = g.adj * share * f;   // the planner's balance adjustment for this open part
        mm.fabReq += reqOpen; mm.fabRec += covered; mm.fabBal += Math.max(0, reqOpen - covered - adjOpen);
      }
      // shipped by day (the file's own dates and numbers, valued at the PO's price)
      for (const r of mine) {
        const pd = plotDate(r.shipDate, ws), m = monthOf(pd);
        if (!inRange.has(m) || !r.shipped) continue;
        const p = (r.by === 'po' ? avg(poPrice.get(r.poNo)) : null) ?? price ?? 0;
        const dd = day(pd);
        row.byMonth[m].qty += r.shipped; row.byMonth[m].value += r.shipped * p; dd.qty += r.shipped; dd.value += r.shipped * p;
      }
      for (const m of Object.values(row.byMonth)) for (const k of MONTH_KEYS) m[k] = r3(m[k]);
      for (const d of Object.values(row.byDay)) { d.qty = r3(d.qty); d.value = r3(d.value); }
      for (const k of ['balance', 'pastDue', 'later', 'noDate']) row[k] = r3(row[k]);
      rows.push(row);
    }
  }
  rows.sort((a, b) => a.styleName.localeCompare(b.styleName) || a.soNo.localeCompare(b.soNo));

  // ───────── totals
  const totals = { byMonth: Object.fromEntries(months.map((m) => [m, emptyMonth()])), byDay: {}, price: null };
  for (const k of NUM) totals[k] = r3(rows.reduce((t, r) => t + r[k], 0));
  for (const r of rows) {
    for (const m of months) for (const k of MONTH_KEYS) totals.byMonth[m][k] = r3(totals.byMonth[m][k] + r.byMonth[m][k]);
    for (const [d, v] of Object.entries(r.byDay)) { const t = (totals.byDay[d] ??= { qty: 0, value: 0, month: v.month }); t.qty = r3(t.qty + v.qty); t.value = r3(t.value + v.value); }
  }
  return { months, rows, totals, flags, unmatched, plot: ws == null ? 'date' : `week:${ws}` };
}

/** sortForecastRows(rows, mode) → a copy of the forecast rows: 'style' (default: style name, then SO) or 'so' (SO number, then style name). */
export function sortForecastRows(rows, mode = 'style') {
  const byStyle = (a, b) => a.styleName.localeCompare(b.styleName, undefined, { numeric: true, sensitivity: 'base' });
  const bySo = (a, b) => String(a.soNo ?? '').localeCompare(String(b.soNo ?? ''), undefined, { numeric: true });
  return [...rows].sort(mode === 'so' ? (a, b) => bySo(a, b) || byStyle(a, b) : (a, b) => byStyle(a, b) || bySo(a, b));
}
