// orderData.js — turns a saved order (as db.getOrder returns it) back into the parsed shapes
// (SapLine[], PriceLine[], PoDoc[]) so checks and calculations work the same on saved data.
// PO quantities use the planner's corrected qty, not the raw PDF value.
// Depends on: nothing. Used by: import wizard, PO review, fabric/shipment views.

export function orderToParsed(order) {
  const sapLines = [], priceLines = [], poDocs = [];
  for (const s of order?.styles ?? []) {
    for (const l of s.sap_lines) {
      const line = { so: order.so_no, styleName: s.sap_name, sapItem: l.sap_item, material: l.material, colorLabel: l.color_label,
        colorCode: l.color_code, size: l.size, poNo: l.po_no, qty: Number(l.qty), deliveryDate: l.delivery_date };
      sapLines.push(line);
      if (l.net_price !== null && l.net_price !== undefined) {
        priceLines.push({ so: order.so_no, styleName: s.sap_name, poNo: l.po_no, sapItem: l.sap_item, qty: Number(l.qty), netPrice: Number(l.net_price), deliveryDate: l.delivery_date });
      }
    }
    for (const p of s.pos) {
      poDocs.push({
        poNo: p.po_no, createdOn: p.created_on, season: p.season, formName: p.form_name ?? s.form_name ?? '', totalQty: p.total_qty, totalValue: p.total_value,
        styleName: s.sap_name, warnings: [],
        items: [...p.po_items].sort((a, b) => a.item_no.localeCompare(b.item_no)).map((it) => {
          const colors = new Map();
          for (const q of it.po_item_qty) {
            if (!colors.has(q.color_code)) colors.set(q.color_code, { code: q.color_code, desc: q.color_desc, price: q.price, sizes: {}, total: 0 });
            const c = colors.get(q.color_code);
            c.sizes[q.size] = Number(q.qty);
            c.total += Number(q.qty);
          }
          return { id: it.id, itemNo: it.item_no, address: it.address, country: it.country, ihod: it.ihod, priority: it.priority, styleNo: '', colors: [...colors.values()] };
        }),
      });
    }
  }
  return { sapLines, priceLines, poDocs };
}
