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
import { enableGridNav } from '../gridNav.js';
import { inputBalance, weeksOf, weekQty, weekLines, nextMark } from '../../lib/sewingWeeks.js';

const today = () => new Date().toLocaleDateString('en-CA');   // local date, YYYY-MM-DD

const partsTitle = (parts, kind) => Object.values(parts?.[kind] ?? {}).map((p) => `${p.name ?? 'part'}: in ${p.in}, out ${p.out}`).join('\n');

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  let rows = buildShipmentRows(order);
  const folded = new Set();                       // styles the planner folded; kept when the table is redrawn after a save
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
      pr = h('input.cell.priority', { type: 'number', min: 1, step: 1, 'data-pk': `${r.poItemId}|${r.colorCode}`, value: r.priority ?? '', title: 'Blank = automatic (earliest IHOD first, last-country last). 1 = filled first.',
        onchange: async () => {
          const v = pr.value === '' ? null : Math.max(1, Math.round(Number(pr.value)));
          await db.setPriority(r.poItemId, v);
          await reloadData();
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
  const buildTable = () => {
  const styleNames = [...new Set(rows.map((r) => r.styleName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const bodies = styleNames.map((name) => {
    const list = rows.filter((r) => r.styleName === name);
    const season = list.find((r) => r.season)?.season, styleNo = list.find((r) => r.styleNo)?.styleNo;
    const head = h('tr.style-head', { onclick: (e) => { const tb = e.currentTarget.parentElement; tb.classList.toggle('folded'); const f = tb.classList.contains('folded'); f ? folded.add(name) : folded.delete(name); e.currentTarget.querySelector('.chev').textContent = f ? '▶' : '▼'; } },
      h('td', { colSpan: cols.length }, h('span.chev', folded.has(name) ? '▶' : '▼'), ' ', h('strong', name), h('span.muted.small', `  ${[styleNo, season].filter(Boolean).join(' · ')}  ${list.length} lines · ${fmt.qty(sum(list, 'qty'))} pcs`)));
    return h(`tbody${folded.has(name) ? '.folded' : ''}`, { 'data-style': name }, head, ...list.map(lineRow), totalsRow('style-sub', `${name} subtotal`, list));
  });
  return h('table.navgrid', { id: 'shipment' }, h('thead', h('tr', cols.map((t) => h('th', t)))), ...bodies, h('tfoot', totalsRow('grand-total', 'Total (all styles)', rows)));
  };

  // Style filter: rows and sewing blocks carry data-style and are hidden/shown in place (no redraw).
  const applyStyleFilter = () => {
    const seen = new Set();
    el.querySelectorAll('[data-style]').forEach((n) => { const ok = filter.matches(n.dataset.style); n.hidden = !ok; if (ok) seen.add(n.dataset.style); });
    filter.shown(seen.size);
  };
  const filter = styleFilter(order.styles.map((s) => s.sap_name), applyStyleFilter);
  const tableWrap = h('div.table-wrap');
  const filterBar = h('div.filter-bar', { hidden: true });
  const filters = columnFilters({ onChange: ({ shown, total, active }) => {
    filterBar.hidden = !active;
    filterBar.replaceChildren(h('span.small', `Filtered: ${shown} of ${total} lines. Subtotals still show every line of the style.`), h('button', { type: 'button', onclick: () => filters.clear() }, 'Clear filters'));
  } });
  // After a save the table is redrawn in place from fresh data (no page reload): folded styles, filters and scroll position stay.
  const redrawTable = () => {
    const pk = document.activeElement?.dataset?.pk;              // keep the cursor in its priority box (PO item + colour row) when the table is redrawn after a save
    const t = buildTable(); tableWrap.replaceChildren(t); filters.attach(t, 'tbody tr[data-frow]'); applyStyleFilter();
    if (pk) [...tableWrap.querySelectorAll('input.priority')].find((i) => i.dataset.pk === pk)?.focus();
  };
  const reloadData = async () => { order = await db.getOrder(soNo); rows = buildShipmentRows(order); redrawTable(); return order; };
  redrawTable();
  enableGridNav(el);
  el.append(soNav(soNo, 'shipment'), h('h1', 'Shipment & production'), filter.el,
    h('p.muted.small', '* = PO without a PDF yet (SAP quantities and dates). Production totals are split over the lines in fill order: priority → earliest IHOD → ' +
      `${order.buyer?.last_country ?? 'last country'} last → PO → item. Hover print/emb figures for each part (the lowest part counts).`),
    filterBar,
    tableWrap,
    sewingPanel(order, () => rows, notes, reloadData),
    allowancesPanel(order),
    flagsPanel(order));
}

const SEW_COLS = [['Color', 170], ['Order qty', 80], ['Cutting', 80], ['Cutting report input', 110], ['', 56], ['Sewing input', 100], ['Source', 100], ['Input balance', 100], ['Remarks', 200]];
const weekLabel = (w) => { const d = new Date(`${w}T00:00:00Z`); return `${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`; };

function sewingPanel(order, getRows, notes, reloadData) {
  const weeks = weeksOf(getRows());                                   // the same week columns on every style so the tables line up
  const noteOf = new Map((notes ?? []).map((n) => [`${n.styleId}|${n.colorCode}|${n.week}`, n]));
  const box = h('div.card', h('h3', 'Sewing input (running total per color)'),
    h('p.muted.small', 'Type the total sewing input to date, or use the figure from the latest cutting report. Nothing is copied automatically. Input balance = order qty + sewing allowance − sewing input. In each shipment week tap the box to mark whether the real sewing input for that week is OK (✓), not OK (✗) or not checked.'),
    notes === null ? h('p.error', 'Remarks and week marks cannot be saved yet: run the sewing notes SQL update (2026-12-07-sewing-notes.sql) in Supabase.') : '');
  const drawBlock = (s) => {
    const rows = getRows();
    let blockEl;
    const latest = latestByColor(s.daily_progress ?? []);
    const codes = [...new Set(s.sap_lines.map((l) => l.color_code))].sort();
    // Typing a figure updates this row's balance, source and totals in place; "Use" and "Fill all" redraw just this style. The page never reloads.
    const save = async (code, value, source, inPlace) => {
      await db.setSewInput(s.id, code, today(), value, source);
      const fresh = (await reloadData()).styles.find((x) => x.id === s.id);
      if (inPlace) patch(blockEl, fresh); else { const next = drawBlock(fresh); blockEl.replaceWith(next); }
    };
    const saveNote = async (code, week, values) => {
      try { await db.saveSewingNote(s.id, code, week, values); } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); return false; }
      const key = `${s.id}|${code}|${week}`;
      const cur = noteOf.get(key) ?? { styleId: s.id, colorCode: code, week, remarks: '', mark: null };
      noteOf.set(key, Object.assign(cur, values));
      return true;
    };
    const qtyOf = (code) => s.sap_lines.filter((l) => l.color_code === code).reduce((t, l) => t + Number(l.qty), 0);
    const wq = new Map(codes.map((c) => [c, weekQty(rows, s.sap_name, c)]));
    const wl = new Map(codes.map((c) => [c, weekLines(rows, s.sap_name, c)]));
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
        onchange: () => { if (input.value !== '' && Number(input.value) >= 0) save(code, Math.round(Number(input.value)), 'manual', true); } });
      const qty = qtyOf(code), bal = inputBalance(qty, p.sew_input ?? 0, s.sew_pct ?? 3);
      totOrder += qty; totCut += Number(p.cut_total) || 0; totIn += Number(p.sew_input) || 0; totBal += bal;
      const remarks = h('input.cell.remarks', { type: 'text', maxLength: 200, placeholder: 'Remarks', disabled: notes === null, value: noteOf.get(`${s.id}|${code}|`)?.remarks ?? '',
        onchange: () => saveNote(code, '', { remarks: remarks.value }) });
      return h('tr', { 'data-code': code }, h('td.color', colLabel(code)), h('td.num', fmt.qty(qty)),
        h('td.num', fmt.qty(p.cut_total)), h('td.num', report === undefined ? '—' : fmt.qty(report)),
        h('td', report === undefined ? '' : h('button', { onclick: () => save(code, Number(report), `cutting report ${p.day}`, false) }, 'Use ▸')),
        h('td.num', input), h('td.small.source', p.sew_source ?? ''),
        h(`td.num.bal${bal > 0.5 ? '' : '.done'}`, fmt.qty(Math.round(bal))), h('td', remarks),
        ...weeks.flatMap((w) => {
          const q = wq.get(code)[w];
          if (q) weekTot[w] += q;
          // the week's qty; hovering it lists each line behind it: last 3 digits of the PO, country and qty
          const lines = wl.get(code)[w] ?? [];
          const cell = h('td.num.wk-start.wk-lines', { 'data-qty': q },
            h('span.wk-qty', { tabindex: lines.length ? 0 : null }, fmt.qty(q)),
            lines.length ? h('div.wk-tip', ...lines.map((x) => h('div.wk-line', h('span.po3', { title: `PO ${x.po}` }, `…${x.po3}`), h('span.ctry', x.country), h('span.q', fmt.qty(x.qty))))) : '');
          return q ? [cell, markCell(code, w)] : [h('td.num.wk-start.dash', '–'), h('td.mark-cell.dash', '–')];
        }));
    });
    const total = h('tr.sew-total', h('td', 'Total'), h('td.num', fmt.qty(totOrder)), h('td.num', fmt.qty(totCut)), h('td'), h('td'), h('td.num', { 'data-t': 'in' }, fmt.qty(totIn)), h('td'),
      h('td.num', { 'data-t': 'bal' }, fmt.qty(Math.round(totBal))), h('td'), ...weeks.flatMap((w) => [h('td.num.wk-start', weekTot[w] ? fmt.qty(weekTot[w]) : '–'), h('td')]));
    const widths = [...SEW_COLS.map(([, w]) => w), ...weeks.flatMap(() => [190, 54])];
    const table = h('table.sewing.navgrid', { 'data-style': s.sap_name, style: { width: `${widths.reduce((a, b) => a + b, 0)}px` } },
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
      const fresh = (await reloadData()).styles.find((x) => x.id === s.id);
      blockEl.replaceWith(drawBlock(fresh));
    } }, 'Fill all from cutting report');
    blockEl = h('div', { 'data-style': s.sap_name }, h('div.row', h('h3', s.sap_name), fillAll), h('div.table-wrap.sew-wrap', table));
    return blockEl;
  };
  // update the typed-in row (balance, source, totals) without redrawing, so the cursor and scroll stay where they are
  const patch = (blockEl, s) => {
    const latest = latestByColor(s.daily_progress ?? []);
    let totIn = 0, totBal = 0;
    for (const tr of blockEl.querySelectorAll('tr[data-code]')) {
      const code = tr.dataset.code, p = latest.get(`${s.id}|${code}`) ?? {};
      const qty = s.sap_lines.filter((l) => l.color_code === code).reduce((t, l) => t + Number(l.qty), 0);
      const bal = inputBalance(qty, p.sew_input ?? 0, s.sew_pct ?? 3);
      totIn += Number(p.sew_input) || 0; totBal += bal;
      tr.querySelector('.source').textContent = p.sew_source ?? '';
      const td = tr.querySelector('td.bal'); td.textContent = fmt.qty(Math.round(bal)); td.className = `num bal${bal > 0.5 ? '' : ' done'}`;
      const input = tr.querySelector('input.sew'); if (document.activeElement !== input) input.value = p.sew_input ?? '';
    }
    blockEl.querySelector('[data-t="in"]').textContent = fmt.qty(totIn);
    blockEl.querySelector('[data-t="bal"]').textContent = fmt.qty(Math.round(totBal));
  };
  for (const s of order.styles) box.append(drawBlock(s));
  return box;
}

function allowancesPanel(order) {
  return h('div.card', h('h3', 'Allowances per style'), h('table.navgrid', { id: 'allowances' },
    h('thead', h('tr', h('th', 'Style'), h('th.num', 'Cutting allowance %'), h('th.num', 'Sewing allowance %'))),
    h('tbody', order.styles.map((s) => {
      const cut = h('input.cell.cut', { type: 'number', min: 0, step: 'any', value: String(s.cut_pct) });
      const sew = h('input.cell.sew-pct', { type: 'number', min: 0, step: 'any', value: String(s.sew_pct) });
      const save = async () => { await db.saveStyleAllowances(s.id, Number(cut.value), Number(sew.value)); s.cut_pct = Number(cut.value); s.sew_pct = Number(sew.value); };
      cut.addEventListener('change', save); sew.addEventListener('change', save);
      return h('tr', h('td', s.sap_name), h('td.num', cut), h('td.num', sew));
    }))));
}
