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
