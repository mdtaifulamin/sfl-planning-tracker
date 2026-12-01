// files.js — reads files the planner drops into the browser: Excel → row objects per sheet,
// PDF → text items {x, y, str, w} per page (same shapes the Node tests use).
// Depends on: vendor/xlsx.mjs, vendor/pdf.min.mjs. Used by: import wizard, PO review, daily uploads.
import * as XLSX from '../../vendor/xlsx.mjs';
import * as pdfjs from '../../vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdf.worker.min.mjs', import.meta.url).href;

/** @returns {Promise<Record<string, object[]>>} sheet name -> rows (header row = keys) */
export async function readWorkbook(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  return Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true })]));
}

/** @returns {Promise<Record<string, any[][]>>} sheet name -> grid of cell values (for report layouts) */
export async function readWorkbookGrid(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  return Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true })]));
}

/** @returns {Promise<{x:number,y:number,str:string,w:number}[][]>} */
export async function readPdfItems(file) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    pages.push(tc.items.filter((it) => it.str && it.str.trim())
      .map((it) => ({ x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), str: it.str, w: Math.round(it.width) })));
  }
  return pages;
}

/** @param {Record<string, any[][]>} sheets sheet name -> grid (row 0 = header)  @returns {Blob} an .xlsx file */
export function workbookBlob(sheets) {
  const wb = XLSX.utils.book_new();
  const used = new Set();
  for (const [name, grid] of Object.entries(sheets)) {
    let n = name.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet';
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${n.slice(0, 28)} ${i}`;
    used.add(n.toLowerCase());
    const ws = XLSX.utils.aoa_to_sheet(grid);
    ws['!cols'] = (grid[0] ?? []).map((_, c) => ({ wch: Math.min(40, Math.max(8, ...grid.slice(0, 60).map((r) => String(r[c] ?? '').length))) }));
    XLSX.utils.book_append_sheet(wb, ws, n);
  }
  return new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Saves a Blob to the PC (browser download). */
export function downloadBlob(name, blob) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
