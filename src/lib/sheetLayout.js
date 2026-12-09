// sheetLayout.js — the Excel look of the downloaded shipment week sheet, as plain data (no library): rows with a kind
// (title / band / header / line / trim / total / gap), number formats per column, column widths, SO + Style repeated on every line (no merged cells, so sorting and filtering keep them)
// down each style block, frozen rows/columns, filter row and print setup. styledExcel.js paints it with ExcelJS.
// Input: the grids from weekSheetGrid.js (weekSheetGrid / pendingFabricGrid). Depends on: nothing. Used by: Shipments page (download).

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const OPEN_LIMIT = 0.5;

const SHIPMENT_COLS = 11;            // SO … Remarks (columns 0–10); the fabric half starts at column 11 (Unit)
const FMT = ['', '', '', '', '', 'int', 'int', 'int', '', '', '', '', '', 'dec2', 'dec2', 'dec2', 'dec2', 'dec2', 'int', 'int', 'int', '', 'date', ''];
const WIDTHS = [7, 18, 12, 21, 12, 10, 9, 9, 9, 9, 16, 6, 40, 12, 12, 11, 10, 11, 11, 10, 10, 18, 22, 10];
const BALANCE_COLS = [17, 20];       // Deli. Bal, Cut Bal: red while open, green when done
// column letters of the formulas (0-based column index → A, B, …)
const L = (c) => String.fromCharCode(65 + c);
const COL = { order: 5, scan: 6, short: 7, unit: 11, cons: 13, fabric: 14, recv: 15, adj: 16, deli: 17, colorQty: 18, cutQty: 19, cutBal: 20 };
const r3 = (n) => Math.round(n * 1000) / 1000;
const num = (v) => typeof v === 'number';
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

  // Formulas, so the file keeps working when someone edits a number in Excel. A formula is only written when it gives exactly
  // the figure the app shows; otherwise the plain value stays.
  let block = [];
  const rowFormulas = (xr, v) => {
    const f = {};
    const adj = num(v[COL.adj]) ? v[COL.adj] : 0;   // Deli. Bal = Fabric QTY - Received - Bal. adj. (blank = 0)
    if (num(v[COL.fabric]) && num(v[COL.recv]) && num(v[COL.deli]) && r3(v[COL.fabric] - v[COL.recv] - adj) === v[COL.deli]) f[COL.deli] = { formula: `ROUND(${L(COL.fabric)}${xr}-${L(COL.recv)}${xr}-N(${L(COL.adj)}${xr}),3)`, result: v[COL.deli] };
    if (num(v[COL.colorQty]) && num(v[COL.cutQty]) && num(v[COL.cutBal]) && r3(v[COL.colorQty] - v[COL.cutQty]) === v[COL.cutBal]) f[COL.cutBal] = { formula: `ROUND(${L(COL.colorQty)}${xr}-${L(COL.cutQty)}${xr},3)`, result: v[COL.cutBal] };
    if (num(v[COL.cons]) && num(v[COL.fabric]) && num(v[COL.colorQty]) && v[COL.colorQty] > 0 && r3((v[COL.fabric] / v[COL.colorQty]) * 12) === v[COL.cons]) f[COL.cons] = { formula: `ROUND(${L(COL.fabric)}${xr}/${L(COL.colorQty)}${xr}*12,3)`, result: v[COL.cons] };
    return f;
  };
  const totalFormulas = (xr, v, b) => {
    const f = {};
    if (!b.length) return f;
    const a = b[0].xr, z = b.at(-1).xr, rng = (c) => `${L(c)}${a}:${L(c)}${z}`;
    const sum = (c, items) => items.reduce((t, x) => t + (num(x.values[c]) ? x.values[c] : 0), 0);
    for (const c of [COL.order, COL.scan, COL.short]) if (num(v[c]) && r3(sum(c, b)) === v[c]) f[c] = { formula: `SUM(${rng(c)})`, result: v[c] };
    const kg = b.filter((x) => x.kind === 'line' && num(x.values[COL.fabric]));  // kg fabrics only, pieces (collar, cuff) are not in the totals
    const ranges = (c) => kg.reduce((out, x) => { const last = out.at(-1); if (last && last.to === x.xr - 1) last.to = x.xr; else out.push({ from: x.xr, to: x.xr }); return out; }, [])
      .map((g) => (g.from === g.to ? `${L(c)}${g.from}` : `${L(c)}${g.from}:${L(c)}${g.to}`)).join(',');
    for (const c of [COL.fabric, COL.recv, COL.adj, COL.deli]) if (kg.length && num(v[c]) && r3(sum(c, kg)) === v[c]) f[c] = { formula: `SUM(${ranges(c)})`, result: v[c] };
    const first = b.filter((x) => x.colorFirst);                                 // each colour once
    for (const c of [COL.colorQty, COL.cutQty]) if (num(v[c]) && first.length && r3(sum(c, first)) === v[c]) f[c] = { formula: first.map((x) => `${L(c)}${x.xr}`).join('+'), result: v[c] };
    if (num(v[COL.cutBal]) && f[COL.colorQty] && f[COL.cutQty] && r3(v[COL.colorQty] - v[COL.cutQty]) === v[COL.cutBal]) f[COL.cutBal] = { formula: `ROUND(${L(COL.colorQty)}${xr}-${L(COL.cutQty)}${xr},3)`, result: v[COL.cutBal] };
    return f;
  };
  for (let i = 2; i < main.grid.length; i++) {
    const m = main.meta[i];
    const values = [...main.grid[i]];
    const xr = rows.length + 1;                                                  // the Excel row this one will be
    const tones = values.map((v, c) => (BALANCE_COLS.includes(c) && typeof v === 'number' ? (v > OPEN_LIMIT ? 'red' : 'green') : null));
    const formulas = m.kind === 'total' ? totalFormulas(xr, values, block) : rowFormulas(xr, values);
    rows.push({ kind: m.kind, values, tones, formulas });
    if (m.kind === 'line' || m.kind === 'trim') block.push({ xr, values, kind: m.kind, colorFirst: m.colorFirst });
    if (m.kind === 'total') {
      block = [];
      if (i < main.grid.length - 1) rows.push({ kind: 'gap', values: blank() });
    }
  }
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

