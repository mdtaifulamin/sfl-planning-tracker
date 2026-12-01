// Test helpers: load fixture files into the same plain shapes the browser produces.
// loadSheetRows -> array of row objects (SheetJS sheet_to_json, cellDates, defval null)
// loadPdfItems  -> one array per page of {x, y, str, w} text items (w = text width)
// Used by: every parser test. Depends on: xlsx, pdfjs-dist (dev only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixture = (name) => path.join(here, 'fixtures', name);

export function loadSheetRows(file, sheetName) {
  const wb = XLSX.read(fs.readFileSync(fixture(file)), { cellDates: true });
  const ws = wb.Sheets[sheetName ?? wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: null, raw: true });
}

export function loadSheetGrid(file, sheetName) {
  const wb = XLSX.read(fs.readFileSync(fixture(file)), { cellDates: true });
  const ws = wb.Sheets[sheetName ?? wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
}

export async function loadPdfItems(file) {
  const data = new Uint8Array(fs.readFileSync(fixture(file)));
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    pages.push(tc.items
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({ x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), str: it.str, w: Math.round(it.width) })));
  }
  return pages;
}

export const sum = (rows, key = 'qty') => rows.reduce((s, r) => s + (r[key] ?? 0), 0);

// miniOrder: a hand-made order as db.getOrder returns it (used by shipment risk / sheet tests)
// One style, one color (001), one PO (P1) with one PDF item (00010, IHOD 2026-12-08), 1,000 pcs.
// Fabric F1 needs 1,000 kg; receipts 995 kg on 11-20 and 5 kg more on 11-30 (so 5 kg is still open on 11-25).
export function miniOrder({ itemType, cutDay = [], expected = null, received = [{ qty: 995, posting_date: '2026-11-20' }, { qty: 5, posting_date: '2026-11-30' }] } = {}) {
  return {
    so_no: '30003525', buyer: { last_country: 'Germany' },
    styles: [{
      id: 's1', sap_name: 'PADDY PRO', cut_pct: 4, sew_pct: 3, item_type: itemType,
      sap_lines: [{ po_no: 'P1', color_code: '001', color_label: '001-BLACK', qty: 1000, delivery_date: '2026-12-08' }],
      pos: [{ id: 'p1', po_no: 'P1', po_items: [{ id: 'i1', item_no: '00010', country: 'Germany', ihod: '2026-12-08', priority: null,
        po_item_qty: [{ color_code: '001', color_desc: 'Black', size: 'M', qty: 1000, price: 10 }] }] }],
      color_links: [{ target_kind: 'po', sap_color_code: '001', target_ref: 'P1|001' }, { target_kind: 'fabric', sap_color_code: '001', target_ref: 'F1' }],
      fabrics: [{ id: 'F1', material: 'M1', description: 'SD PIQUE (001 BLACK)', unit: 'KG', required: 1000, excess: 0, leftover: 0, color_code: '001',
        expected_delivery: expected, fabric_receipts: received }],
      daily_progress: cutDay,
    }],
  };
}
