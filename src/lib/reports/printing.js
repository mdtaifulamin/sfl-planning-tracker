// printing.js — reads the Printing department's daily report: per SO + style + color + part (MPO) the running
// totals received (print in) and delivered (print out). The part's name is on its "Sub Total" row.
// Depends on: grid, normalize, colorCode. Used by: daily uploads.
import { findRow, col, text, num, dateNear, totalUnder } from './grid.js';
import { normalizeSo } from '../normalize.js';
import { extractColorCode } from '../colorCode.js';

export function parsePrinting(grid) {
  const h = findRow(grid, (r) => r.includes('pro. area') && r.some((c) => c.startsWith('color & code')));
  if (h < 0) throw new Error('Not a printing report (no "Color & Code" header)');
  const head = grid[h], sub = grid[h + 1] ?? [];
  const ix = { so: col(head, 'Sales Order'), style: col(head, 'Style'), mpo: col(head, 'MPO'), color: col(head, 'Color & Code', true),
    order: col(head, 'Order Quantity'), in: totalUnder(head, sub, 'Received status'), out: totalUnder(head, sub, 'Delivery Status') };
  for (const [k, v] of Object.entries(ix)) if (v < 0) throw new Error(`Missing column in printing report: ${k}`);
  return readParts(grid.slice(h + 2), ix, 'printing', dateNear(grid, 'Production Date'), (r) => ({ print_in: num(r[ix.in]), print_out: num(r[ix.out]) }));
}

/** shared by printing and embroidery: data rows have a numeric part id; the "Sub Total" row names the part */
export function readParts(rows, ix, source, day, values) {
  const out = [];
  let pending = [];
  for (const r of rows) {
    if (!r) continue;
    const colorText = text(r[ix.color]);
    if (/^sub ?total/i.test(colorText)) {
      const name = text(r[ix.mpo]);
      // the part is job no. + name: two parts can share one job no. (e.g. Front and Back)
      for (const p of pending) { p.partName = name || null; if (name) p.part = `${p.part ?? ''} ${name}`.trim(); }
      pending = [];
      continue;
    }
    const so = text(r[ix.so]);
    const colorCode = extractColorCode(typeof r[ix.color] === 'number' ? r[ix.color] : colorText);
    if (!so || !colorCode || /total/i.test(colorText)) continue;
    const rec = { source, day, so: normalizeSo(typeof r[ix.so] === 'number' ? r[ix.so] : so), soIsSuffix: false, styleName: text(r[ix.style]),
      colorCode, part: text(r[ix.mpo]) || null, partName: null, orderQty: num(r[ix.order]), values: values(r) };
    out.push(rec); pending.push(rec);
  }
  return out;
}
