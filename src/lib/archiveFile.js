// archiveFile.js — the machine-readable "restore file" saved to the PC when an SO is archived, and the file names.
// The file holds every database row of the SO, so the SO can be loaded back exactly as it was. Pure functions.
// Used by: pages/archiveSo.js (make), pages/archived.js (parse), db stores (RESTORE_TABLES order).

const FORMAT = 'sfl-planning-tracker-archive';
const VERSION = 1;

/** Tables in the order rows must be inserted (parents before children). */
export const RESTORE_TABLES = ['sales_orders', 'styles', 'sap_lines', 'fabrics', 'fabric_receipts', 'color_links',
  'daily_progress', 'pos', 'po_items', 'po_item_qty', 'flags', 'style_aliases'];

/** @param {{tables: Record<string, object[]>, buyerName: string|null}} raw
 *  @param {{archivedBy: string, archivedAt: string}} meta @returns {string} JSON text */
export function makeRestoreFile(raw, meta) {
  const tables = Object.fromEntries(RESTORE_TABLES.map((t) => [t, raw.tables[t] ?? []]));
  return JSON.stringify({ format: FORMAT, version: VERSION, meta, buyerName: raw.buyerName ?? null, tables });
}

/** @param {string} text @returns {{soNo: string, buyerName: string|null, tables: Record<string, object[]>, meta: object}} */
export function parseRestoreFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('This is not a valid restore file (it cannot be read).'); }
  if (!file || file.format !== FORMAT) throw new Error('This file is not a Planning Tracker archive.');
  if (file.version > VERSION) throw new Error('This archive was made by a newer version of the app; update the app first.');
  const tables = Object.fromEntries(RESTORE_TABLES.map((t) => [t, Array.isArray(file.tables?.[t]) ? file.tables[t] : []]));
  const so = tables.sales_orders[0];
  if (!so?.so_no) throw new Error('This archive has no sales order in it.');
  return { soNo: String(so.so_no), buyerName: file.buyerName ?? null, tables, meta: file.meta ?? {} };
}

/** @returns {{xlsx: string, restore: string}} */
export function archiveFileNames(soNo, day) {
  return { xlsx: `SO-${soNo}_${day}.xlsx`, restore: `SO-${soNo}_${day}.restore.json` };
}
