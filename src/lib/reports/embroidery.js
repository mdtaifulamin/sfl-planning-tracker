// embroidery.js — reads the Embroidery daily production report: per SO + style + color + part the running totals
// input (emb in) and delivery (emb out). Style is the short name (e.g. "Paule X") — matched via aliases.
// Depends on: grid, printing (readParts). Used by: daily uploads.
import { findRow, col, num, dateNear, totalUnder } from './grid.js';
import { readParts } from './printing.js';

export function parseEmbroidery(grid) {
  const h = findRow(grid, (r) => r.includes('emb part'));
  if (h < 0) throw new Error('Not an embroidery report (no "Emb Part" header)');
  const head = grid[h], sub = grid[h + 1] ?? [];
  const ix = { so: col(head, 'SO'), style: col(head, 'Style'), mpo: col(head, 'Emb Part'), color: col(head, 'Fabric colour & code', true),
    order: col(head, 'Order qty', true), in: totalUnder(head, sub, 'Input Status'), out: totalUnder(head, sub, 'Delivery Status') };
  for (const [k, v] of Object.entries(ix)) if (v < 0) throw new Error(`Missing column in embroidery report: ${k}`);
  return readParts(grid.slice(h + 2), ix, 'embroidery', dateNear(grid, 'Production Date'), (r) => ({ emb_in: num(r[ix.in]), emb_out: num(r[ix.out]) }));
}
