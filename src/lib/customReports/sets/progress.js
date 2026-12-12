// progress.js — report data set "Production progress": per style × colour, from the stored daily progress (running totals per day).
// Two modes: "latest" = one row per style × colour with its latest totals (progress.latestByColor, the same figures the Shipment screen splits);
// "day" = one row per style × colour × stored day with that day's OUTPUT, the change of each running total since the day before (dayDeltas).
// Raw running totals are never rows of this set, so a Sum over days is the real output.
// Depends on: progress, columns. Used by: customReports/datasets.js.

import { latestByColor } from '../../progress.js';
import { text, date, num, ordersOf, colourOf } from './columns.js';

/** stored field → column key */
export const PROGRESS_FIELDS = [['cut_total', 'cut'], ['print_in', 'printIn'], ['print_out', 'printOut'], ['emb_in', 'embIn'], ['emb_out', 'embOut'], ['sew_input', 'sewInput']];

const figures = (latest) => Object.fromEntries(PROGRESS_FIELDS.map(([f, k]) => [k, Number(latest?.[f] ?? 0)]));

/**
 * Day output per style + colour: for each stored day, each figure's running total (carried forward the way latestByColor carries a figure a
 * day did not report) minus the one before. The first day counts from 0.
 * @param {object[]} rows daily_progress rows @returns {{style_id:string, color_code:string, day:string, cut:number, printIn:number, printOut:number, embIn:number, embOut:number, sewInput:number}[]}
 */
export function dayDeltas(rows) {
  const groups = new Map();
  for (const r of rows) {
    const k = `${r.style_id}|${r.color_code}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [];
  for (const list of groups.values()) {
    let prev = null;
    for (const r of [...list].sort((a, b) => String(a.day).localeCompare(String(b.day)))) {
      const now = [...latestByColor(prev ? [prev, r] : [r]).values()][0];
      const before = figures(prev), after = figures(now);
      out.push({ style_id: r.style_id, color_code: r.color_code, day: r.day, ...Object.fromEntries(PROGRESS_FIELDS.map(([, k]) => [k, after[k] - before[k]])) });
      prev = now;
    }
  }
  return out;
}

export const progress = {
  key: 'progress',
  label: 'Production progress',
  grain: 'One row = a style × colour (Latest), or a style × colour × day (Day output)',
  version: 1,
  needs: ['orders', 'progress'],
  params: [{ key: 'mode', label: 'Show', type: 'T', default: 'latest', options: [['latest', 'Latest totals'], ['day', 'Day output']] }],
  columns: [
    text('soNo', 'SO'), text('styleName', 'Style'), text('colour', 'Colour'), date('day', 'Day'),
    ...PROGRESS_FIELDS.map(([, k]) => num(k, { cut: 'Cut', printIn: 'Print in', printOut: 'Print out', embIn: 'Emb in', embOut: 'Emb out', sewInput: 'Sewing input' }[k], { unit: 'pcs' })),
  ],
  /** @param {{orders: Map, progress?: object[]}} loads progress rows from db.listProgress; without them the orders' own daily_progress */
  build(loads, params = {}) {
    const styles = new Map();
    for (const o of ordersOf(loads)) for (const s of o.styles) styles.set(s.id, { soNo: o.so_no, style: s });
    const raw = loads.progress ?? [...styles.values()].flatMap(({ style }) => style.daily_progress ?? []);
    const known = raw.filter((r) => styles.has(r.style_id));
    const list = params.mode === 'day'
      ? dayDeltas(known)
      : [...latestByColor(known).values()].map((l) => ({ style_id: l.style_id, color_code: l.color_code, day: l.day, ...figures(l) }));
    return list.map((r) => {
      const { soNo, style } = styles.get(r.style_id);
      const { style_id, color_code, ...vals } = r;
      return { soNo, styleName: style.sap_name, styleId: style_id, colorCode: color_code, colour: colourOf(style, color_code), ...vals };
    }).sort((a, b) => a.soNo.localeCompare(b.soNo) || a.styleName.localeCompare(b.styleName) || a.colorCode.localeCompare(b.colorCode) || String(a.day).localeCompare(String(b.day)));
  },
};
