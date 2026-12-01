// shippedGrid.js — the day-by-day view of the shipped file for one calendar month: a row per style with its POs under it (rows that matched no
// style are grouped last), one column per day and a total. Metric: shipped, excess or short qty. Used on screen (Shipped tab) and for its Excel download.
// Depends on: nothing. Used by: Shipped tab (pages/shipped.js).

/** @param {{shipDate:string}[]} rows @returns {string[]} 'YYYY-MM' of the file's dates, oldest first */
export const monthsOf = (rows) => [...new Set(rows.map((r) => r.shipDate.slice(0, 7)))].sort();

function daysOf(month) {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/**
 * @param {object[]} matched rows from matchShipped @param {string} month 'YYYY-MM' @param {'shipped'|'excess'|'short'} metric
 * @returns {{days:string[], rows:{level:'style'|'po', label:string, styleName:string, soNo:string, byDay:Record<string,number>, total:number, differs?:boolean}[], total:{byDay:Record<string,number>, total:number}}}
 */
export function shippedDayGrid(matched, month, metric = 'shipped') {
  const days = daysOf(month);
  const groups = new Map();
  for (const r of matched.filter((x) => x.shipDate.startsWith(month) && x[metric])) {
    const name = r.match ? r.match.styleName : 'Not matched';
    const g = groups.get(name) ?? { name, soNo: r.match?.soNo ?? '', unmatched: !r.match, pos: new Map() };
    const label = r.poNo || (r.fileStyle ? `(${r.fileStyle})` : '(no PO)');
    const p = g.pos.get(label) ?? { byDay: {}, differs: false };
    p.byDay[r.shipDate] = (p.byDay[r.shipDate] ?? 0) + r[metric];
    p.differs ||= !!r.styleDiffers;
    g.pos.set(label, p);
    groups.set(name, g);
  }
  const sum = (byDay) => Object.values(byDay).reduce((t, v) => t + v, 0);
  const merge = (list) => { const out = {}; for (const b of list) for (const [d, v] of Object.entries(b)) out[d] = (out[d] ?? 0) + v; return out; };
  const rows = [];
  for (const g of [...groups.values()].sort((a, b) => a.unmatched - b.unmatched || a.name.localeCompare(b.name))) {
    const pos = [...g.pos.entries()].sort(([a], [b]) => a.localeCompare(b));
    const byDay = merge(pos.map(([, p]) => p.byDay));
    rows.push({ level: 'style', label: g.name, styleName: g.name, soNo: g.soNo, byDay, total: sum(byDay) });
    for (const [label, p] of pos) rows.push({ level: 'po', label, styleName: g.name, soNo: g.soNo, byDay: p.byDay, total: sum(p.byDay), differs: p.differs });
  }
  const all = merge(rows.filter((r) => r.level === 'style').map((r) => r.byDay));
  return { days, rows, total: { byDay: all, total: sum(all) } };
}

/** @returns {(string|number)[][]} heading (style, PO, day numbers, Total), the rows, then Total */
export function shippedExcelRows(grid) {
  const head = ['Style', 'PO', ...grid.days.map((d) => Number(d.slice(8))), 'Total'];
  const line = (a, b, x) => [a, b, ...grid.days.map((d) => x.byDay[d] ?? ''), x.total];
  return [head, ...grid.rows.map((r) => line(r.styleName, r.level === 'po' ? r.label : '', r)), line('Total', '', grid.total)];
}
