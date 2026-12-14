// weekSheetGrid.js — turns the week sheet (shipmentSheet.buildWeekSheet) into rows for an Excel file in the owner's layout:
// the main sheet ("Shipment Schedule", sheet named by the Monday, e.g. 7-Dec) and the pending-fabric sheet ("Fabrics").
// Corrections and typed values are already in the numbers. Depends on: nothing. Used by: Shipments page (download button).

import { withPart, fabricPart } from './fabricPart.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
const HEAD = ['SO', 'Style', 'PO', 'Destination', 'Style Number', 'Order qty', 'Scan qty', 'Short Qty', 'TR', 'Line Number', 'Remarks', 'Unit', 'Fabric color',
  'Fabric consumption', 'Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal', 'Colorwise qty', 'Cut Qty', 'Cut Bal', 'Remarks', 'Fab. Del. Date', 'Item'];
const OPEN_LIMIT = 0.5;

const soShort = (so) => { const s = String(so ?? '').replace(/^3000/, ''); return /^\d+$/.test(s) ? Number(s) : s; };
const blank = (v) => (v === null || v === undefined ? '' : v);

/** Sheet name: the Monday as 7-Dec, or Dec-2026 for a month. */
export function periodSheetName(period, mode) {
  if (mode === 'month') return `${MON[Number(period.slice(5, 7)) - 1]}-${period.slice(0, 4)}`;
  const { m, d } = parts(period);
  return `${d}-${MON[m]}`;
}

/** @returns {{name:string, grid:any[][], meta:{kind:'title'|'header'|'line'|'trim'|'total', block:number}[]}} meta[i] describes grid[i] (used by sheetLayout for the Excel look) */
export function weekSheetGrid(sheet, period, mode = 'week') {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shortDate = (iso) => `${iso.slice(8, 10)}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(2, 4)}`;
  const grid = [['Shipment Schedule', ...Array(HEAD.length - 1).fill('')], HEAD];
  const meta = [{ kind: 'title', block: -1 }, { kind: 'header', block: -1 }];
  for (const [bi, b] of sheet.blocks.entries()) {
    const colors = new Set();   // the first fabric row of each colour carries that colour's Colorwise / Cut qty (the total counts it once)
    // like the owner's sheet: the lines (PO, country, order qty ...) go down the left, the cumulative fabric rows down the right of the same rows
    for (let i = 0; i < Math.max(b.lines.length, b.fabrics.length); i++) {
      const lb = b.lines[i], f = b.fabrics[i];
      const left = lb ? [lb.line.poNo, lb.line.destination, blank(lb.line.styleNo), lb.line.orderQty, blank(lb.note.scanQty), blank(lb.note.shortQty), lb.note.tr, lb.note.lineNumber, lb.note.remarks] : Array(9).fill('');
      const right = f ? [f.unit, withPart(f.description) || f.material, blank(f.consumption), f.fabricQty, f.received, f.adjust ? f.adjust : '', f.deliBal, blank(f.colorQty), blank(f.cutQty), blank(f.cutBal), f.cuttingStatus, f.expectedFrom && f.expected && f.expectedFrom < f.expected ? `${shortDate(f.expectedFrom)} – ${shortDate(f.expected)}` : f.expected ?? '', f.itemType] : Array(13).fill('');
      grid.push([soShort(b.soNo), b.styleName, ...left, ...right]);
      const colorFirst = !!f && !f.isTrim && !colors.has(f.color) && !!colors.add(f.color);
      meta.push({ kind: f?.isTrim ? 'trim' : 'line', block: bi, colorFirst });
    }
    const t = b.total;
    grid.push(['', `${b.styleName} Total`, '', b.merchandiser, '', t.orderQty, t.scanQty, t.shortQty, '', '', '', '', '', '', t.fabricQty, t.received, t.adjust || '', t.deliBal, t.colorQty, t.cutQty, t.cutBal, '', '', '']);
    meta.push({ kind: 'total', block: bi });
  }
  return { name: periodSheetName(period, mode), grid, meta };
}

