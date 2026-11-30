// views.js — the numbers behind the Fabric view and the Shipment view, built from a saved order.
// Fabric: per style + fabric → linked colors, order qty, total required, and per IHOD week the qty and
//   fabric required, from the PDF-first ship lines (shipLines.js; SAP dates, marked, only for POs without a PDF).
// Shipment: one row per PO item + color with country, IHOD, price, qty and priority, sorted by IHOD.
// Depends on: fabricCalc, orderData. Used by: fabricView.js, shipmentView.js.
import { totalRequired, requiredForShipment, weekStart } from './fabricCalc.js';
import { shipLinesForColor } from './shipLines.js';

export function buildFabricRows(order) {
  const rows = [];
  const allWeeks = new Set();
  for (const s of order.styles) {
    const links = s.color_links ?? [];
    const linesFor = new Map();
    const shipLines = (code) => { if (!linesFor.has(code)) linesFor.set(code, shipLinesForColor(s, code)); return linesFor.get(code); };
    for (const f of s.fabrics) {
      const codes = [...new Set(links.filter((l) => l.target_kind === 'fabric' && l.target_ref === f.id).map((l) => l.sap_color_code))].sort();
      const totalReq = totalRequired({ required: Number(f.required), excess: Number(f.excess), leftover: Number(f.leftover) });
      const weeks = {};
      let orderQty = 0;
      for (const code of codes) {
        for (const l of shipLines(code)) {
          orderQty += l.qty;
          if (!l.ihod) continue;
          const w = weekStart(l.ihod);
          allWeeks.add(w);
          weeks[w] ??= { qty: 0, required: 0, fromSap: false };
          weeks[w].qty += l.qty;
          weeks[w].fromSap ||= l.fromSap;
        }
      }
      for (const w of Object.values(weeks)) w.required = requiredForShipment(w.qty, orderQty, totalReq);
      // received fabric covers the earliest shipment week first
      const received = (f.fabric_receipts ?? []).reduce((t, r) => t + Number(r.qty), 0);
      let left = Math.max(0, received);
      for (const w of Object.keys(weeks).sort()) {
        const c = Math.min(weeks[w].required, left);
        left -= c;
        Object.assign(weeks[w], { covered: c, short: Math.max(0, weeks[w].required - c) });
      }
      const balance = Math.max(0, Math.round((totalReq - received) * 1000) / 1000);
      rows.push({ received, balance, id: f.id, styleName: s.sap_name, material: f.material, description: f.description, colorCode: f.color_code,
        linkedCodes: codes, unlinked: codes.length === 0, unit: f.unit, orderQty, required: Number(f.required), excess: Number(f.excess),
        leftover: Number(f.leftover), totalReq, weeks });
    }
  }
  return { rows, weeks: [...allWeeks].sort() };
}

export function buildShipmentRows(order) {
  const rows = [];
  for (const s of order.styles) for (const p of s.pos) for (const it of p.po_items) {
    const byColor = new Map();
    for (const q of it.po_item_qty) {
      const r = byColor.get(q.color_code) ?? { colorCode: q.color_code, colorDesc: q.color_desc, price: q.price === null ? null : Number(q.price), qty: 0 };
      r.qty += Number(q.qty);
      byColor.set(q.color_code, r);
    }
    for (const c of byColor.values()) {
      rows.push({ soNo: order.so_no, season: p.season, styleNo: p.style_no ?? null, styleName: s.sap_name, styleId: s.id, formName: p.form_name ?? null,
        poNo: p.po_no, itemNo: it.item_no, poItemId: it.id, country: it.country, ihod: it.ihod, priority: it.priority ?? null, ...c });
    }
  }
  const k = (r) => `${r.ihod ?? '9999'}|${r.poNo}|${r.itemNo}|${r.colorCode}`;
  return rows.sort((a, b) => k(a).localeCompare(k(b)));
}
