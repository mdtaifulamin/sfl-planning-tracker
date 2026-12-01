// weekSheetGrid.js — turns the week sheet (shipmentSheet.buildWeekSheet) into rows for an Excel file in the owner's layout:
// the main sheet ("Shipment Schedule", sheet named by the Monday, e.g. 7-Dec) and the pending-fabric sheet ("Fabrics").
// Corrections and typed values are already in the numbers. Depends on: nothing. Used by: Shipments page (download button).

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
const HEAD = ['SO', 'Style', 'PO', 'Destination', 'Style Number', 'Order qty', 'Scan qty', 'Short Qty', 'TR', 'Line Number', 'Remarks', 'Unit', 'Fabric color',
  'Fabric consumption', 'Fabric QTY', 'Received', 'Deli. Bal', 'Colorwise qty', 'Cut Qty', 'Cut Bal', 'Remarks', 'Fab. Del. Date', 'Item'];
const OPEN_LIMIT = 0.5;

const soShort = (so) => { const s = String(so ?? '').replace(/^3000/, ''); return /^\d+$/.test(s) ? Number(s) : s; };
const blank = (v) => (v === null || v === undefined ? '' : v);

/** Sheet name: the Monday as 7-Dec, or Dec-2026 for a month. */
export function periodSheetName(period, mode) {
  if (mode === 'month') return `${MON[Number(period.slice(5, 7)) - 1]}-${period.slice(0, 4)}`;
  const { m, d } = parts(period);
  return `${d}-${MON[m]}`;
}

/** @returns {{name:string, grid:any[][]}} */
export function weekSheetGrid(sheet, period, mode = 'week') {
  const grid = [['Shipment Schedule', ...Array(HEAD.length - 1).fill('')], HEAD];
  for (const b of sheet.blocks) {
    for (const lb of b.lines) {
      const l = lb.line, n = lb.note;
      grid.push([soShort(l.soNo), b.styleName, l.poNo, l.destination, blank(l.styleNo), l.orderQty, blank(n.scanQty), blank(n.shortQty), n.tr, n.lineNumber, n.remarks, ...Array(12).fill('')]);
      for (const f of lb.fabrics) {
        grid.push([soShort(l.soNo), b.styleName, l.poNo, '', '', '', '', '', '', '', '', f.unit, f.description || f.material, blank(f.consumption), f.fabricQty, f.received, f.deliBal,
          blank(f.colorQty), blank(f.cutQty), blank(f.cutBal), f.cuttingStatus, f.expected ?? '', f.itemType]);
      }
    }
    const t = b.total;
    grid.push(['', `${b.styleName} Total`, '', b.merchandiser, '', t.orderQty, t.scanQty, t.shortQty, '', '', '', '', '', '', t.fabricQty, t.received, t.deliBal, t.colorQty, t.cutQty, t.cutBal, '', '', '']);
  }
  return { name: periodSheetName(period, mode), grid };
}

/** Fabric rows that still have a balance, summed per SO + style + fabric color. @returns {{name:'Fabrics', grid:any[][]}} */
export function pendingFabricGrid(sheet, period, mode, buyer) {
  const title = mode === 'month' ? `Shipment: ${periodSheetName(period, 'month')}, Buyer: ${buyer}`
    : (() => { const { y, m, d } = parts(period); return `Shipment: ${d}-${MON[m]}'${String(y).slice(2)}, Buyer: ${buyer}`; })();
  const sums = new Map();
  for (const b of sheet.blocks) {
    const seen = new Set();   // a PO item split in several lines is counted once
    for (const lb of b.lines) for (const f of lb.fabrics) {
      if (f.isTrim || f.deliBal <= OPEN_LIMIT) continue;
      const once = `${lb.line.poNo}|${lb.line.itemNo}|${f.fabricId}|${f.color}`;
      if (seen.has(once)) continue;
      seen.add(once);
      const k = `${lb.line.soNo}|${b.styleName}|${f.description || f.material}`;
      const e = sums.get(k) ?? { so: soShort(lb.line.soNo), style: b.styleName, fabric: f.description || f.material, qty: 0, due: '' };
      e.qty += f.deliBal;
      if (f.expected && f.expected > e.due) e.due = f.expected;
      sums.set(k, e);
    }
  }
  const rows = [...sums.values()].sort((a, b) => String(a.so).localeCompare(String(b.so)) || a.style.localeCompare(b.style) || a.fabric.localeCompare(b.fabric))
    .map((e) => [e.so, e.style, e.fabric, Math.round(e.qty * 1000) / 1000, e.due]);
  return { name: 'Fabrics', grid: [[title, '', '', '', ''], ['SO', 'Style', 'Fabric color', 'Fabric QTY', 'Del. Date'], ...rows] };
}
