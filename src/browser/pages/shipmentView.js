// shipmentView.js — "Shipment & production", like the planners' Sewing sheet: one row per shipment line + color
// (PO item from the PDF, or SAP date marked * when the PO has no PDF yet) with country, IHOD, price, qty, manual
// priority, and cutting / print / emb / sewing split over the lines in fill order, balances and status.
// Below: sewing input per style + color (typed, or "Use ▸" the cutting report's Total Input) and allowances.
// Depends on: db, ui, soNav, flagsPanel, lib/views, lib/progress.
import { db } from '../db.js';
import { h, fmt } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { styleFilter } from './styleFilter.js';
import { buildShipmentRows } from '../../lib/views.js';
import { latestByColor } from '../../lib/progress.js';
import { columnFilters } from '../columnFilter.js';
import { inputBalance, weeksOf, weekQty, nextMark } from '../../lib/sewingWeeks.js';

const today = () => new Date().toLocaleDateString('en-CA');   // local date, YYYY-MM-DD

const partsTitle = (parts, kind) => Object.values(parts?.[kind] ?? {}).map((p) => `${p.name ?? 'part'}: in ${p.in}, out ${p.out}`).join('\n');

export async function render(el, { soNo }) {
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const rows = buildShipmentRows(order);
  // remarks and the weekly ok / not-ok marks live in their own small table (SQL update 2026-12-07); without it the page still works but cannot save them
  let notes = null;
  try { notes = await db.getSewingNotes(); } catch { notes = null; }
  // Grouped by style: a header per style (tap to fold), its lines (PO / item / colour), then a subtotal; a grand total at the bottom.
  const cols = ['PO', 'Item', 'Form', 'Country', 'IHOD', 'Color', 'Price', 'Qty', 'Priority',
    'Cutting', 'Cut bal', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Sew bal', 'Status'];
  const sum = (list, f) => list.reduce((t, r) => t + (Number(r[f]) || 0), 0);
  const totalsRow = (cls, label, list) => {
    const covered = list.filter((r) => r.status === 'covered').length;
    return h(`tr.${cls}`, h('td', { colSpan: 7 }, label), h('td.num', fmt.qty(sum(list, 'qty'))), h('td'),
      h('td.num.cut-sub', fmt.qty(sum(list, 'cut'))), h('td.num', fmt.qty(Math.round(sum(list, 'cutBalance')))),
      h('td.num', fmt.qty(sum(list, 'printIn'))), h('td.num', fmt.qty(sum(list, 'printOut'))), h('td.num', fmt.qty(sum(list, 'embIn'))), h('td.num', fmt.qty(sum(list, 'embOut'))),
      h('td.num.sew-sub', fmt.qty(sum(list, 'sew'))), h('td.num', fmt.qty(Math.round(sum(list, 'sewBalance')))), h('td.small', `${covered} of ${list.length} covered`));
  };
  const lineRow = (r) => {
    let pr = '';
    if (r.poItemId) {
      pr = h('input.cell.priority', { type: 'number', min: 1, step: 1, value: r.priority ?? '', title: 'Blank = automatic (earliest IHOD first, last-country last). 1 = filled first.',
        onchange: async () => {
          const v = pr.value === '' ? null : Math.max(1, Math.round(Number(pr.value)));
          await db.setPriority(r.poItemId, v);
          location.reload();
        } });
    }
    const statusCls = r.status === 'covered' ? 'pill.ok' : r.status === 'not started' ? 'pill' : 'pill.warn';
    return h('tr.line', { 'data-frow': 1 }, h('td.nowrap', `${r.poNo}${r.fromSap ? '*' : ''}`), h('td', r.itemNo ?? ''),
      h('td', r.formName ?? ''), h('td', r.country ?? (r.fromSap ? '' : h('span.warn-mark', '⚠'))), h('td.nowrap', fmt.date(r.ihod)), h('td', `${r.colorCode} ${r.colorDesc ?? ''}`),
      h('td.num', fmt.dec(r.price)), h('td.num', fmt.qty(r.qty)), h('td.num', pr),
      h('td.num.cut', fmt.qty(r.cut)), h('td.num', fmt.qty(Math.round(r.cutBalance))),
      h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printIn)), h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printOut)),
      h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embIn)), h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embOut)),
      h('td.num.sew', fmt.qty(r.sew)), h('td.num', fmt.qty(Math.round(r.sewBalance))), h('td', h(`span.${statusCls}`, r.status)));
  };
  const styleNames = [...new Set(rows.map((r) => r.styleName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const bodies = styleNames.map((name) => {
    const list = rows.filter((r) => r.styleName === name);
    const season = list.find((r) => r.season)?.season, styleNo = list.find((r) => r.styleNo)?.styleNo;
    const head = h('tr.style-head', { onclick: (e) => { const tb = e.currentTarget.parentElement; tb.classList.toggle('folded'); e.currentTarget.querySelector('.chev').textContent = tb.classList.contains('folded') ? '▶' : '▼'; } },
      h('td', { colSpan: cols.length }, h('span.chev', '▼'), ' ', h('strong', name), h('span.muted.small', `  ${[styleNo, season].filter(Boolean).join(' · ')}  ${list.length} lines · ${fmt.qty(sum(list, 'qty'))} pcs`)));
    return h('tbody', { 'data-style': name }, head, ...list.map(lineRow), totalsRow('style-sub', `${name} subtotal`, list));
  });

  // Style filter: rows and sewing blocks carry data-style and are hidden/shown in place (no redraw).
  const filter = styleFilter(order.styles.map((s) => s.sap_name), () => {
    const seen = new Set();
    el.querySelectorAll('[data-style]').forEach((n) => { const ok = filter.matches(n.dataset.style); n.hidden = !ok; if (ok) seen.add(n.dataset.style); });
    filter.shown(seen.size);
  });
  const table = h('table', { id: 'shipment' }, h('thead', h('tr', cols.map((t) => h('th', t)))), ...bodies, h('tfoot', totalsRow('grand-total', 'Total (all styles)', rows)));
  const filterBar = h('div.filter-bar', { hidden: true });
  const filters = columnFilters({ onChange: ({ shown, total, active }) => {
    filterBar.hidden = !active;
    filterBar.replaceChildren(h('span.small', `Filtered: ${shown} of ${total} lines. Subtotals still show every line of the style.`), h('button', { type: 'button', onclick: () => filters.clear() }, 'Clear filters'));
  } });
  filters.attach(table, 'tbody tr[data-frow]');
  el.append(soNav(soNo, 'shipment'), h('h1', 'Shipment & production'), filter.el,
    h('p.muted.small', '* = PO without a PDF yet (SAP quantities and dates). Production totals are split over the lines in fill order: priority → earliest IHOD → ' +
      `${order.buyer?.last_country ?? 'last country'} last → PO → item. Hover print/emb figures for each part (the lowest part counts).`),
    filterBar,
    h('div.table-wrap', table),
    sewingPanel(order, rows, notes),
    allowancesPanel(order),
    flagsPanel(order));
}

const SEW_COLS = [['Color', 170], ['Order qty', 80], ['Cutting', 80], ['Cutting report input', 110], ['', 56], ['Sewing input', 100], ['Source', 100], ['Input balance', 100], ['Remarks', 200]];
const weekLabel = (w) => { const d = new Date(`${w}T00:00:00Z`); return `${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`; };

function sewingPanel(order, rows, notes) {
  const weeks = weeksOf(rows);                                   // the same week columns on every style so the tables line up
  const noteOf = new Map((notes ?? []).map((n) => [`${n.styleId}|${n.colorCode}|${n.week}`, n]));
  const box = h('div.card', h('h3', 'Sewing input (running total per color)'),
    h('p.muted.small', 'Type the total sewing input to date, or use the figure from the latest cutting report. Nothing is copied automatically. Input balance = order qty + sewing allowance − sewing input. In each shipment week tap the box to mark whether the real sewing input for that week is OK (✓), not OK (✗) or not checked.'),
    notes === null ? h('p.error', 'Remarks and week marks cannot be saved yet: run the sewing notes SQL update (2026-12-07-sewing-notes.sql) in Supabase.') : '');
  for (const s of order.styles) {
    const latest = latestByColor(s.daily_progress ?? []);
    const codes = [...new Set(s.sap_lines.map((l) => l.color_code))].sort();
    const save = async (code, value, source) => { await db.setSewInput(s.id, code, today(), value, source); location.reload(); };
    const saveNote = async (code, week, values) => {
      try { await db.saveSewingNote(s.id, code, week, values); } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); return false; }
      const key = `${s.id}|${code}|${week}`;
      const cur = noteOf.get(key) ?? { styleId: s.id, colorCode: code, week, remarks: '', mark: null };
      noteOf.set(key, Object.assign(cur, values));
      return true;
    };
    const qtyOf = (code) => s.sap_lines.filter((l) => l.color_code === code).reduce((t, l) => t + Number(l.qty), 0);
    const wq = new Map(codes.map((c) => [c, weekQty(rows, s.sap_name, c)]));
    const colLabel = (code) => s.sap_lines.find((l) => l.color_code === code)?.color_label ?? code;
    const markCell = (code, w) => {
      const b = h('button.mark', { type: 'button', disabled: notes === null, title: 'Tap: ✓ OK → ✗ not OK → not checked' });
      const paint = () => { const m = noteOf.get(`${s.id}|${code}|${w}`)?.mark ?? null; b.textContent = m === 'ok' ? '✓' : m === 'not' ? '✗' : '·'; b.className = `mark${m ? ` ${m}` : ''}`; };
      b.onclick = async () => { const next = nextMark(noteOf.get(`${s.id}|${code}|${w}`)?.mark ?? null); if (await saveNote(code, w, { mark: next })) paint(); };
      paint();
      return h('td.mark-cell', b);
    };
    let totOrder = 0, totCut = 0, totIn = 0, totBal = 0;
    const weekTot = Object.fromEntries(weeks.map((w) => [w, 0]));
    const body = codes.map((code) => {
      const p = latest.get(`${s.id}|${code}`) ?? {};
      const report = p.sew_input_report;
      const input = h('input.cell.sew', { type: 'number', min: 0, step: 1, value: p.sew_input ?? '',
        onchange: () => { if (input.value !== '' && Number(input.value) >= 0) save(code, Math.round(Number(input.value)), 'manual'); } });
      const qty = qtyOf(code), bal = inputBalance(qty, p.sew_input ?? 0, s.sew_pct ?? 3);
      totOrder += qty; totCut += Number(p.cut_total) || 0; totIn += Number(p.sew_input) || 0; totBal += bal;
      const remarks = h('input.cell.remarks', { type: 'text', maxLength: 200, placeholder: 'Remarks', disabled: notes === null, value: noteOf.get(`${s.id}|${code}|`)?.remarks ?? '',
        onchange: () => saveNote(code, '', { remarks: remarks.value }) });
      return h('tr', { 'data-code': code }, h('td.color', colLabel(code)), h('td.num', fmt.qty(qty)),
        h('td.num', fmt.qty(p.cut_total)), h('td.num', report === undefined ? '—' : fmt.qty(report)),
        h('td', report === undefined ? '' : h('button', { onclick: () => save(code, Number(report), `cutting report ${p.day}`) }, 'Use ▸')),
        h('td.num', input), h('td.small.source', p.sew_source ?? ''),
        h(`td.num.bal${bal > 0.5 ? '' : '.done'}`, fmt.qty(Math.round(bal))), h('td', remarks),
        ...weeks.flatMap((w) => {
          const q = wq.get(code)[w];
          if (q) weekTot[w] += q;
          return q ? [h('td.num.wk-start', fmt.qty(q)), markCell(code, w)] : [h('td.num.wk-start.dash', '–'), h('td.mark-cell.dash', '–')];
        }));
    });
    const total = h('tr.sew-total', h('td', 'Total'), h('td.num', fmt.qty(totOrder)), h('td.num', fmt.qty(totCut)), h('td'), h('td'), h('td.num', fmt.qty(totIn)), h('td'),
      h('td.num', fmt.qty(Math.round(totBal))), h('td'), ...weeks.flatMap((w) => [h('td.num.wk-start', weekTot[w] ? fmt.qty(weekTot[w]) : '–'), h('td')]));
    const widths = [...SEW_COLS.map(([, w]) => w), ...weeks.flatMap(() => [74, 54])];
    const table = h('table.sewing', { 'data-style': s.sap_name, style: { width: `${widths.reduce((a, b) => a + b, 0)}px` } },
      h('colgroup', widths.map((w) => h('col', { style: { width: `${w}px` } }))),
      h('thead',
        h('tr', SEW_COLS.map(([t]) => h('th', { rowSpan: 2 }, t)), weeks.map((w) => h('th.wk-name', { colSpan: 2 }, `Wk ${weekLabel(w)}`))),
        h('tr', weeks.flatMap(() => [h('th.num.wk-start', 'Order'), h('th', 'OK?')]))),
      h('tbody', body), h('tfoot', total));
    const fillAll = h('button', { onclick: async () => {
      for (const code of codes) {
        const p = latest.get(`${s.id}|${code}`);
        if (p?.sew_input_report !== undefined) await db.setSewInput(s.id, code, today(), Number(p.sew_input_report), `cutting report ${p.day}`);
      }
      location.reload();
    } }, 'Fill all from cutting report');
    box.append(h('div', { 'data-style': s.sap_name }, h('div.row', h('h3', s.sap_name), fillAll), h('div.table-wrap.sew-wrap', table)));
  }
  return box;
}

function allowancesPanel(order) {
  return h('div.card', h('h3', 'Allowances per style'), h('table', { id: 'allowances' },
    h('thead', h('tr', h('th', 'Style'), h('th.num', 'Cutting allowance %'), h('th.num', 'Sewing allowance %'))),
    h('tbody', order.styles.map((s) => {
      const cut = h('input.cell.cut', { type: 'number', min: 0, step: 'any', value: String(s.cut_pct) });
      const sew = h('input.cell.sew-pct', { type: 'number', min: 0, step: 'any', value: String(s.sew_pct) });
      const save = async () => { await db.saveStyleAllowances(s.id, Number(cut.value), Number(sew.value)); s.cut_pct = Number(cut.value); s.sew_pct = Number(sew.value); };
      cut.addEventListener('change', save); sew.addEventListener('change', save);
      return h('tr', h('td', s.sap_name), h('td.num', cut), h('td.num', sew));
    }))));
}
