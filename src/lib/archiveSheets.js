// archiveSheets.js — turns one SO (as db.getOrder returns it) into the sheets of the readable archive workbook,
// and the list of SOs into the "Orders" sheet of the Export-all workbook. Pure: returns grids of cells.
// Depends on: lib/views. Used by: pages/archiveSo.js, pages/orders.js.
import { buildFabricRows, buildShipmentRows } from './views.js';

const iso = (d) => (d ? String(d).slice(0, 10) : '');
const json = (v) => (v === null || v === undefined ? '' : JSON.stringify(v));

/** @param {object} order result of db.getOrder  @param {object[]} changeLog activity_log rows of this SO
 *  @returns {Record<string, any[][]>} sheet name -> grid (row 0 = header) */
export function archiveSheets(order, changeLog = []) {
  const { rows: fabricRows, weeks } = buildFabricRows(order);
  const fabric = [['Style', 'Color group', 'Material', 'Description', 'Linked colors', 'Unit', 'Order qty', 'Required', 'Excess', 'Leftover', 'Total req', 'Received', 'Balance',
      ...weeks.flatMap((w) => [`Ship wk ${w} qty`, `Ship wk ${w} required`])],
    ...fabricRows.map((r) => [r.styleName, r.groupLabel, String(r.material).replace(/^0+/, ''), r.description, r.linkedCodes.join(', '), r.unit, r.orderQty, r.required, r.excess, r.leftover, r.totalReq, r.received, r.balance,
      ...weeks.flatMap((w) => [r.weeks[w]?.qty ?? '', r.weeks[w]?.required ?? ''])])];

  const shipment = [['Season', 'Style no', 'Style', 'PO', 'Item', 'Form', 'Country', 'IHOD', 'Dates from', 'Color', 'Price', 'Qty', 'Priority', 'Cutting', 'Cut balance', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Sew balance', 'Status'],
    ...buildShipmentRows(order).map((r) => [r.season ?? '', r.styleNo ?? '', r.styleName, r.poNo, r.itemNo ?? '', r.formName ?? '', r.country ?? '', iso(r.ihod), r.fromSap ? 'SAP (no PO PDF)' : 'PO PDF',
      r.colorCode, r.price ?? '', r.qty, r.priority ?? '', r.cut, Math.round(r.cutBalance), r.printIn, r.printOut, r.embIn, r.embOut, r.sew, Math.round(r.sewBalance), r.status])];

  const styles = order.styles;
  const poItems = [['PO', 'Item', 'Country', 'IHOD', 'Color', 'Size', 'Qty', 'PDF said', 'Corrected by planner', 'Address', 'Style'],
    ...styles.flatMap((s) => s.pos.flatMap((p) => p.po_items.flatMap((i) => i.po_item_qty.map((q) =>
      [p.po_no, i.item_no, i.country ?? '', iso(i.ihod), q.color_code, q.size, Number(q.qty), q.read_qty === null || q.read_qty === undefined ? '' : Number(q.read_qty),
        q.read_qty !== null && q.read_qty !== undefined && Number(q.read_qty) !== Number(q.qty) ? 'Yes' : '', i.address ?? '', s.sap_name]))))];

  const received = [['Style', 'Material', 'Posting date', 'Batch', 'Movement', 'Qty'],
    ...styles.flatMap((s) => s.fabrics.flatMap((f) => (f.fabric_receipts ?? []).map((r) => [s.sap_name, String(f.material).replace(/^0+/, ''), iso(r.posting_date), r.batch ?? '', r.movement ?? '', Number(r.qty)])))];

  const history = [['Style', 'Color', 'Day', 'Cutting', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Sewing source'],
    ...styles.flatMap((s) => (s.daily_progress ?? []).map((d) => [s.sap_name, d.color_code, iso(d.day), d.cut_total ?? '', d.print_in ?? '', d.print_out ?? '', d.emb_in ?? '', d.emb_out ?? '', d.sew_input ?? '', d.sew_source ?? '']))];

  const fabricName = new Map(styles.flatMap((s) => s.fabrics.map((f) => [f.id, `${String(f.material).replace(/^0+/, '')} ${f.description ?? ''}`.trim()])));
  const links = [['Style', 'SAP color', 'Linked to', 'What', 'Automatic'],
    ...styles.flatMap((s) => (s.color_links ?? []).map((l) => [s.sap_name, l.sap_color_code, l.target_kind === 'fabric' ? 'Fabric' : 'PO color',
      l.target_kind === 'fabric' ? fabricName.get(l.target_ref) ?? l.target_ref : l.target_ref, l.auto ? 'Yes' : 'No']))];

  const checks = [['Type', 'What', 'Detail', 'Checked', 'Note'],
    ...(order.flags ?? []).map((f) => ['Check', f.kind, json(f.detail), f.checked ? 'Yes' : 'No', f.note ?? '']),
    ...styles.flatMap((s) => s.pos.flatMap((p) => p.po_items.flatMap((i) => i.po_item_qty
      .filter((q) => q.read_qty !== null && q.read_qty !== undefined && Number(q.read_qty) !== Number(q.qty))
      .map((q) => ['Correction', `PO ${p.po_no} item ${i.item_no} color ${q.color_code} size ${q.size}`, `PDF said ${Number(q.read_qty)}, planner set ${Number(q.qty)}`, '', '']))))];

  const log = [['When', 'Table', 'Action', 'Who', 'Row', 'Old', 'New'],
    ...changeLog.map((l) => [l.at ?? '', l.table_name, l.action, l.user_id ?? '', l.row_id ?? '', json(l.old), json(l.new)])];

  return { Fabric: fabric, 'Shipment & production': shipment, 'PO items': poItems, 'Fabric received': received,
    'Production history': history, 'Color links': links, 'Checks & corrections': checks, 'Change log': log };
}

/** @param {object[]} orders rows like db.listOrders (+ ready, readyReason)  @returns {any[][]} */
export function ordersSheet(orders) {
  return [['SO', 'Buyer', 'Styles', 'Total qty', 'Nearest IHOD', 'Last IHOD', 'Ready to archive', 'Why'],
    ...orders.map((o) => [o.so_no, o.buyer ?? '', o.styles ?? '', Number(o.total_qty ?? 0), iso(o.nearest_ihod), iso(o.last_ihod), o.ready ? 'Yes' : 'No', o.readyReason ?? ''])];
}
