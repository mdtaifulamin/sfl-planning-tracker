// styledExcel.js — paints the layouts from lib/sheetLayout.js into a formatted .xlsx with ExcelJS (colors, merged cells, number formats,
// frozen panes, filter, print setup). ExcelJS (vendor/exceljs.min.js, ~0.9 MB) is loaded only when a download is made.
// Custom reports add: row kinds 'info' (grey italic header / footer lines), 'section' (bold heading) and 'sub' (bold subtotal), per-row
// formats (row.fmts), outline levels (row.outline, for folding groups), a grey tone (DIV0 '–'), and sheets without a filter row.
// Depends on: vendor/exceljs.min.js (window.ExcelJS). Used by: Shipments page (download), custom reports (src/lib/customReports/excel.js).

const NAVY = 'FF1F4E79', BLUE = 'FF2E75B6', GREEN = 'FF548235', LIGHT_BLUE = 'FFDDEBF7', LIGHT_GREEN = 'FFE2EFDA', GREY = 'FFF2F2F2', LINE = 'FFC9CCD1';
// dateLong / pct0 / pct1: the custom reports' screen formats ("05 Dec 2026", "50%", "55.5%"); the others are the Shipments file's
const FORMATS = { int: '#,##0', dec1: '#,##0.0', dec2: '#,##0.00', date: 'dd-mmm-yy', pct: '0.0%', dateLong: 'dd mmm yyyy', pct0: '0%', pct1: '0.0%' };
const DATE_FMTS = new Set(['date', 'dateLong']);
const PLAIN_KINDS = new Set(['info', 'section']);   // text lines above / below a table: no border, no number format
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: LINE } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

let loading = null;
/** loads vendor/exceljs.min.js once; resolves with window.ExcelJS */
export function loadExcelJS() {
  if (globalThis.ExcelJS) return Promise.resolve(globalThis.ExcelJS);
  loading ??= new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src: new URL('../../vendor/exceljs.min.js', import.meta.url).href, onload: () => resolve(globalThis.ExcelJS), onerror: () => { loading = null; reject(new Error('Could not load the Excel library')); } });
    document.head.append(s);
  });
  return loading;
}

const toDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : v);

function paintSheet(ws, L) {
  ws.columns = L.widths.map((w) => ({ width: w }));
  L.rows.forEach((row, ri) => {
    const fmtOf = (c) => row.fmts?.[c] ?? L.colFormats[c];
    const r = ws.addRow(row.values.map((v, c) => (row.kind === 'gap' ? null : DATE_FMTS.has(fmtOf(c)) ? toDate(v) : (v === '' ? null : v))));
    if (row.outline) r.outlineLevel = row.outline;
    for (const [c, fx] of Object.entries(row.formulas ?? {})) r.getCell(Number(c) + 1).value = { formula: fx.formula, result: fx.result };   // live formulas, with the app's figure as the shown result
    if (row.kind === 'gap') { r.height = 7; return; }
    r.height = row.kind === 'title' ? 24 : row.kind === 'header' ? 32 : 16;
    row.values.forEach((_, c) => {
      const cell = r.getCell(c + 1);
      const fmt = PLAIN_KINDS.has(row.kind) ? null : FORMATS[fmtOf(c)];
      if (fmt && row.kind !== 'title' && row.kind !== 'header' && row.kind !== 'band') cell.numFmt = fmt;
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = box;
      cell.alignment = { vertical: 'middle', horizontal: fmt ? 'right' : 'left' };
      const right = L.splitCol !== null && c >= L.splitCol;
      const groupEdge = L.groupStarts?.includes(c) ? { left: { style: 'medium', color: { argb: NAVY } } } : null;
      if (L.splitCol !== null && c === L.splitCol) cell.border = { ...box, left: { style: 'medium', color: { argb: NAVY } } };
      if (row.kind === 'title') {
        cell.fill = solid(NAVY); cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } }; cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }; cell.border = {};
      } else if (row.kind === 'band') {
        cell.fill = solid(row.fills?.[c] ?? (right ? GREEN : BLUE)); cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (row.kind === 'header') {
        cell.fill = solid(row.fills?.[c] ?? (right ? LIGHT_GREEN : LIGHT_BLUE)); cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: right ? 'FF375623' : NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      } else if (row.kind === 'total') {
        cell.fill = solid(LIGHT_BLUE); cell.font = { name: 'Calibri', size: 10, bold: true };
        cell.border = { ...cell.border, top: { style: 'medium', color: { argb: NAVY } } };
      } else if (row.kind === 'sub') {
        cell.fill = solid('FFF3F6FA'); cell.font = { name: 'Calibri', size: 10, bold: true };
      } else if (row.kind === 'info') {
        cell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF5B6B80' } }; cell.border = {}; cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (row.kind === 'section') {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: NAVY } }; cell.border = {}; cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (row.kind === 'trim' && right) {
        cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF7B8794' } };
      }
      if (row.zebra && row.kind === 'line') cell.fill = solid('FFF7F9FC');
      if (row.fill && row.kind === 'line') cell.fill = solid(row.fill);   // a highlighted line (e.g. a style whose qty changed)
      if (groupEdge && row.kind !== 'title') cell.border = { ...cell.border, ...groupEdge };
      const tone = row.tones?.[c];
      if (tone === 'grey') cell.font = { ...cell.font, color: { argb: 'FF7B8794' } };   // DIV0 '–' and other not-a-number cells
      else if (tone) cell.font = { ...cell.font, bold: tone === 'red', color: { argb: tone === 'red' ? 'FFC00000' : 'FF2E7D32' } };
    });
  });
  // title / band merges only; SO + Style are written on every line (never merged), light grey and bold
  for (const [r1, c1, r2, c2] of L.merges) ws.mergeCells(r1 + 1, c1 + 1, r2 + 1, c2 + 1);
  L.rows.forEach((row, r) => {
    if ((row.kind !== 'line' && row.kind !== 'trim') || L.plain) return;
    for (const c of [1, 2]) { const cell = ws.getCell(r + 1, c); cell.fill = solid(GREY); cell.font = { name: 'Calibri', size: 10, bold: true }; cell.alignment = { vertical: 'middle', horizontal: 'left' }; }
  });
  ws.views = [{ state: 'frozen', xSplit: L.freeze.cols, ySplit: L.freeze.rows, showGridLines: false }];
  if (L.filterRow !== null && L.filterRow !== undefined) ws.autoFilter = { from: { row: L.filterRow + 1, column: 1 }, to: { row: L.filterRow + 1, column: L.widths.length } };
  if (L.rows.some((row) => row.outline)) ws.properties.outlineProperties = { summaryBelow: true, summaryRight: false };   // subtotal under its group
  ws.pageSetup = { orientation: L.print.landscape ? 'landscape' : 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  if (L.print.repeatRows) ws.pageSetup.printTitlesRow = `${L.print.repeatRows[0]}:${L.print.repeatRows[1]}`;
}

/** @param {object} ExcelJS the library @param {object[]} layouts from sheetLayout.js @returns the ExcelJS workbook */
export function buildWorkbook(ExcelJS, layouts) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Planning Tracker';
  for (const L of layouts) paintSheet(wb.addWorksheet(L.name.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet', { properties: { defaultRowHeight: 16 } }), L);
  return wb;
}

/** @returns {Promise<Blob>} the formatted .xlsx */
export async function styledWorkbookBlob(layouts) {
  const ExcelJS = await loadExcelJS();
  const buf = await buildWorkbook(ExcelJS, layouts).xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