/** Excel look of the "Delivery balance" sheet: title, header, fabric rows (trims in grey italics), style totals; Deli. Bal in red */
export function deliveryBalanceLayout(d) {
  const rows = d.grid.map((values, i) => {
    const kind = d.meta[i].kind;
    const tones = []; if ((kind === 'line' || kind === 'trim' || kind === 'total') && Number(values[7]) > 0.5) tones[7] = 'red';
    return { kind, values: [...values], tones };
  });
  return {
    name: d.name, rows, merges: [[0, 0, 0, d.grid[1].length - 1]], colFormats: ['', '', '', '', 'dec2', 'dec2', 'dec2', 'dec2', ''], widths: [8, 20, 6, 50, 13, 13, 11, 13, 10],
    freeze: { rows: 2, cols: 2 }, filterRow: 1, splitCol: 2,
    print: { landscape: false, repeatRows: [1, 2], fitWidth: true },
  };
}

/** Excel look of the New booking file: title, header, one row per style (changed qty highlighted yellow), total */
export function bookingLayout(d) {
  const rows = d.grid.map((values, i) => ({ kind: d.meta[i].kind, values: [...values], fill: d.meta[i].changed ? 'FFFFF2CC' : null, tones: d.meta[i].changed ? { 9: 'red', 13: 'red' } : [] }));
  return {
    name: d.name, rows, merges: [[0, 0, 0, d.grid[1].length - 1]],
    colFormats: ['', '', '', '', '', '', 'date', '', '', 'int', '', 'date', 'dec2', ''], widths: [10, 8, 11, 20, 13, 11, 13, 10, 11, 10, 9, 11, 8, 32],
    freeze: { rows: 2, cols: 0 }, filterRow: 1, splitCol: null, plain: true,
    print: { landscape: true, repeatRows: [1, 2], fitWidth: true },
  };
}

/** Excel look of the one-PO fabric sheet (Fabric tab download): title, header, rows (pieces in grey italics), total; open balance in red */
export function poFabricLayout(d) {
  const rows = d.grid.map((values, i) => {
    const kind = d.meta[i].kind;
    const tones = []; if ((kind === 'line' || kind === 'trim' || kind === 'total') && Number(values[11]) > 0.005) tones[11] = 'red';
    return { kind, values: [...values], tones };
  });
  return {
    name: d.name, rows, merges: [[0, 0, 0, d.grid[1].length - 1]], colFormats: ['', '', '', '', 'date', '', 'int', '', '', 'dec2', 'dec2', 'dec2'],
    widths: [18, 12, 8, 14, 11, 7, 10, 6, 50, 12, 12, 12], freeze: { rows: 2, cols: 1 }, filterRow: 1, splitCol: 7, plain: true,
    print: { landscape: true, repeatRows: [1, 2], fitWidth: true },
  };
}
