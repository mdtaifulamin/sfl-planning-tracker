// parsePoPdf.js — reads a HUGO BOSS purchase-order PDF (as text items) into a PoDoc.
// Page 1: PO no, creation date, season, form name, total qty/value.
// "PO items" pages: delivery address -> country, then a grid of columns (one per color) with
// Item, IHOD, Style, Color, Color Description, one row per size, Total, Price per unit.
// Values are assigned to the nearest Color column by their centre, so blank cells stay blank.
// An item continuing on the next page is merged. Problems become warnings, never exceptions.
// Depends on: normalize, countries. Used by: PO review page, checks.

import { parseDeNumber, parseDeDate, normalizeSize } from './normalize.js';
import { countryFromAddress } from './countries.js';

/**
 * @typedef {{x:number, y:number, str:string, w?:number}} TextItem
 * @typedef {{code:string, desc:string, price:number|null, sizes:Record<string,number>, total:number}} PoColor
 * @typedef {{itemNo:string, address:string, country:string|null, ihod:string|null, styleNo:string, colors:PoColor[]}} PoItem
 * @typedef {{poNo:string, createdOn:string|null, season:string, formName:string, totalQty:number|null,
 *   totalValue:number|null, items:PoItem[], warnings:string[]}} PoDoc
 */

const LABEL_MAX_X = 120;   // row labels sit at x≈46–63
const VALUE_MIN_X = 160;   // grid values start right of the unit markers ("- PC -")
const centre = (it) => it.x + (it.w ?? it.str.length * 5) / 2;

/** Group text items into rows (top to bottom), tolerating 2px of y jitter. */
function toRows(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 2);
    if (row) row.items.push(it); else rows.push({ y: it.y, items: [it] });
  }
  for (const r of rows) r.items.sort((a, b) => a.x - b.x);
  return rows;
}

const rowText = (r) => r.items.map((i) => i.str.trim()).join(' ').trim();
const labelOf = (r) => r.items.filter((i) => i.x < LABEL_MAX_X).map((i) => i.str.trim()).join(' ').trim();
const valuesOf = (r) => r.items.filter((i) => i.x >= VALUE_MIN_X && !/^-\s.*\s-$/.test(i.str.trim()));

function parseHeader(rows) {
  const all = rows.flatMap((r) => r.items.map((i) => i.str.trim()));
  const poNo = all.find((s) => /^\d{10}$/.test(s)) ?? '';
  const createdOn = parseDeDate(all.find((s) => /^\d{2}\.\d{2}\.\d{4}$/.test(s)) ?? '');
  const brandIdx = rows.findIndex((r) => r.items[0]?.str.trim() === 'Brand');
  let season = '', formName = '';
  if (brandIdx > 0) {
    season = rowText(rows[brandIdx - 1]);
    const formHead = rows[brandIdx].items.find((i) => i.str.trim() === 'Form');
    const below = rows[brandIdx + 1]?.items ?? [];
    if (formHead && below.length) {
      // The name may be one text piece or several ("C" "-" "Parris" "80"): take every piece from the Form column on.
      const first = below.reduce((best, i) => (Math.abs(i.x - formHead.x) < Math.abs(best.x - formHead.x) ? i : best));
      formName = below.filter((i) => i.x >= first.x - 2).map((i) => i.str.trim()).join(' ').replace(/\s+-\s+/g, ' - ').trim();
    }
  }
  let totalQty = null, totalValue = null;
  for (const r of rows) {
    const line = rowText(r);   // joined, so labels split into several text pieces still match
    const q = line.match(/Total Quantity\s+([\d.,]+)/);
    if (q) totalQty = parseDeNumber(q[1]);
    const v = line.match(/Total Value[^\d]*([\d.]+,\d+)/);
    if (v) totalValue = parseDeNumber(v[1]);
  }
  return { poNo, createdOn, season, formName, totalQty, totalValue };
}