/** Fabric rows that still have a balance, summed per SO + style + fabric color. @returns {{name:'Fabrics', grid:any[][]}} */
export function pendingFabricGrid(sheet, period, mode, buyer) {
  const title = mode === 'month' ? `Shipment: ${periodSheetName(period, 'month')}, Buyer: ${buyer}`
    : (() => { const { y, m, d } = parts(period); return `Shipment: ${d}-${MON[m]}'${String(y).slice(2)}, Buyer: ${buyer}`; })();
  const sums = new Map();
  for (const b of sheet.blocks) {
    for (const f of b.fabrics) {   // already cumulative per fabric + color
      if (f.isTrim || f.deliBal <= OPEN_LIMIT) continue;
      const k = `${b.soNo}|${b.styleName}|${f.description || f.material}`;
      const e = sums.get(k) ?? { so: soShort(b.soNo), style: b.styleName, fabric: f.description || f.material, qty: 0, due: '' };
      e.qty += f.deliBal;
      if (f.expected && f.expected > e.due) e.due = f.expected;
      sums.set(k, e);
    }
  }
  const rows = [...sums.values()].sort((a, b) => String(a.so).localeCompare(String(b.so)) || a.style.localeCompare(b.style) || a.fabric.localeCompare(b.fabric))
    .map((e) => [e.so, e.style, e.fabric, Math.round(e.qty * 1000) / 1000, e.due]);
  return { name: 'Fabrics', grid: [[title, '', '', '', ''], ['SO', 'Style', 'Fabric color', 'Fabric QTY', 'Del. Date'], ...rows] };
}

/**
 * "Delivery balance" sheet (owner, 8 Dec 2026): every fabric row still to be delivered (Deli. Bal above 0.5, trims too), grouped by style,
 * with the style's total (the fabric unit totals of the main sheet) when that total still has a balance. Styles fully delivered are left out.
 * @returns {{name:'Summary', grid:any[][], meta:{kind:string}[]}}
 */
export function deliveryBalanceGrid(sheet, period, mode, buyer) {
  const title = mode === 'month' ? `Delivery balance: ${periodSheetName(period, 'month')}, Buyer: ${buyer}`
    : (() => { const { y, m, d } = parts(period); return `Delivery balance: shipment ${d}-${MON[m]}'${String(y).slice(2)}, Buyer: ${buyer}`; })();
  const head = ['SO', 'Style', 'Unit', 'Fabric color', 'Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal', 'Item'];
  const grid = [[title, ...Array(head.length - 1).fill('')], head], meta = [{ kind: 'title' }, { kind: 'header' }];
  const sums = { kg: 0, yd: 0, Collar: 0, Neck: 0, Bottom: 0 };   // balance totals at the bottom (owner, 14 Dec 2026): kg, yd, then collar, neck and bottom pieces
  for (const b of sheet.blocks) {
    const open = b.fabrics.filter((f) => f.deliBal > OPEN_LIMIT);
    if (!open.length) continue;
    for (const f of open) {
      grid.push([soShort(b.soNo), b.styleName, f.unit, withPart(f.description) || f.material, f.fabricQty, f.received, f.adjust ? f.adjust : '', f.deliBal, f.itemType ?? '']);
      meta.push({ kind: f.isTrim ? 'trim' : 'line' });
      const unit = String(f.unit ?? '').trim().toUpperCase();
      const part = fabricPart(f.description);
      if (part in sums) sums[part] += f.deliBal;
      else if (unit === 'KG') sums.kg += f.deliBal;
      else if (/^YDS?$/.test(unit)) sums.yd += f.deliBal;
    }
    const t = b.total;
    if (t.deliBal > OPEN_LIMIT) { grid.push(['', `${b.styleName} Total`, '', '', t.fabricQty, t.received, t.adjust || '', t.deliBal, '']); meta.push({ kind: 'total' }); }
  }
  const r3 = (n) => Math.round(n * 1000) / 1000;
  grid.push(Array(head.length).fill('')); meta.push({ kind: 'gap' });
  for (const [label, unit, v] of [['KG balance total', 'KG', sums.kg], ['YD balance total', 'YD', sums.yd], ['Collar balance total', 'PC', sums.Collar], ['Neck balance total', 'PC', sums.Neck], ['Bottom balance total', 'PC', sums.Bottom]]) {
    grid.push(['', label, unit, '', '', '', '', r3(v), '']); meta.push({ kind: 'total' });
  }
  return { name: 'Summary', grid, meta };
}
