// fabricReceivedLog.js — the "Fabric received" tab: every fabric receipt (SAP Fabric Received uploads) in a date range,
// grouped by posting date with day totals, plus its Excel layout. Pure: no DOM, no database. Used by pages/received.js.
// Quantities are added as SAP gives them (a 102 or 302 is already negative in the file).

const round = (n) => Math.round(n * 1000) / 1000;
const add = (t, unit, q) => { const u = unit || '—'; t[u] = round((t[u] ?? 0) + (Number(q) || 0)); };
const shortSo = (so) => (/^3000\d{4}$/.test(so ?? '') ? so.slice(4) : so ?? '');
const fmtDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * @param {{date:string, soNo:string, style:string, material:string, description?:string, color?:string, unit?:string, batch?:string, movement?:string, qty:number}[]} rows
 * @param {{search?: string}} opts
 * @returns {{days: {date:string, totals:Record<string,number>, rows:object[]}[], totals: Record<string,number>, count:number, dayCount:number}}
 */
export function receivedLog(rows, { search = '' } = {}) {
  const q = search.trim().toLowerCase();
  const hit = (r) => !q || [r.soNo, shortSo(r.soNo), r.style, r.material, r.description, r.color, r.batch].some((v) => String(v ?? '').toLowerCase().includes(q));
  const byDay = new Map(), totals = {};
  let count = 0;
  for (const r of rows) {
    if (!hit(r)) continue;
    if (!byDay.has(r.date)) byDay.set(r.date, { date: r.date, totals: {}, rows: [] });
    const d = byDay.get(r.date);
    d.rows.push(r); add(d.totals, r.unit, r.qty); add(totals, r.unit, r.qty); count++;
  }
  const order = (a, b) => String(a.soNo).localeCompare(String(b.soNo)) || String(a.style).localeCompare(String(b.style)) || String(a.material).localeCompare(String(b.material));
  const days = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));
  for (const d of days) d.rows.sort(order);
  return { days, totals, count, dayCount: days.length };
}

/** Today, the last 7 days, or this month (to today). */
export function quickRange(kind, today) {
  if (kind === 'today') return { from: today, to: today };
  if (kind === '7d') { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 6); return { from: d.toISOString().slice(0, 10), to: today }; }
  return { from: `${today.slice(0, 8)}01`, to: today };
}

export const unitText = (totals) => Object.entries(totals).map(([u, q]) => `${q.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${u}`).join(' + ') || '0';

const HEAD = ['Date', 'SO', 'Style', 'Fabric', 'Description', 'Colour', 'Batch', 'Movement', 'Qty', 'Unit'];

/** Excel sheet for styledExcel.js: one line per receipt, a total row under each day, a grand total at the end. */
export function receivedLogLayout(log, { from, to }) {
  const rows = [{ kind: 'title', values: [`Fabric received ${fmtDay(from)} – ${fmtDay(to)}`, ...Array(HEAD.length - 1).fill('')] }, { kind: 'header', values: [...HEAD] }];
  let zebra = false;
  for (const d of log.days) {
    for (const r of d.rows) { rows.push({ kind: 'line', zebra, tones: [], values: [r.date, shortSo(r.soNo), r.style ?? '', r.material ?? '', r.description ?? '', r.color ?? '', r.batch ?? '', r.movement ?? '', Number(r.qty) || 0, r.unit ?? ''] }); zebra = !zebra; }
    rows.push({ kind: 'total', values: [`${fmtDay(d.date)} total`, '', '', '', '', '', '', '', '', unitText(d.totals)] });
  }
  rows.push({ kind: 'total', values: ['Total', '', '', '', '', '', '', '', '', unitText(log.totals)] });
  return { name: 'Fabric received', rows, merges: [[0, 0, 0, HEAD.length - 1]], colFormats: ['date', '', '', '', '', '', '', '', 'dec2', ''],
    widths: [12, 8, 22, 14, 34, 12, 14, 10, 12, 18], freeze: { rows: 2, cols: 0 }, filterRow: 1, splitCol: null, print: { landscape: true, repeatRows: [1, 2], fitWidth: true } };
}
