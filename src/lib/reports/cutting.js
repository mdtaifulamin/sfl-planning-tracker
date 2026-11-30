// cutting.js — reads the "Daily cutting summary report": per SO + style + color the running totals
// Total Cutting and Total Input (sewing input, used only as a helper). SO / buyer / style are written only on the
// first row of a block and carried down; SO is printed as its last digits (e.g. 3525). Depends on: grid, normalize, colorCode.
import { findRow, col, text, num, dateNear } from './grid.js';
import { normalizeSo } from '../normalize.js';
import { extractColorCode } from '../colorCode.js';

export function parseCutting(grid) {
  const h = findRow(grid, (r) => r[0] === 'buyer' && r[1] === 'so');
  if (h < 0) throw new Error('Not a cutting summary report (no Buyer / SO header)');
  const head = grid[h], sub = grid[h + 1] ?? [];
  const need = (row, n) => { const i = col(row, n); if (i < 0) throw new Error(`Missing column: ${n}`); return i; };
  const ix = { so: need(head, 'SO'), style: need(head, 'Style'), color: need(head, 'Color'), order: need(head, 'Order Qty'),
    cut: need(sub, 'Total Cutting'), input: need(sub, 'Total Input') };
  const day = dateNear(grid, 'Production Date');
  const out = [];
  let so = null, style = null;
  for (const r of grid.slice(h + 2)) {
    if (!r) continue;
    const first = text(r[0]).toLowerCase();
    if (first === 'total' || first === 'grand total') { so = null; style = null; continue; }
    if (text(r[ix.so])) so = normalizeSo(typeof r[ix.so] === 'number' ? r[ix.so] : text(r[ix.so]));
    if (text(r[ix.style])) style = text(r[ix.style]);
    const colorCode = extractColorCode(typeof r[ix.color] === 'number' ? r[ix.color] : text(r[ix.color]));
    if (!so || !style || !colorCode) continue;
    out.push({ source: 'cutting', day, so, soIsSuffix: so.length < 8, styleName: style, colorCode, part: null, partName: null,
      orderQty: num(r[ix.order]), values: { cut_total: num(r[ix.cut]), sew_input_report: num(r[ix.input]) } });
  }
  return out;
}
