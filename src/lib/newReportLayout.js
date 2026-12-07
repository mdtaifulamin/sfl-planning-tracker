// newReportLayout.js — the "New in buyer file" Excel laid out like its window: title, per ship week a heading row with POs, pcs and
// fabric needed / still to get per unit, the column heads, then one block per PO (PO cells merged down) with a row per fabric.
// Depends on: newInPlan (weekSummary). Used by: browser/newReportExcel.js.
import { weekSummary } from './newInPlan.js';

export const HEAD = ['Added on', 'Type', 'SO', 'Style', 'PO · item', 'Pcs', 'Fabrication', 'Needed', 'Balance'];
const TYPE = { new: 'New PO', moved: 'Moved into week' };
const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** @param {object[]} rows from newInPlan @param {{title: string, when: (iso) => string, day: (d) => string}} f formatters */
export function newReportLayout(rows, { title, when, day }) {
  const out = [], merges = [];
  const push = (r) => { out.push(r); return out.length - 1; };
  merges.push([push({ kind: 'title', cells: [title, ...Array(8).fill(null)] }), 0, 0, 8]);
  for (const w of weekSummary(rows)) {
    push({ kind: 'gap', cells: Array(9).fill(null) });
    const totals = w.units.map((u) => `${q(u.need)} ${u.unit} needed · ${u.balance > 0.05 ? `${q(u.balance)} to get` : 'covered'}`).join('   |   ');
    const wr = push({ kind: 'week', cells: [`Ship week ${w.week ? day(w.week) : '—'} · ${w.pos} PO(s) · ${q(w.pcs)} pcs`, null, null, null, null,
      [totals, w.notInApp ? `${w.notInApp} not in app` : ''].filter(Boolean).join('   |   '), null, null, null] });
    merges.push([wr, 0, wr, 4], [wr, 5, wr, 8]);
    push({ kind: 'header', cells: [...HEAD] });
    for (const r of rows.filter((x) => x.week === w.week)) {
      const fabs = r.fabrics == null ? [{ none: 'Not in the app yet' }] : r.fabrics.length ? r.fabrics : [{ none: 'No fabric for this colour (check Colors)' }];
      const po = [when(r.at), `${TYPE[r.type]}${r.fromWeek ? `\nfrom ${day(r.fromWeek)}` : ''}`, r.line.soNo, r.line.styleName ?? '',
        `${r.line.poNo} · ${r.line.itemNo}${r.line.destination ? `\n${r.line.destination}` : ''}`, Number(r.line.orderQty) || 0];
      const top = out.length;
      fabs.forEach((f, i) => push({ kind: 'fab', type: r.type, unit: f.unit ?? '', blockEnd: i === fabs.length - 1, lines: fabs.length,
        cells: [...(i === 0 ? po : Array(6).fill(null)), f.none ?? `${f.description}${f.color ? ` (${f.color})` : ''}`, f.none ? null : f.need, f.none ? null : f.balance] }));
      if (fabs.length > 1) for (let c = 0; c < 6; c++) merges.push([top, c, top + fabs.length - 1, c]);
    }
  }
  return { rows: out, merges, widths: [17, 17, 11, 24, 22, 8, 50, 13, 13] };
}
