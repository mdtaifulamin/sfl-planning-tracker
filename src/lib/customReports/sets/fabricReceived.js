// fabricReceived.js — report data set "Fabric received": one row per SAP posting (db.listReceipts), as on the Received screen.
// The qty is signed (a return is negative). The date range is a parameter: by default the last 90 days up to today (loads.today).
// Depends on: columns. Used by: customReports/datasets.js, browser/reportData.js (default range).

import { text, date, num, blank } from './columns.js';

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** @param {{from?:string|null, to?:string|null}} params @param {string} today ISO @returns {{from:string, to:string}} */
export function receiptRange(params, today) {
  const to = params?.to || today;
  return { from: params?.from || addDays(to, -90), to };
}

export const fabricReceived = {
  key: 'fabricReceived',
  label: 'Fabric received',
  grain: 'One row = a SAP fabric posting',
  version: 1,
  needs: ['receipts', 'today'],
  params: [
    { key: 'from', label: 'From', type: 'D', default: null, hint: '90 days before "To"' },
    { key: 'to', label: 'To', type: 'D', default: null, hint: 'today' },
  ],
  columns: [
    date('date', 'Posting date'), text('soNo', 'SO'), text('style', 'Style'), text('material', 'Material'), text('description', 'Description'),
    text('colour', 'Colour'), text('unit', 'Unit'), text('batch', 'Batch'), text('movement', 'Movement'),
    num('qty', 'Qty'),
  ],
  /** @param {{receipts: object[], today: string}} loads rows already read for the range; filtered again so a wider read is safe */
  build(loads, params = {}) {
    const { from, to } = receiptRange(params, loads.today);
    return (loads.receipts ?? []).filter((r) => r.date >= from && r.date <= to).map((r) => ({
      date: r.date, soNo: blank(r.soNo), style: blank(r.style), material: blank(r.material), description: blank(r.description), colour: blank(r.color),
      unit: blank(r.unit), batch: blank(r.batch), movement: blank(r.movement), qty: Number(r.qty) || 0 }))
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.soNo).localeCompare(String(b.soNo)));
  },
};
