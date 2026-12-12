// backup.js — what the "Download full backup" button (Settings) saves (owner, 10 Dec 2026): every app table with all its rows, in one JSON
// file that can be put back into the database, and the same as an Excel workbook (one sheet per table) to look at.
// Login accounts (passwords) are not included: Supabase keeps those itself. Depends on: nothing. Used by: pages/settings.js.

export const BACKUP_TABLES = ['buyers', 'sales_orders', 'styles', 'sap_lines', 'pos', 'po_items', 'po_item_qty', 'fabrics', 'fabric_receipts', 'removed_fabrics',
  'color_links', 'style_aliases', 'sap_consumption', 'daily_progress', 'flags', 'line_edits', 'forecast_columns', 'forecast_cells', 'forecast_corrections',
  'shipment_uploads', 'shipment_plan_lines', 'shipment_changes', 'shipment_line_notes', 'shipment_fabric_notes', 'sewing_notes', 'sewing_line_notes',
  'shipped_uploads', 'shipped_qty', 'shipped_column_maps', 'shipped_style_aliases', 'archive_log', 'app_settings', 'routine_tasks', 'routine_ticks',
  'preproduction', 'store_stock', 'custom_reports', 'profiles', 'activity_log'];

/** @param {Record<string, object[]>} tables @param {string} today YYYY-MM-DD */
export function backupFile(tables, today) {
  const counts = Object.fromEntries(Object.entries(tables).map(([t, rows]) => [t, rows.length]));
  return { app: 'SFL Planning Tracker', kind: 'full backup', made: today, counts, tables };
}

/** one sheet per table for Excel; objects (e.g. settings) become text, sheet names are cut to Excel's 31 letters */
export function backupSheets(tables) {
  const sheets = {};
  for (const [t, rows] of Object.entries(tables)) {
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    sheets[t.slice(0, 31)] = [cols, ...rows.map((r) => cols.map((c) => (r[c] !== null && typeof r[c] === 'object' ? JSON.stringify(r[c]) : r[c] ?? '')))];
    if (!rows.length) sheets[t.slice(0, 31)] = [['(empty)']];
  }
  return sheets;
}
