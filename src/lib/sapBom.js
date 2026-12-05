// sapBom.js — reads the SAP BOM export (one line per style + component: Base quantity, Quantity, UoM, Component) into
// consumption per dozen: how much of each fabric / trim one dozen of the style uses. Pure. Used by: Upload page (saves it),
// Fabric screen, Shipments file sheet (lineFacts) and views.js (fabric per shipment = consumption x qty / 12).

const norm = (s) => String(s ?? '').trim();
const NEEDED = ['Material', 'Material Description', 'Base quantity', 'Quantity', 'Component'];
const headerIndex = (grid) => (grid ?? []).slice(0, 10).findIndex((r) => NEEDED.every((n) => (r ?? []).some((c) => norm(c) === n)));

/** the material number without leading zeros (SAP shows 1500082725, the app keeps 000000001500082725) */
export const materialKey = (m) => norm(m).replace(/^0+(?=\d)/, '');
/** the lookup key of one style + component */
export const consumptionKey = (styleName, material) => `${norm(styleName).toUpperCase().replace(/\s+/g, ' ')}|${materialKey(material)}`;

/** @param {any[][]} grid @returns {boolean} */
export const isSapBom = (grid) => headerIndex(grid) >= 0;

/**
 * @param {any[][]} grid
 * @returns {{rows:{styleName:string, material:string, description:string, unit:string, qtyPerDozen:number}[], styles:string[], skipped:number}}
 */
export function parseSapBom(grid) {
  const hr = headerIndex(grid);
  if (hr < 0) throw new Error('This is not a SAP BOM export (needs Material, Material Description, Base quantity, Quantity and Component columns).');
  const head = grid[hr].map(norm);
  const col = (name, from = 0) => head.indexOf(name, from);
  const cStyle = col('Material Description'), cBase = col('Base quantity'), cQty = col('Quantity'), cComp = col('Component');
  const cUnit = head[cQty + 1] === 'UoM' ? cQty + 1 : -1;
  const cDesc = head.findIndex((h, i) => i > cComp && h.toLowerCase() === 'material description');
  const out = new Map();
  let skipped = 0;
  for (const r of grid.slice(hr + 1)) {
    const styleName = norm(r?.[cStyle]).replace(/\s+/g, ' '), material = materialKey(r?.[cComp]);
    const qty = Number(r?.[cQty]), base = Number(r?.[cBase]) || 12;
    if (!styleName || !material || !Number.isFinite(qty)) { if ((r ?? []).some((c) => norm(c))) skipped++; continue; }
    const k = consumptionKey(styleName, material);
    if (!out.has(k)) out.set(k, { styleName, material, description: norm(r[cDesc]), unit: cUnit >= 0 ? norm(r[cUnit]) : '', qtyPerDozen: 0 });
    const e = out.get(k);
    e.qtyPerDozen = Math.round((e.qtyPerDozen + (qty * 12) / base) * 1e6) / 1e6;
  }
  const rows = [...out.values()];
  return { rows, styles: [...new Set(rows.map((r) => r.styleName))].sort(), skipped };
}

/** saved rows (db) -> Map(consumptionKey -> {qtyPerDozen, unit}) */
export function consumptionMap(saved) {
  return new Map((saved ?? []).map((r) => [consumptionKey(r.style_name, r.material), { qtyPerDozen: Number(r.qty_per_dozen), unit: r.unit ?? '' }]));
}

/** a style's SAP consumption per dozen for one fabric (db.getOrder puts the style's rows on style.sap_consumption), or null */
export function sapConsFor(style, material) {
  const m = materialKey(material);
  const hit = (style?.sap_consumption ?? []).find((r) => materialKey(r.material) === m);
  return hit ? Number(hit.qty_per_dozen) : null;
}
