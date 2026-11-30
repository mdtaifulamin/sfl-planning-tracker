// importRows.js — turns parsed files into the row shapes the database stores.
// groupImport: SAP lines + price lines + fabric booking -> one SO with styles, lines (with net price) and fabrics.
// poRows: a parsed PO (+ planner corrections) -> po / items / qty rows; read_qty keeps what the PDF said.
// Depends on: nothing. Used by: db.js saveImport / savePo, import wizard, PO review page.

/** @param {{sapLines:object[], priceLines:object[], fabrics:object[]}} p */
export function groupImport({ sapLines, priceLines, fabrics }) {
  const errors = [];
  const sos = [...new Set([...sapLines, ...fabrics].map((r) => r.so))];
  if (sos.length > 1) errors.push(`Files contain more than one SO: ${sos.join(', ')}`);
  const price = new Map(priceLines.map((p) => [`${p.so}|${p.sapItem}`, p.netPrice]));
  const styles = new Map();
  const styleOf = (name) => {
    if (!styles.has(name)) styles.set(name, { sapName: name, lines: [], fabrics: [] });
    return styles.get(name);
  };
  for (const l of sapLines) {
    styleOf(l.styleName).lines.push({
      sap_item: l.sapItem, material: l.material, color_label: l.colorLabel, color_code: l.colorCode,
      size: l.size, po_no: l.poNo, qty: l.qty, delivery_date: l.deliveryDate,
      // no price file this time -> leave saved prices untouched (no net_price key at all)
      ...(priceLines.length ? { net_price: price.get(`${l.so}|${l.sapItem}`) ?? null } : {}),
    });
  }
  for (const f of fabrics) {
    if (!styles.has(f.styleName)) { errors.push(`Fabric booking style "${f.styleName}" is not in the ship-date file`); continue; }
    styleOf(f.styleName).fabrics.push({
      material: f.material, grey_material: f.greyMaterial, description: f.description, dia: f.dia,
      unit: f.unit, required: f.required, excess: f.excess, color_code: f.colorCode,
    });
  }
  return { so: sos[0] ?? '', styles: [...styles.values()], errors: [...new Set(errors)] };
}

/** @param {object} doc PoDoc @param {Record<string, number>} [corrections] key "<itemNo>|<colorCode>|<size>" */
export function poRows(doc, corrections = {}) {
  return {
    po: { po_no: doc.poNo, created_on: doc.createdOn, season: doc.season, total_qty: doc.totalQty, total_value: doc.totalValue,
      style_no: doc.items[0]?.styleNo ?? null, form_name: doc.formName || null },
    items: doc.items.map((it) => ({
      item_no: it.itemNo, address: it.address, country: it.country, ihod: it.ihod,
      qty: it.colors.flatMap((c) => Object.entries(c.sizes).map(([size, readQty]) => {
        const k = `${it.itemNo}|${c.code}|${size}`;
        return { color_code: c.code, color_desc: c.desc, size, qty: k in corrections ? corrections[k] : readQty, read_qty: readQty, price: c.price };
      })),
    })),
  };
}
