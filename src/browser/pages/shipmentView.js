// shipmentView.js — "Production", like the planners' Sewing sheet: one row per shipment line + color
// (PO item from the PDF, or SAP date marked * when the PO has no PDF yet) with country, IHOD, price, qty, manual
// priority, and cutting / print / emb / sewing split over the lines in fill order, balances and status.
// Below: sewing input per style + color (typed, or "Use ▸" the cutting report's Total Input) and allowances.
// Depends on: db, ui, soNav, flagsPanel, lib/views, lib/progress.
import { db } from '../db.js';
import { h, fmt, helpNote } from '../ui.js';
import { soNav } from './soNav.js';
import { flagsPanel } from './flagsPanel.js';
import { styleFilter } from './styleFilter.js';
import { styleFromHash } from '../layout.js';
import { buildShipmentRows, buildFabricRows } from '../../lib/views.js';
import { latestByColor } from '../../lib/progress.js';
import { columnFilters } from '../columnFilter.js';
import { enableGridNav } from '../gridNav.js';
import { inputBalance, weekQty, weekLines, nextMark, fabricsForColor } from '../../lib/sewingWeeks.js';
import { weekOf } from '../../lib/shipmentWeeks.js';
import { applyLineSewing, weekMark, itemKey } from '../../lib/sewingLines.js';

const today = () => new Date().toLocaleDateString('en-CA');   // local date, YYYY-MM-DD

const partsTitle = (parts, kind) => Object.values(parts?.[kind] ?? {}).map((p) => `${p.name ?? 'part'}: in ${p.in}, out ${p.out}`).join('\n');

