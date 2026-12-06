// newReportExcel.js — the "New in buyer file" Excel, formatted like its window (ExcelJS): navy title, ship-week headings with the
// fabric totals, blue column heads, one block per PO with its cells merged down, green / amber type, numbers with their unit,
// balance red when fabric is still to get. Plus "Detail" (one row per PO × fabric, for filtering) and "By week".
// Depends on: styledExcel (loadExcelJS), lib/newReportLayout, lib/newInPlan. Used by: pages/newDialog.js.
import { loadExcelJS } from './styledExcel.js';
import { newReportLayout } from '../lib/newReportLayout.js';

const NAVY = 'FF1F4E79', LINE = 'FFD9DEE7';
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: LINE } };
const font = (o = {}) => ({ name: 'Calibri', size: 10, ...o });
const TYPE_STYLE = { new: { fill: 'FFE3F4E6', color: 'FF1B6E2A' }, moved: { fill: 'FFFFF1D6', color: 'FF8A5200' } };

function paintReport(ws, L) {
  ws.columns = L.widths.map((width) => ({ width }));
  L.rows.forEach((row) => {
    const r = ws.addRow(row.cells);
    if (row.kind === 'gap') { r.height = 8; return; }
    r.eachCell({ includeEmpty: true }, (cell, c) => {
      const i = c - 1;
      if (row.kind === 'title') { cell.fill = solid(NAVY); cell.font = font({ size: 14, bold: true, color: { argb: 'FFFFFFFF' } }); cell.alignment = { vertical: 'middle', indent: 1 }; return; }
      if (row.kind === 'week') {
        cell.font = i < 5 ? font({ size: 12, bold: true, color: { argb: 'FF1D2433' } }) : font({ bold: true, color: { argb: 'FF8A5200' } });
        cell.fill = solid(i < 5 ? 'FFFFFFFF' : 'FFFFF1D6'); cell.alignment = { vertical: 'middle', horizontal: 'left', indent: i < 5 ? 0 : 1 };
        return;
      }
      cell.border = { top: thin, left: thin, right: thin, bottom: row.blockEnd ? { style: 'thin', color: { argb: 'FFB9C2D0' } } : thin };
      if (row.kind === 'header') { cell.fill = solid('FFEEF1F6'); cell.font = font({ bold: true, color: { argb: 'FF3D4556' } }); cell.alignment = { vertical: 'middle', horizontal: i === 5 || i > 6 ? 'right' : 'left' }; return; }
      cell.font = font();
      cell.alignment = { vertical: 'top', horizontal: i === 5 || i > 6 ? 'right' : 'left', wrapText: i === 1 || i === 4 };
      if (i === 0) cell.font = font({ color: { argb: 'FF3D4556' } });
      if (i === 1 && row.cells[1]) { const t = TYPE_STYLE[row.type]; cell.fill = solid(t.fill); cell.font = font({ bold: true, color: { argb: t.color } }); }
      if (i === 3) cell.font = font({ bold: true });
      if (i === 5) cell.numFmt = '#,##0';
      if (i === 6 && row.cells[7] == null) cell.font = font({ italic: true, color: { argb: 'FF6B7385' } });
      if ((i === 7 || i === 8) && row.cells[i] != null) cell.numFmt = row.unit ? `#,##0.00 "${row.unit.replace(/"/g, '')}"` : '#,##0.00';
      if (i === 8 && row.cells[8] != null) {
        const short = row.cells[8] > 0.05;
        cell.font = font({ bold: short, color: { argb: short ? 'FFC00000' : 'FF2E7D32' } });
        if (!short) { cell.value = 0; cell.numFmt = '0'; }
      }
    });
    r.height = row.kind === 'title' ? 28 : row.kind === 'week' ? 22 : row.kind === 'header' ? 20 : row.cells.slice(0, 6).some((v) => typeof v === 'string' && v.includes('\n')) && row.lines === 1 ? 28 : 16;
  });
  for (const [r1, c1, r2, c2] of L.merges) ws.mergeCells(r1 + 1, c1 + 1, r2 + 1, c2 + 1);
  ws.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
  ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
}

function paintTable(ws, grid, widths) {
  ws.columns = widths.map((width) => ({ width }));
  grid.forEach((vals, i) => {
    const r = ws.addRow(vals);
    r.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = font(i === 0 ? { bold: true, color: { argb: 'FFFFFFFF' } } : {});
      if (i === 0) { cell.fill = solid(NAVY); cell.alignment = { vertical: 'middle', wrapText: true }; }
      cell.border = { top: thin, left: thin, right: thin, bottom: thin };
      if (typeof cell.value === 'number') cell.numFmt = Number.isInteger(cell.value) ? '#,##0' : '#,##0.00';
    });
    if (i === 0) r.height = 30;
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: grid[0].length } };
}

/** @returns {Promise<Blob>} */
export async function newReportBlob(rows, { title, when, day, detail, byWeek }) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Planning Tracker';
  paintReport(wb.addWorksheet('New in buyer file'), newReportLayout(rows, { title, when, day }));
  paintTable(wb.addWorksheet('Detail'), detail, [17, 18, 15, 12, 12, 11, 22, 13, 8, 16, 13, 10, 46, 10, 7, 10, 13, 15, 12]);
  paintTable(wb.addWorksheet('By week'), byWeek, [13, 8, 10, 11, 7, 14, 12]);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
