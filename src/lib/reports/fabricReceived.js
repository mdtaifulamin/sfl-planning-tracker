// fabricReceived.js — reads the daily "Fabric Received" SAP report: one receipt per material line.
// Subtotal/total rows are skipped. Every movement (101, 102, 301, 302, …) is added with the sign SAP gives it: returns and transfers are already
// negative in the file, so they subtract by themselves. The app never changes a sign.
// Depends on: grid, normalize. Used by: daily uploads.
import { findRow, col, text, num } from './grid.js';
import { normalizeSo, toIsoDate } from '../normalize.js';

/** @returns {{so,styleName,material,description,batch,unit,movement,qty,postingDate}[]} */
export function parseFabricReceived(grid) {
  const h = findRow(grid, (r) => r.includes('sales order') && r.includes('posting date'));
  if (h < 0) throw new Error('Not a fabric received report (no "Sales order" / "Posting Date" header)');
  const head = grid[h];
  const c = (n) => { const i = col(head, n); if (i < 0) throw new Error(`Missing column: ${n}`); return i; };
  const ix = { so: c('Sales order'), style: c('STYLE'), mat: c('Material'), desc: c('Material Description'), batch: c('Batch'),
    unit: c('Unit of Entry'), qty: c('Qty in unit of entry'), mv: c('Movement Type'), date: c('Posting Date') };
  const out = [];
  for (const r of grid.slice(h + 1)) {
    if (!r || !text(r[ix.mat]) || !text(r[ix.so])) continue;
    const movement = text(r[ix.mv]);
    const q = num(r[ix.qty]);
    out.push({ so: normalizeSo(text(r[ix.so])), styleName: text(r[ix.style]), material: normalizeSo(text(r[ix.mat])),
      description: text(r[ix.desc]), batch: text(r[ix.batch]), unit: text(r[ix.unit]), movement,
      qty: q, postingDate: toIsoDate(r[ix.date]) });
  }
  return out;
}