export async function render(el, { soNo }) {
  let order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  // the planner's per-line sewing input, remarks and ok / not-ok marks (SQL update 2026-12-09); without it the columns are read-only
  let lineNotes = null;
  try { lineNotes = await db.getSewingLines(); } catch { lineNotes = null; }
  const withNotes = (o) => applyLineSewing(buildShipmentRows(o), lineNotes ?? [], (id) => o.styles.find((x) => x.id === id)?.sew_pct ?? 3);
  let rows = withNotes(order);
  // how the lines of a style are ordered: by shipment date (default), or colour by colour (each colour's lines together, then by date)
  let sortMode = 'date';
  try { sortMode = localStorage.getItem('prod-sort') === 'color' ? 'color' : 'date'; } catch { /* keep the default */ }
  // styles the planner folded (main table and sewing section alike); remembered per SO in this browser and kept when the page redraws after a save
  const foldKey = `prod-folded-${soNo}`;
  let folded = new Set();
  try { folded = new Set(JSON.parse(localStorage.getItem(foldKey) ?? '[]')); } catch { /* none folded */ }
  const saveFolded = () => { try { localStorage.setItem(foldKey, JSON.stringify([...folded])); } catch { /* not remembered */ } };
  // order of the styles: A–Z (default), earliest shipment first, or biggest sewing balance first
  let styleOrder = 'name';
  try { const v = localStorage.getItem('prod-style-order'); if (['name', 'ship', 'balance'].includes(v)) styleOrder = v; } catch { /* A–Z */ }
  const orderedStyles = () => {
    const names = [...new Set(rows.map((r) => r.styleName))];
    const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    const of = (name) => rows.filter((r) => r.styleName === name);
    if (styleOrder === 'ship') { const first = (n) => of(n).map((r) => r.ihod).filter(Boolean).sort()[0] ?? '9999'; return names.sort((a, b) => first(a).localeCompare(first(b)) || byName(a, b)); }
    if (styleOrder === 'balance') { const bal = (n) => of(n).reduce((t, r) => t + (Number(r.sewBalance) || 0), 0); return names.sort((a, b) => bal(b) - bal(a) || byName(a, b)); }
    return names.sort(byName);
  };
  // remarks and the weekly ok / not-ok marks live in their own small table (SQL update 2026-12-07); without it the page still works but cannot save them
  let notes = null;
  try { notes = await db.getSewingNotes(); } catch { notes = null; }
  // Grouped by style: a header per style (tap to fold), its lines (PO / item / colour), then a subtotal; a grand total at the bottom.
  const cols = ['PO', 'Item', 'Form', 'Country', 'IHOD', 'Color', 'Price', 'Qty', 'Priority',
    'Cutting', 'Cut bal', 'Print in', 'Print out', 'Emb in', 'Emb out', 'Sewing input', 'Sew bal', 'OK?', 'Remarks 1', 'Remarks 2', 'Status'];
  const sum = (list, f) => list.reduce((t, r) => t + (Number(r[f]) || 0), 0);
  const totalsRow = (cls, label, list) => {
    const covered = list.filter((r) => r.status === 'covered').length;
    return h(`tr.${cls}`, h('td', { colSpan: 7 }, label), h('td.num', fmt.qty(sum(list, 'qty'))), h('td'),
      h('td.num.cut-sub', fmt.qty(sum(list, 'cut'))), h('td.num', fmt.qty(Math.round(sum(list, 'cutBalance')))),
      h('td.num', fmt.qty(sum(list, 'printIn'))), h('td.num', fmt.qty(sum(list, 'printOut'))), h('td.num', fmt.qty(sum(list, 'embIn'))), h('td.num', fmt.qty(sum(list, 'embOut'))),
      h('td.num.sew-sub', fmt.qty(sum(list, 'sew'))), h('td.num', fmt.qty(Math.round(sum(list, 'sewBalance')))), h('td'), h('td'), h('td'), h('td.small', `${covered} of ${list.length} covered`));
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
    const lineArgs = [{ poNo: r.poNo, itemNo: itemKey(r) }];
    const off = lineNotes === null;
    const colourRows = () => rows.filter((x) => x.styleId === r.styleId && x.colorCode === r.colorCode);
    const sewIn = h('input.cell.sew-line', { type: 'number', min: 0, step: 1, disabled: off, 'data-pk': `sew|${r.poNo}|${itemKey(r)}|${r.colorCode}|${r.styleId}`, value: String(r.sew ?? 0), title: 'Typed figure for this line. The colour total below becomes the sum of its lines.',
      onchange: async () => {
        const v = sewIn.value === '' ? 0 : Math.max(0, Math.round(Number(sewIn.value)));
        try {
          const mine = colourRows();
          // the first typed figure of a colour keeps the other lines at their automatic figures, so they do not drop to 0
          const items = mine.map((x) => ({ poNo: x.poNo, itemNo: itemKey(x), sewInput: itemKey(x) === itemKey(r) && x.poNo === r.poNo ? v : Math.round(Number(x.sew) || 0) }));
          await db.saveSewingLineInputs(r.styleId, r.colorCode, items);
          await db.setSewInput(r.styleId, r.colorCode, today(), items.reduce((t, x) => t + x.sewInput, 0), 'line entries');
        } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); }
        await reloadData();
      } });
    const mk = r.note?.mark ?? null;
    const markBtn = h('button.mark', { type: 'button', disabled: off, title: 'Tap: ✓ OK → ✗ not OK → not checked',
      onclick: async () => { try { await db.saveSewingLines(r.styleId, r.colorCode, lineArgs, { mark: nextMark(mk) }); } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); return; } await reloadData(); } }, mk === 'ok' ? '✓' : mk === 'not' ? '✗' : '·');
    markBtn.className = `mark${mk ? ` ${mk}` : ''}`;
    const remark = (field, label) => { const i = h('input.cell.line-remark', { type: 'text', maxLength: 200, placeholder: label, disabled: off, value: r.note?.[field] ?? '',
      onchange: async () => { try { await db.saveSewingLines(r.styleId, r.colorCode, lineArgs, { [field]: i.value }); const n = lineNotes.find((x) => x.styleId === r.styleId && x.colorCode === r.colorCode && x.poNo === r.poNo && x.itemNo === itemKey(r)); if (n) n[field] = i.value.trim(); else lineNotes.push({ styleId: r.styleId, colorCode: r.colorCode, poNo: r.poNo, itemNo: itemKey(r), sewInput: null, remarks1: '', remarks2: '', mark: null, [field]: i.value.trim() }); } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); } } }); return i; };
    const statusCls = r.status === 'covered' ? 'pill.ok' : r.status === 'not started' ? 'pill' : 'pill.warn';
    return h('tr.line', { 'data-frow': 1 }, h('td.nowrap', `${r.poNo}${r.fromSap ? '*' : ''}`), h('td', r.itemNo ?? ''),
      h('td', r.formName ?? ''), h('td', r.country ?? (r.fromSap ? '' : h('span.warn-mark', '⚠'))), h('td.nowrap', fmt.date(r.ihod)), h('td', `${r.colorCode} ${r.colorDesc ?? ''}`),
      h('td.num', fmt.dec(r.price)), h('td.num', fmt.qty(r.qty)), h('td.num', pr),
      h('td.num.cut', fmt.qty(r.cut)), h('td.num', fmt.qty(Math.round(r.cutBalance))),
      h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printIn)), h('td.num', { title: partsTitle(r.parts, 'print') }, fmt.qty(r.printOut)),
      h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embIn)), h('td.num', { title: partsTitle(r.parts, 'emb') }, fmt.qty(r.embOut)),
      h('td.num.sew', sewIn), h('td.num', fmt.qty(Math.round(r.sewBalance))), h('td.mark-cell', markBtn), h('td', remark('remarks1', 'Remarks 1')), h('td', remark('remarks2', 'Remarks 2')), h('td', h(`span.${statusCls}`, r.status)));
  };
  const buildTable = () => {
  const styleNames = orderedStyles();
  const bodies = styleNames.map((name) => {
    const list = rows.filter((r) => r.styleName === name);
    if (sortMode === 'color') list.sort((a, b) => String(a.colorCode).localeCompare(String(b.colorCode)) || `${a.ihod ?? '9999'}|${a.poNo}|${a.itemNo ?? ''}`.localeCompare(`${b.ihod ?? '9999'}|${b.poNo}|${b.itemNo ?? ''}`));
    const season = list.find((r) => r.season)?.season, styleNo = list.find((r) => r.styleNo)?.styleNo;
    const head = h('tr.style-head', { onclick: (e) => { const tb = e.currentTarget.parentElement; tb.classList.toggle('folded'); const f = tb.classList.contains('folded'); f ? folded.add(name) : folded.delete(name); saveFolded(); e.currentTarget.querySelector('.chev').textContent = f ? '▶' : '▼'; syncSewFold(); } },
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
  if (styleFromHash()) filter.set(styleFromHash());   // opened from a style link: show just that style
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
    if (pk) [...tableWrap.querySelectorAll('input[data-pk]')].find((i) => i.dataset.pk === pk)?.focus();
  };
  // After any save: fresh order + per-line notes, table redrawn in place, and the sewing section below follows (its totals, balances and week marks come from the lines).
  const sewingHost = h('div');
  const drawSewing = () => { sewingHost.replaceChildren(sewingPanel(order, () => rows, notes, ctx)); applyStyleFilter(); };
  // the sewing section follows the same folds as the table above
  const syncSewFold = () => sewingHost.querySelectorAll('div.sew-block[data-style]').forEach((b) => { const f = folded.has(b.dataset.style); b.classList.toggle('folded', f); const c = b.querySelector('.chev'); if (c) c.textContent = f ? '▶' : '▼'; });
  const setAllFolded = (fold) => { folded = fold ? new Set(rows.map((r) => r.styleName)) : new Set(); saveFolded(); redrawTable(); syncSewFold(); };
  const reloadData = async ({ sewing = true } = {}) => {
    order = await db.getOrder(soNo);
    if (lineNotes !== null) { try { lineNotes = await db.getSewingLines(); } catch { /* keep the old list */ } }
    rows = withNotes(order); redrawTable(); if (sewing) drawSewing(); return order;
  };
  // the section's own typing ("Sewing input" total, "Use", "Fill all") goes back to the automatic split of the lines
  const ctx = { reloadData: () => reloadData({ sewing: false }), hasLines: lineNotes !== null, orderedStyles: () => orderedStyles(), folded: () => folded,
    toggleFold: (name) => { folded.has(name) ? folded.delete(name) : folded.add(name); saveFolded(); redrawTable(); syncSewFold(); },
    clearLines: async (styleId, code) => { if (lineNotes !== null) await db.clearSewingLineInputs(styleId, code); },
    // a week mark tapped in the section sets that mark on every line of the colour in that week
    markWeek: async (styleId, code, week, mark) => { const list = rows.filter((x) => x.styleId === styleId && x.colorCode === code && weekOf(x.ihod) === week).map((x) => ({ poNo: x.poNo, itemNo: itemKey(x) }));
      if (list.length) await db.saveSewingLines(styleId, code, list, { mark });
      lineNotes = await db.getSewingLines(); rows = withNotes(order); redrawTable(); } };
  redrawTable();
  drawSewing();
  enableGridNav(el);
  const sortSel = h('select', { id: 'prod-sort', title: 'Order of the lines inside each style',
    onchange: () => { sortMode = sortSel.value; try { localStorage.setItem('prod-sort', sortMode); } catch { /* not saved */ } redrawTable(); } },
    h('option', { value: 'date', selected: sortMode === 'date' }, 'By shipment date'), h('option', { value: 'color', selected: sortMode === 'color' }, 'Colorwise (colour under style)'));
  const styleSel = h('select', { id: 'prod-style-sort', title: 'Order of the styles (table and sewing section)',
    onchange: () => { styleOrder = styleSel.value; try { localStorage.setItem('prod-style-order', styleOrder); } catch { /* not saved */ } redrawTable(); drawSewing(); syncSewFold(); } },
    h('option', { value: 'name', selected: styleOrder === 'name' }, 'Style A–Z'), h('option', { value: 'ship', selected: styleOrder === 'ship' }, 'Earliest shipment first'),
    h('option', { value: 'balance', selected: styleOrder === 'balance' }, 'Biggest sewing balance first'));
  el.append(soNav(soNo, 'shipment'), h('h1', 'Production'), filter.el, h('div.row', h('label', 'Sort styles ', styleSel), h('label', 'Sort lines ', sortSel),
    h('button', { type: 'button', id: 'prod-expand-all', 'data-icon': 'expand', onclick: () => setAllFolded(false) }, 'Expand all'), h('button', { type: 'button', id: 'prod-collapse-all', 'data-icon': 'collapse', onclick: () => setAllFolded(true) }, 'Collapse all')),
    h('p.muted.small', '* = PO without a PDF yet (SAP quantities and dates). Production totals are split over the lines in fill order: priority → earliest IHOD → ' +
      `${order.buyer?.last_country ?? 'last country'} last → PO → item. Hover print/emb figures for each part (the lowest part counts).`),
    lineNotes === null ? h('p.error', 'Line sewing input, remarks and marks cannot be saved yet: run the sewing lines SQL update (2026-12-09-sewing-lines.sql) in Supabase.') : '',
    sewingHost,          // the sewing section comes first (owner, 8 Dec 2026), then the PO-line table
    filterBar,
    tableWrap,
    allowancesPanel(order),
    flagsPanel(order));
}

// Print / Emb in & out come from the printing and embroidery reports (Daily uploads); the lowest part counts (owner, 11 Dec 2026)
const SEW_COLS = [['Color', 170], ['Order qty', 80], ['Cutting', 80], ['Cutting report input', 110], ['', 56], ['Print in', 72], ['Print out', 72], ['Emb in', 72], ['Emb out', 72], ['Sewing input', 100], ['Source', 100], ['Input balance', 100], ['Remarks', 200]];
const weekLabel = (w) => { const d = new Date(`${w}T00:00:00Z`); return `${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`; };

function sewingPanel(order, getRows, notes, ctx) {
  const { reloadData } = ctx;
  // Each STYLE shows its own shipment weeks from the first week column (owner, 5 Dec 2026): column 1 = the style's first shipment week, for every
  // colour of the style; the dates are in the style's heading. Every style gets the same number of columns (the busiest style) so the tables line up.
  const ownWeeks = (styleName, code) => Object.entries(weekQty(getRows(), styleName, code)).filter(([, q]) => q).map(([w]) => w);
  const styleWeeks = (s) => [...new Set([...new Set(s.sap_lines.map((l) => l.color_code))].flatMap((c) => ownWeeks(s.sap_name, c)))].sort();
  const nWeeks = Math.max(0, ...order.styles.map((s) => styleWeeks(s).length));
  const weeks = Array.from({ length: nWeeks }, (_, i) => i);
  const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  const noteOf = new Map((notes ?? []).map((n) => [`${n.styleId}|${n.colorCode}|${n.week}`, n]));
  // hover on a colour name: its fabrics with required, received and balance (owner, 7 Dec 2026)
  const fabricRows = buildFabricRows(order).rows;
  const q1 = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 1 });
  const colorCell = (styleName, code, label) => {
    const fabs = fabricsForColor(fabricRows, styleName, code);
    return h('td.color.fab-hover.float-cell', { tabindex: 0 }, h('span.fab-name', label),
      h('div.fab-tip.float-src', fabs.length
        ? [h('div.fab-row.fab-th', h('span', 'Fabric / trim'), h('span', 'Required'), h('span', 'Received'), h('span', 'Balance')),
          ...fabs.map((f, i) => h(`div.fab-row${f.isTrim && !fabs[i - 1]?.isTrim ? '.trim-first' : ''}`, h('span.fab-desc', f.isTrim ? h('span.trim-tag', 'Trim') : '', f.description), h('span', `${q1(f.required)} ${f.unit}`), h('span', q1(f.received)),
            h(`span${f.balance > 0.005 ? '.short' : '.ok'}`, f.balance > 0.005 ? q1(f.balance) : '✓')))]
        : h('div.muted', 'No fabric or trim linked to this colour (check Colors)')));
  };
  const box = h('div.card', h('h3', 'Sewing input (running total per color)'),
    helpNote('Type the total sewing input to date, or use the figure from the latest cutting report. Nothing is copied automatically. Input balance = order qty + sewing allowance − sewing input. In each shipment week tap the box to mark whether the real sewing input for that week is OK (✓), not OK (✗) or not checked.'),
    notes === null ? h('p.error', 'Remarks and week marks cannot be saved yet: run the sewing notes SQL update (2026-12-07-sewing-notes.sql) in Supabase.') : '');
  const drawBlock = (s) => {
    const rows = getRows();
    let blockEl;
    const latest = latestByColor(s.daily_progress ?? []);
    const codes = [...new Set(s.sap_lines.map((l) => l.color_code))].sort();
    // Typing a figure updates this row's balance, source and totals in place; "Use" and "Fill all" redraw just this style. The page never reloads.
    const save = async (code, value, source, inPlace) => {
      await ctx.clearLines(s.id, code);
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
      const b = h('button.mark', { type: 'button', disabled: notes === null || !ctx.hasLines, title: 'Tap: ✓ OK → ✗ not OK → not checked' });
      const current = () => weekMark(getRows(), s.id, code, w, noteOf.get(`${s.id}|${code}|${w}`)?.mark ?? null);
      const paint = () => { const m = current(); b.textContent = m === 'ok' ? '✓' : m === 'not' ? '✗' : m === 'part' ? '½' : '·'; b.className = `mark${m ? ` ${m}` : ''}`; b.title = m === 'part' ? 'Some lines of this week are marked, not all. Tap to mark them all ✓.' : 'Tap: ✓ OK → ✗ not OK → not checked (sets every line of this week)'; };
      b.onclick = async () => { const next = nextMark(current() === 'part' ? null : current()); if (!(await saveNote(code, w, { mark: next }))) return; try { await ctx.markWeek(s.id, code, w, next); } catch (ex) { alert(`Could not save: ${ex.message ?? ex}`); } paint(); };
      paint();
      return h('td.mark-cell', b);
    };
    let totOrder = 0, totCut = 0, totIn = 0, totBal = 0;
    const pe = { print_in: 0, print_out: 0, emb_in: 0, emb_out: 0 };
    // one print / emb figure; hovering it lists each part (front, back, sleeve…) when the report had several
    const peCell = (p, k) => {
      const v = p[k];
      if (v === undefined || v === null) return h('td.num.pe.muted', '–');
      pe[k] += Number(v) || 0;
      const t = k.startsWith('print') ? 'print' : 'emb', io = k.endsWith('_in') ? 'in' : 'out';
      const parts = Object.entries(p.parts?.[t] ?? {}).filter(([, x]) => x && x[io] !== undefined);
      return h('td.num.pe', parts.length > 1 ? { title: parts.map(([name, x]) => `${x.name ?? name}: ${fmt.qty(x[io])}`).join('\n') } : {}, fmt.qty(v));
    };
    const sw = styleWeeks(s);
    const weekTot = Object.fromEntries(sw.map((w) => [w, 0]));
    const body = codes.map((code) => {
      const p = latest.get(`${s.id}|${code}`) ?? {};
      const report = p.sew_input_report;
      const input = h('input.cell.sew', { type: 'number', min: 0, step: 1, value: p.sew_input ?? '',
        onchange: () => { if (input.value !== '' && Number(input.value) >= 0) save(code, Math.round(Number(input.value)), 'manual', true); } });
      const qty = qtyOf(code), bal = inputBalance(qty, p.sew_input ?? 0, s.sew_pct ?? 3);
      totOrder += qty; totCut += Number(p.cut_total) || 0; totIn += Number(p.sew_input) || 0; totBal += bal;
      const remarks = h('input.cell.remarks', { type: 'text', maxLength: 200, placeholder: 'Remarks', disabled: notes === null, value: noteOf.get(`${s.id}|${code}|`)?.remarks ?? '',
        onchange: () => saveNote(code, '', { remarks: remarks.value }) });
      return h('tr', { 'data-code': code }, colorCell(s.sap_name, code, colLabel(code)), h('td.num', fmt.qty(qty)),
        h('td.num', fmt.qty(p.cut_total)), h('td.num', report === undefined ? '—' : fmt.qty(report)),
        h('td', report === undefined ? '' : h('button', { onclick: () => save(code, Number(report), `cutting report ${p.day}`, false) }, 'Use ▸')),
        peCell(p, 'print_in'), peCell(p, 'print_out'), peCell(p, 'emb_in'), peCell(p, 'emb_out'),
        h('td.num', input), h('td.small.source', p.sew_source ?? ''),
        h(`td.num.bal${bal > 0.5 ? '' : '.done'}`, fmt.qty(Math.round(bal))), h('td', remarks),
        ...weeks.flatMap((i) => {
          const w = sw[i];
          if (!w) return [h('td.num.wk-start.none'), h('td.mark-cell.none')];   // this style has fewer shipment weeks
          const q = wq.get(code)[w];
          if (q) weekTot[w] += q;
          // the week's qty; hovering it lists each line behind it: last 3 digits of the PO, country and qty
          const lines = wl.get(code)[w] ?? [];
          const cell = h('td.num.wk-start.wk-lines', { 'data-qty': q, 'data-week': w },
            h('span.wk-qty', { tabindex: lines.length ? 0 : null }, fmt.qty(q)),
            lines.length ? h('div.wk-tip', ...lines.map((x) => h('div.wk-line', h('span.po3', { title: `PO ${x.po}` }, `…${x.po3}`), h('span.ctry', x.country), h('span.q', fmt.qty(x.qty))))) : '');
          return q ? [cell, markCell(code, w)] : [h('td.num.wk-start.dash', '–'), h('td.mark-cell.dash', '–')];
        }));
    });
    const total = h('tr.sew-total', h('td', 'Total'), h('td.num', fmt.qty(totOrder)), h('td.num', fmt.qty(totCut)), h('td'), h('td'),
      ...['print_in', 'print_out', 'emb_in', 'emb_out'].map((k) => h('td.num', pe[k] ? fmt.qty(pe[k]) : '')), h('td.num', { 'data-t': 'in' }, fmt.qty(totIn)), h('td'),
      h('td.num', { 'data-t': 'bal' }, fmt.qty(Math.round(totBal))), h('td'), ...weeks.flatMap((i) => [h('td.num.wk-start', sw[i] && weekTot[sw[i]] ? fmt.qty(weekTot[sw[i]]) : ''), h('td')]));
    const widths = [...SEW_COLS.map(([, w]) => w), ...weeks.flatMap(() => [78, 48])];
    const table = h('table.sewing.navgrid', { 'data-style': s.sap_name, style: { width: `${widths.reduce((a, b) => a + b, 0)}px` } },
      h('colgroup', widths.map((w) => h('col', { style: { width: `${w}px` } }))),
      h('thead',
        h('tr', SEW_COLS.map(([t]) => h('th', { rowSpan: 2 }, t)), weeks.map((i) => h('th.wk-name', { colSpan: 2, 'data-week': sw[i] ?? '' }, `${ordinal(i + 1)} shipment`, sw[i] ? h('div.wk-when', `Wk ${weekLabel(sw[i])}`) : ''))),
        h('tr', weeks.flatMap(() => [h('th.num.wk-start', 'Order'), h('th', 'OK?')]))),
      h('tbody', body), h('tfoot', total));
    const fillAll = h('button', { onclick: async () => {
      for (const code of codes) {
        const p = latest.get(`${s.id}|${code}`);
        if (p?.sew_input_report !== undefined) { await ctx.clearLines(s.id, code); await db.setSewInput(s.id, code, today(), Number(p.sew_input_report), `cutting report ${p.day}`); }
      }
      const fresh = (await reloadData()).styles.find((x) => x.id === s.id);
      blockEl.replaceWith(drawBlock(fresh));
    } }, 'Fill all from cutting report');
    const isFolded = ctx.folded?.().has(s.sap_name);
    blockEl = h(`div.sew-block${isFolded ? '.folded' : ''}`, { 'data-style': s.sap_name },
      h('div.row', h('h3.sew-head', { title: 'Fold / unfold this style', onclick: () => ctx.toggleFold?.(s.sap_name) }, h('span.chev', isFolded ? '▶' : '▼'), ' ', s.sap_name), fillAll), h('div.table-wrap.sew-wrap', table));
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
  const byName = new Map(order.styles.map((s) => [s.sap_name, s]));
  const names = ctx.orderedStyles?.() ?? order.styles.map((s) => s.sap_name);
  for (const s of [...names.map((n) => byName.get(n)).filter(Boolean), ...order.styles.filter((s) => !names.includes(s.sap_name))]) box.append(drawBlock(s));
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
