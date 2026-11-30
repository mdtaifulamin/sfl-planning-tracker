// views.js — the numbers behind the Fabric view and the Shipment view, built from a saved order.
// Fabric: per style + fabric → linked colors, order qty, total required, and per IHOD week the qty and
//   fabric required (PO PDF quantities through the color links; SAP dates when no PDF is linked yet).
// Shipment: one row per PO item + color with country, IHOD, price, qty and priority, sorted by IHOD.
// Depends on: fabricCalc, orderData. Used by: fabricView.js, shipmentView.js.
import { totalRequired, fabricOrderQty, requiredForShipment, weekStart } from './fabricCalc.js';
import { orderToParsed } from './orderData.js';

export function buildFabricRows(order) {
  const { sapLines } = orderToParsed(order);
  const rows = [];
  const allWeeks = new Set();
  for (const s of order.styles) {
    const links = s.color_links ?? [];
    const poIdsFor = (code) => new Set(links.filter((l) => l.target_kind === 'po' && l.sap_color_code === code).map((l) => l.target_ref));
    for (const f of s.fabrics) {
      const codes = [...new Set(links.filter((l) => l.target_kind === 'fabric' && l.target_ref === f.id).map((l) => l.sap_color_code))].sort();
      const orderQty = fabricOrderQty(codes, sapLines, s.sap_name);
      const totalReq = totalRequired({ required: Number(f.required), excess: Number(f.excess), leftover: Number(f.leftover) });
      const weeks = {};
      const add = (ihod, qty, fromSap) => {
        if (!ihod || !qty) return;
        const w = weekStart(ihod);
        allWeeks.add(w);
        weeks[w] ??= { qty: 0, required: 0, fromSap: false };
        weeks[w].qty += qty;
        weeks[w].fromSap ||= fromSap;
      };
      for (const code of codes) {
        const ids = poIdsFor(code);
        if (ids.size) {
          for (const p of s.pos) for (const it of p.po_items) for (const q of it.po_item_qty) {
            if (ids.has(`${p.po_no}|${q.color_code}`)) add(it.ihod, Number(q.qty), false);
          }
        } else {
          for (const l of sapLines) if (l.styleName === s.sap_name && l.colorCode === code) add(l.deliveryDate, l.qty, true);
        }
      }
      for (const w of Object.values(weeks)) w.required = requiredForShipment(w.qty, orderQty, totalReq);
      rows.push({ id: f.id, styleName: s.sap_name, material: f.material, description: f.description, colorCode: f.color_code,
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
