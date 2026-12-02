// sheetLayout.js — the Excel look of the downloaded shipment week sheet, as plain data (no library): rows with a kind
// (title / band / header / line / trim / total / gap), number formats per column, column widths, vertical merges of SO + Style
// down each style block, frozen rows/columns, filter row and print setup. styledExcel.js paints it with ExcelJS.
// Input: the grids from weekSheetGrid.js (weekSheetGrid / pendingFabricGrid). Depends on: nothing. Used by: Shipments page (download).

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const OPEN_LIMIT = 0.5;

const SHIPMENT_COLS = 11;            // SO … Remarks (columns 0–10); the fabric half starts at column 11 (Unit)
const FMT = ['', '', '', '', '', 'int', 'int', 'int', '', '', '', '', '', 'dec2', 'dec2', 'dec2', 'dec2', 'int', 'int', 'int', '', 'date', ''];
const WIDTHS = [7, 18, 12, 21, 12, 10, 9, 9, 9, 9, 16, 6, 40, 12, 12, 11, 11, 11, 10, 10, 18, 12, 10];
const BALANCE_COLS = [16, 19];       // Deli. Bal, Cut Bal: red while open, green when done
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

const periodLabel = (period, mode) => (mode === 'month'
  ? `${LONG[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`
  : `week of ${Number(period.slice(8, 10))}-${MON[Number(period.slice(5, 7)) - 1]}-${period.slice(0, 4)}`);

/**
 * @param {{name:string, grid:any[][], meta:{kind:string,block:number}[]}} main weekSheetGrid(...) result
 * @param {{period:string, mode:'week'|'month', buyer:string, lines:number, pcs:number}} info
 */
export function weekSheetLayout(main, { period, mode = 'week', buyer = '', lines = 0, pcs = 0 }) {
  const width = main.grid[1].length;
  const blank = () => Array(width).fill('');
  const rows = [];
  const merges = [];
  const title = [`Shipment Schedule — ${periodLabel(period, mode)}${buyer ? ` · Buyer: ${buyer}` : ''} · ${lines} lines · ${fmtInt(pcs)} pcs`, ...Array(width - 1).fill('')];
  const band = blank(); band[0] = 'Shipment lines'; band[SHIPMENT_COLS] = 'Fabric (one row per fabric, cumulative)';
  rows.push({ kind: 'title', values: title }, { kind: 'band', values: band }, { kind: 'header', values: [...main.grid[1]] });
  merges.push([0, 0, 0, width - 1], [1, 0, 1, SHIPMENT_COLS - 1], [1, SHIPMENT_COLS, 1, width - 1]);

  let blockFirst = -1, blockLast = -1;
  const closeBlock = () => { if (blockFirst >= 0 && blockLast > blockFirst) merges.push([blockFirst, 0, blockLast, 0], [blockFirst, 1, blockLast, 1]); blockFirst = blockLast = -1; };
  for (let i = 2; i < main.grid.length; i++) {
    const m = main.meta[i];
    if (m.kind === 'line' || m.kind === 'trim') {
      if (blockFirst < 0) blockFirst = rows.length;
      blockLast = rows.length;
    }
    const values = [...main.grid[i]];
    const tones = values.map((v, c) => (BALANCE_COLS.includes(c) && typeof v === 'number' ? (v > OPEN_LIMIT ? 'red' : 'green') : null));
    rows.push({ kind: m.kind, values, tones });
    if (m.kind === 'total') {
      closeBlock();
      if (i < main.grid.length - 1) rows.push({ kind: 'gap', values: blank() });
    }
  }
  closeBlock();
  return {
    name: main.name, rows, merges, colFormats: FMT, widths: WIDTHS,
    freeze: { rows: 3, cols: 2 }, filterRow: 2, splitCol: SHIPMENT_COLS,
    print: { landscape: true, repeatRows: [1, 3], fitWidth: true },
  };
}

/** @param {{name:string, grid:any[][]}} pending pendingFabricGrid(...) result */
export function pendingLayout(pending) {
  const [title, header, ...body] = pending.grid;
  const rows = [{ kind: 'title', values: [...title] }, { kind: 'header', values: [...header] }, ...body.map((values) => ({ kind: 'line', values: [...values], tones: [] }))];
  const qty = Math.round(body.reduce((t, r) => t + (Number(r[3]) || 0), 0) * 1000) / 1000;
  if (body.length) rows.push({ kind: 'total', values: ['', 'Total', '', qty, ''] });
  return {
    name: pending.name, rows, merges: [[0, 0, 0, header.length - 1]], colFormats: ['', '', '', 'dec2', 'date'], widths: [8, 20, 46, 13, 12],
    freeze: { rows: 2, cols: 0 }, filterRow: 1, splitCol: null,
    print: { landscape: false, repeatRows: [1, 2], fitWidth: true },
  };
}
