// checks.js — compares SAP exports with the PO PDFs and lists every disagreement as a Flag.
// Kinds: po_missing_in_price, po_missing_pdf, po_missing_in_sap,
//        qty_differs (PO + color + size totals), date_differs (same totals, different dates).
// Never decides which source is right; the planner reviews each flag.
// Depends on: nothing (works on parsed SapLine / PriceLine / PoDoc). Used by: import wizard, views.

/** @typedef {{kind:string, poNo?:string, colorCode?:string, size?:string, sap?:any, po?:any, message:string}} Flag */

const key = (po, color, size) => `${po}|${color}|${size}`;

function addTo(map, k, date, qty) {
  const e = map.get(k) ?? { total: 0, byDate: {} };
  e.total += qty;
  e.byDate[date] = (e.byDate[date] ?? 0) + qty;
  map.set(k, e);
}

const sameDates = (a, b) => {
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...ks].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
};

/** @param {{sapLines:object[], priceLines:object[], poDocs:object[]}} p @returns {Flag[]} */
export function findMismatches({ sapLines, priceLines, poDocs }) {
  const flags = [];
  const sapPos = new Set(sapLines.map((l) => l.poNo));
  const pricePos = new Set(priceLines.map((l) => l.poNo));
  const pdfPos = new Set(poDocs.map((d) => d.poNo));

  for (const po of sapPos) {
    if (!pricePos.has(po)) flags.push({ kind: 'po_missing_in_price', poNo: po, message: `PO ${po} is in the ship-date file but not in the price file` });
    if (!pdfPos.has(po)) flags.push({ kind: 'po_missing_pdf', poNo: po, message: `PO ${po} has no PO PDF uploaded yet` });
  }
  for (const po of pdfPos) {
    if (!sapPos.has(po)) flags.push({ kind: 'po_missing_in_sap', poNo: po, message: `PO ${po} PDF is not in the SAP ship-date file` });
  }

  const sap = new Map();
  for (const l of sapLines) if (pdfPos.has(l.poNo)) addTo(sap, key(l.poNo, l.colorCode, l.size), l.deliveryDate, l.qty);
  const pdf = new Map();
  for (const d of poDocs) {
    if (!sapPos.has(d.poNo)) continue;
    for (const it of d.items) for (const c of it.colors) for (const [size, qty] of Object.entries(c.sizes)) {
      addTo(pdf, key(d.poNo, c.code, size), it.ihod, qty);
    }
  }

  for (const k of new Set([...sap.keys(), ...pdf.keys()])) {
    const [poNo, colorCode, size] = k.split('|');
    const s = sap.get(k) ?? { total: 0, byDate: {} };
    const p = pdf.get(k) ?? { total: 0, byDate: {} };
    if (s.total !== p.total) {
      flags.push({ kind: 'qty_differs', poNo, colorCode, size, sap: s.total, po: p.total,
        message: `PO ${poNo} color ${colorCode} size ${size}: SAP ${s.total} pcs, PO PDF ${p.total} pcs` });
    } else if (!sameDates(s.byDate, p.byDate)) {
      flags.push({ kind: 'date_differs', poNo, colorCode, size, sap: s.byDate, po: p.byDate,
        message: `PO ${poNo} color ${colorCode} size ${size}: SAP dates ${JSON.stringify(s.byDate)} vs PO PDF ${JSON.stringify(p.byDate)}` });
    }
  }
  return flags;
}

/** Stable identity of a flag, so a planner's "checked" survives re-running the checks. */
export function flagKey(f) {
  return [f.kind, f.poNo ?? '', f.colorCode ?? '', f.size ?? ''].join('|');
}