function parseItemPage(rows, addressMap) {
  // The label may be one text piece or two ("Delivery" + "address:"), so compare the joined row label.
  const startIdx = rows.findIndex((r) => labelOf(r) === 'Delivery address:');
  if (startIdx < 0) return { address: '', country: null, columns: [] };
  const addrLines = [];
  let i = startIdx;
  for (; i < rows.length; i++) {
    const lab = labelOf(rows[i]);
    if (i > startIdx && lab) break;
    addrLines.push(rows[i].items.filter((it) => it.x >= LABEL_MAX_X).map((it) => it.str.trim()).join(' '));
  }
  const address = addrLines.filter(Boolean).join(', ');
  const country = countryFromAddress(address, addressMap);

  const colorRow = rows.find((r) => labelOf(r) === 'Color');
  if (!colorRow) return { address, country, columns: [] };
  const anchors = valuesOf(colorRow).map(centre);
  const columns = anchors.map(() => ({ sizes: {} }));
  const put = (row, fn) => {
    for (const it of valuesOf(row)) {
      const c = centre(it);
      let best = 0;
      anchors.forEach((a, k) => { if (Math.abs(a - c) < Math.abs(anchors[best] - c)) best = k; });
      fn(columns[best], it.str.trim());
    }
  };

  let inSizes = false;
  for (const row of rows.slice(i)) {
    const lab = labelOf(row);
    if (lab === 'Item') put(row, (col, s) => { col.itemNo = s; });
    else if (lab === 'IHOD') put(row, (col, s) => { col.ihodText = (col.ihodText ?? '') + s; col.ihod = parseDeDate(col.ihodText); });   // a date can arrive as pieces: "2" "2" ".12.2026"
    else if (lab === 'Style') put(row, (col, s) => { col.styleNo = s; });
    else if (lab === 'Color') put(row, (col, s) => { col.code = s; });
    else if (lab === 'Color Description') { put(row, (col, s) => { col.desc = col.desc ? `${col.desc} ${s}` : s; }); inSizes = true; }
    else if (lab === 'Total') { put(row, (col, s) => { col.total = parseDeNumber(s); }); inSizes = false; }
    else if (lab === 'Price per unit') put(row, (col, s) => { col.price = parseDeNumber(s); });
    else if (inSizes && lab) {
      const size = normalizeSize(lab.replace(/^Size\s+/, ''));
      put(row, (col, s) => { col.sizes[size] = parseDeNumber(s); });
    }
  }
  return { address, country, columns };
}

/** @param {TextItem[][]} pages @param {Record<string,string>} [addressMap] @returns {PoDoc} */
export function parsePoPdf(pages, addressMap = {}) {
  const warnings = [];
  const header = parseHeader(toRows(pages[0] ?? []));
  const items = [];
  for (const page of pages.slice(1)) {
    const pageRows = toRows(page);
    // A page can hold several delivery blocks (each starts with a "PO items" heading); pages without one are skipped (Summary pages).
    const starts = pageRows.map((r, k) => (rowText(r) === 'PO items' ? k : -1)).filter((k) => k >= 0);
    const blocks = starts.map((from, n) => pageRows.slice(from, starts[n + 1] ?? pageRows.length));
    for (const rows of blocks) for (const { address, country, columns } of [parseItemPage(rows, addressMap)]) {
    for (const col of columns) {
      if (!col.itemNo || !col.code) continue;
      let item = items.find((it) => it.itemNo === col.itemNo);
      if (!item) {
        item = { itemNo: col.itemNo, address, country, ihod: col.ihod ?? null, styleNo: col.styleNo ?? '', colors: [] };
        items.push(item);
        if (!country) warnings.push(`Item ${col.itemNo}: no country found for address "${address}"`);
      }
      const total = col.total ?? 0;
      const sizeSum = Object.values(col.sizes).reduce((s, n) => s + n, 0);
      if (sizeSum !== total) warnings.push(`Item ${col.itemNo} color ${col.code}: sizes add up to ${sizeSum}, PDF total is ${total}`);
      item.colors.push({ code: col.code, desc: col.desc ?? '', price: col.price ?? null, sizes: col.sizes, total });
    }
    }
  }
  const grand = items.flatMap((it) => it.colors).reduce((s, c) => s + c.total, 0);
  if (header.totalQty !== null && grand !== header.totalQty) {
    warnings.push(`Items add up to ${grand}, PDF Total Quantity is ${header.totalQty}`);
  }
  return { ...header, items, warnings };
}
