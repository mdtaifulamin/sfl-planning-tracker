// weekSheet.js — draws one shipment week as the owner's "24-Nov" sheet: per style a block with, for every shipment line, a
// header row (typed Scan qty, Short Qty, TR, Line Number, Remarks) and its fabric rows (typed cutting status, a "Correct" button),
// then a Total row (typed merchandiser name). It only draws and reports what the planner typed: saving is done by `handlers`.
// Like the owner's sheet: a style's shipment lines (PO, country, order qty, typed boxes) go down the left and its cumulative fabric
// rows (all countries/PO items added up) down the right of the SAME rows.
// handlers: line(line, values), fabric(row, values), merchandiser(block, name), correct(row, {field,value,reason}|null), adjust(row, qty|null)
// Depends on: ui.js. Used by: pages/shipments.js.
import { fabricPart } from '../../lib/fabricPart.js';
import { h, fmt, clear } from '../ui.js';
import { rowVisible } from '../../lib/columnFilter.js';
import { newSoLayout, styleHref } from '../layout.js';

// new SO layout: the style name opens that style in its SO (Fabric page); usual layout: plain text
const styleCell = (block) => h('td', block.styleId && newSoLayout() ? h('a.style-link', { href: styleHref(block.soNo, block.styleName, 'fabric'), title: 'Open this style in its SO (Fabric)' }, block.styleName) : block.styleName);

export const HEAD = ['SO', 'Style', 'PO', 'Destination', 'Style Number', 'Order qty', 'Scan qty', 'Short Qty', 'TR', 'Line Number', 'Remarks', 'Unit', 'Fabric color',
  'Fabric consumption', 'Fabric QTY', 'Received', 'Bal. adj.', 'Deli. Bal', 'Colorwise qty', 'Cut Qty', 'Cut Bal', 'Remarks (cutting)', 'Fab. Del. Date', 'Item', 'Fix'];
export const LEFT_COLS = 11;      // SO … Remarks belong to the shipment lines (left); Unit … Fix to the fabric rows (right)
const FIELD_LABEL = { fabricQty: 'Fabric QTY', received: 'Received', cutQty: 'Cut Qty' };
/** Column groups that can be folded away like Excel's column grouping (indexes into HEAD); SO, Style, PO, Order qty, Unit, Fabric color and Deli. Bal always stay. */
export const GROUPS = [
  { id: 'line', label: 'Line details', cols: [3, 4] },
  { id: 'typed', label: 'Scan · Short · TR · Remarks', cols: [6, 7, 8, 9, 10] },
  { id: 'fabric', label: 'Fabric figures', cols: [13, 14, 15, 16] },
  { id: 'cut', label: 'Cutting', cols: [18, 19, 20, 21] },
  { id: 'deliv', label: 'Delivery · item', cols: [22, 23, 24] },
];
const HIDDEN_KEY = 'sheet-hidden-groups';
const loadHidden = () => { try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')); } catch { return new Set(); } };
const OPEN_LIMIT = 0.5;
/** Deli. Bal look: red while fabric is still to come, green when done */
const balClass = (v) => (typeof v === 'number' && v > OPEN_LIMIT ? 'num bal-open' : 'num bal-done');
const TOTAL_COLS = ['orderQty', 'scanQty', 'shortQty', 'fabricQty', 'received', 'adjust', 'deliBal', 'colorQty', 'cutQty', 'cutBal'];

const dec = (v) => (v === null || v === undefined ? '' : fmt.dec(v));
export const expectedText = (row) => (row.expectedFrom && row.expected && row.expectedFrom < row.expected ? `${fmt.date(row.expectedFrom)} – ${fmt.date(row.expected)}` : fmt.date(row.expected));
/** Texts of a shipment line's cells by column index (0 … 10): what the column filters look at. */
export const lineTexts = (lb, block) => {
  const l = lb.line, n = lb.note;
  return [l.soNo ?? block.soNo, block.styleName, l.poNo, l.destination, l.styleNo, dec(l.orderQty), dec(n.scanQty), dec(n.shortQty), n.tr, n.lineNumber, n.remarks].map((v) => (v === null || v === undefined ? '' : String(v)));
};
/** Texts of a fabric row's cells by column index (11 … 24; the first 11 stay empty). */
export const fabricTexts = (row) => [...Array(LEFT_COLS).fill(''), row.unit, `${row.description || row.material}${fabricPart(row.description) ? ` ${fabricPart(row.description)}` : ''}`, dec(row.consumption), dec(row.fabricQty), dec(row.received),
  row.adjust ? dec(row.adjust) : '', dec(row.deliBal), dec(row.colorQty), dec(row.cutQty), dec(row.cutBal), row.cuttingStatus ?? '', expectedText(row), row.itemType ?? '', ''].map((v) => (v === null || v === undefined ? '' : String(v)));

/**
 * filterBlock(block, filters) → the block with only the lines and fabric rows that pass, or null when it has nothing to show.
 * The left (lines) and right (fabric rows) of a style are two separate lists, so a filter on a left column only narrows the lines and
 * a filter on a right column only narrows the fabric rows. SO and Style filter the whole style. `total` stays the whole week's.
 */
export function filterBlock(block, filters) {
  if (!filters?.size) return block;
  const part = (from, to) => new Map([...filters].filter(([c]) => c >= from && c < to));
  const styleF = part(0, 2), leftF = part(2, LEFT_COLS), rightF = part(LEFT_COLS, HEAD.length);
  if (!rowVisible([block.soNo, block.styleName], styleF)) return null;
  const lines = block.lines.filter((lb) => rowVisible(lineTexts(lb, block), leftF));
  const fabrics = block.fabrics.filter((row) => rowVisible(fabricTexts(row), rightF));
  if (leftF.size && !lines.length) return null;
  if (rightF.size && !fabrics.length) return null;
  return { ...block, lines, fabrics };
}

export const blockKey = (b) => `${b.soNo}|${b.styleId ?? b.styleName}`;
const num = (col, v, extra = {}) => h('td.num', { 'data-col': col, ...extra }, v === null || v === undefined ? '' : fmt.dec(v));
/** Fabric consumption (kg per dozen) actually used; with a SAP BOM, under it "SAP x · Booking y" with the one used in bold —
 *  the bigger fabric need wins (owner, 6 Dec 2026); orange when the two are over 5% apart */
const consCell = (row) => {
  if (row.sapCons == null || row.consumption == null) return num('consumption', row.consumption);
  const b = row.bookingCons, off = b != null && row.sapCons ? Math.abs((b - row.sapCons) / row.sapCons) > 0.05 : false;
  const sapUsed = row.consUsed === 'sap';
  const part = (label, v, used) => (used ? h('b', `${label} ${v}`) : `${label} ${v}`);
  return h(`td.num.cons${off ? '.cons-off' : ''}`, { 'data-col': 'consumption', title: `SAP BOM ${fmt.dec(row.sapCons)} / dz, booking ${b == null ? '—' : fmt.dec(b)} / dz. The bigger fabric need is used: ${sapUsed ? 'SAP' : 'Booking'}.` },
    fmt.dec(row.consumption), h('small.sap-cons', part('SAP', fmt.dec(row.sapCons), sapUsed), ' · ', part('Booking', b == null ? '—' : fmt.dec(b), !sapUsed)));
};
const blanks = (n) => Array.from({ length: n }, () => h('td'));
const numberOrNull = (s) => (s.trim() === '' ? null : Number(s));
const typed = (cls, value, onchange, type = 'text') => h(`input.${cls}`, { type, value: value ?? '', step: type === 'number' ? 'any' : undefined, onchange });

function correctForm(row, handlers, close) {
  const msg = h('p.small.error');
  const startField = row.corrected?.field ?? 'received';
  const fields = Object.keys(FIELD_LABEL).filter((f) => !((row.isTrim || row.cutQty === null) && f === 'cutQty'));
  const appValue = (f) => (row.corrected?.field === f ? row.corrected.appValue : row[f]);
  const hint = h('span.small.muted');
  const value = h('input.corr-value', { type: 'number', step: 'any', value: row[startField] ?? '' });
  const reason = h('input.corr-reason', { type: 'text', placeholder: 'Why (required)', value: row.corrected?.reason ?? '' });
  const field = h('select.corr-field', { onchange: () => { value.value = row.corrected?.field === field.value ? row[field.value] : appValue(field.value); showHint(); } },
    fields.map((f) => h('option', { value: f, selected: f === startField }, FIELD_LABEL[f])));
  const showHint = () => { hint.textContent = ` App value: ${fmt.dec(appValue(field.value))}`; };
  showHint();
  const run = async (c) => { try { await handlers.correct(row, c); } catch (ex) { msg.textContent = ex.message ?? String(ex); } };
  return h('div.correct-form', h('strong', 'Correct '), field, hint, ' to ', value, ' ', reason, ' ',
    h('button.corr-save', { type: 'button', onclick: () => {
      if (value.value.trim() === '' || !Number.isFinite(Number(value.value))) { msg.textContent = 'Type the corrected number.'; return; }
      if (!reason.value.trim()) { msg.textContent = 'Type the reason for the correction.'; return; }
      run({ field: field.value, value: Number(value.value), reason: reason.value.trim() });
    } }, 'Save'),
    ' ', h('button.corr-clear', { type: 'button', disabled: !row.corrected, onclick: () => run(null) }, 'Clear correction'),
    ' ', h('button.corr-cancel', { type: 'button', onclick: close }, 'Cancel'),
    h('p.small.muted', 'One correction per fabric row: a new one replaces the old one. Clear it to go back to the app\'s number.'), msg);
}

/** Cut Qty: typed straight into the cell (kept as a correction with the reason "typed on the sheet"); "Use ▸" goes back to the cutting report's figure. */
function cutCell(row, handlers) {
  if (row.isTrim || row.cutQty === null) return h('td.num', { 'data-col': 'cutQty' });   // only body fabrics carry a Cut Qty box
  const typedHere = row.corrected?.field === 'cutQty';
  const input = h('input.cut-input', { type: 'number', step: 'any', min: 0, value: row.cutQty ?? '', title: typedHere ? `Typed. Cutting report: ${fmt.dec(row.corrected.appValue)}` : 'Type the cut qty, or leave the cutting report figure',
    onchange: () => {
      if (input.value.trim() === '') { if (typedHere) handlers.correct(row, null); else input.value = row.cutQty ?? ''; return; }
      const v = Number(input.value);
      if (!Number.isFinite(v) || v < 0) { input.value = row.cutQty ?? ''; return; }
      if (row.corrected && row.corrected.field !== 'cutQty' && !confirm(`This row already has a typed ${FIELD_LABEL[row.corrected.field]}. A row keeps one typed number, so this replaces it. Continue?`)) { input.value = row.cutQty ?? ''; return; }
      handlers.correct(row, { field: 'cutQty', value: v, reason: 'typed on the sheet' });
    } });
  return h(`td.num.cut-cell${typedHere ? '.corrected' : ''}`, { 'data-col': 'cutQty' }, input,
    // the "Use ▸" slot is always there (empty when not typed), so every Cut Qty box lines up (owner, 9 Dec 2026)
    typedHere ? h('button.cut-use', { type: 'button', title: `Use the cutting report figure (${fmt.dec(row.corrected.appValue)})`, onclick: () => handlers.correct(row, null) }, 'Use ▸') : h('span.cut-use-slot'));
}

/** Fab. Del. Date: a from – to range typed in the cell (a single date = leave "from" empty). The "to" day is the one the risk rules use. */
function expectedCell(row, handlers) {
  const from = h('input.exp-from', { type: 'date', value: row.expectedFrom ?? '', title: 'First delivery day (optional)' });
  const to = h('input.exp-to', { type: 'date', value: row.expected ?? '', title: 'Last delivery day' });
  const save = () => handlers.expected(row, from.value, to.value);
  from.onchange = save; to.onchange = save;
  return h('td.exp-range', { 'data-col': 'expected', 'data-f': expectedText(row) }, from, h('span.dash', ' – '), to);
}

/** Right half of a sheet row (Unit … Fix) for one cumulative fabric row; `getTr` finds the row the Fix form opens under. */
function fabricCells(row, handlers, getTr) {
  const mark = (field, v) => {
    const c = row.corrected?.field === field ? row.corrected : null;
    return num(field, v, c ? { class: 'num corrected', title: `Corrected from ${fmt.dec(c.appValue)}: ${c.reason}` } : {});
  };
  return [h('td', { 'data-col': 'unit' }, row.unit), h('td', { 'data-col': 'color' }, row.description || row.material, fabricPart(row.description) ? h('span.part', ` ${fabricPart(row.description)}`) : ''),
    consCell(row), mark('fabricQty', row.fabricQty), mark('received', row.received),
    h('td.adj', { 'data-col': 'adjust' }, h('input.adjust', { type: 'number', step: 'any', value: row.adjust ? String(row.adjust) : '', placeholder: '0',
      title: 'Balance adjustment: the part of the balance you will not need (e.g. 49). A minus number adds to the balance. Deli. Bal = Fabric QTY − Received − this.',
      onchange: (e) => handlers.adjust(row, numberOrNull(e.target.value)) })),
    num('deliBal', row.deliBal, row.adjust ? { class: `${balClass(row.deliBal)} adjusted`, title: `Adjusted by ${fmt.dec(row.adjust)} (before: ${fmt.dec(row.deliBal + row.adjust)})` } : { class: balClass(row.deliBal) }), num('colorQty', row.colorQty),
    cutCell(row, handlers), num('cutBal', row.cutBal),
    h('td', typed('cutting', row.cuttingStatus, (e) => handlers.fabric(row, { cuttingStatus: e.target.value }))),
    expectedCell(row, handlers), h('td', { 'data-col': 'itemType' }, row.itemType),
    h('td', h('button.correct', { type: 'button', title: 'Correct a number (with a reason)', onclick: () => {
      const tr = getTr();
      const open = tr.nextElementSibling?.classList.contains('correct-form-row');
      if (open) { tr.nextElementSibling.remove(); return; }
      const formRow = h('tr.correct-form-row', h('td', { colSpan: HEAD.length }, correctForm(row, handlers, () => formRow.remove())));
      tr.after(formRow);
    } }, '✎'))];
}

/** Destination cell; hovering it lists this PO item's colour-wise qty (owner, 7 Dec 2026) */
function destCell(lb, grey) {
  const l = lb.line, c = lb.colors;
  if (!c?.colors.length) return h(`td${grey}`, l.destination);
  return h(`td${grey}.dest-hover.float-cell`, { tabindex: 0 }, h('span.dest-name', l.destination),
    h('div.dest-tip.float-src', h('div.dest-tip-head', `PO ${l.poNo}${l.itemNo ? ` · ${l.itemNo}` : ''}`, c.fromSap ? h('small', ' (SAP, whole PO: no PDF yet)') : ''),
      ...c.colors.map((x) => h('div.dest-row', h('span', `${x.code} ${x.name}`.trim()), h('span.q', fmt.qty(x.qty)))),
      c.colors.length > 1 ? h('div.dest-row.dest-total', h('span', 'Total'), h('span.q', fmt.qty(c.colors.reduce((t, x) => t + x.qty, 0)))) : ''));
}

/** Left half of a sheet row (SO … Remarks) for one shipment line; the rest of the row is blank when there is no line. */
function lineCells(lb, block, handlers) {
  if (!lb) return [h('td', block.soNo), styleCell(block), ...blanks(9)];
  const l = lb.line, n = lb.note, grey = lb.inApp ? '' : '.not-in-app';
  const soCell = l.fileSoNo ? h('td.so-fixed', { title: `The buyer file says SO ${l.fileSoNo}, but PO ${l.poNo} belongs to SO ${l.soNo} in the app. Ask the finishing team to correct the file.` }, l.soNo, h('small', `⚠ file: ${l.fileSoNo}`)) : h('td', l.soNo);
  return [soCell, styleCell(block), h(`td${grey}`, l.poNo), destCell(lb, grey), h(`td${grey}`, l.styleNo), num('orderQty', l.orderQty),
    h('td', typed('scan', n.scanQty, (e) => handlers.line(l, { scanQty: numberOrNull(e.target.value) }), 'number')),
    h('td', typed('short', n.shortQty, (e) => handlers.line(l, { shortQty: numberOrNull(e.target.value) }), 'number')),
    h('td', typed('tr', n.tr, (e) => handlers.line(l, { tr: e.target.value }))),
    h('td', typed('line-no', n.lineNumber, (e) => handlers.line(l, { lineNumber: e.target.value }))),
    h('td', typed('line-remarks', n.remarks, (e) => handlers.line(l, { remarks: e.target.value })))];
}

/** Row i of a style: its i-th shipment line on the left, its i-th cumulative fabric row on the right (the owner's layout). */
function sheetRow(block, i, handlers) {
  const lb = block.lines[i], row = block.fabrics[i];
  const cls = ['tr', lb ? 'line-row' : '', row ? 'fabric-row' : '', lb && !lb.inApp && !row ? 'not-in-app' : ''].filter(Boolean).join('.');
  let tr;
  const right = row ? fabricCells(row, handlers, () => tr) : lb && !lb.inApp ? [h('td.muted.small', { colSpan: 14 }, 'Not in app (SO or PO)')] : blanks(14);
  tr = h(cls, lb ? { 'data-po': lb.line.poNo } : {}, ...lineCells(lb, block, handlers), ...right);
  return tr;
}

const totalCell = (c, v) => num(c, v, c === 'deliBal' ? { class: balClass(v) } : {});

/** One style block: a <tbody> of rows (line on the left, fabric on the right) and the Total row. */
export function drawBlock(block, handlers) {
  const total = h('tr.style-total', h('td'), h('td', `${block.styleName} Total`), h('td'),
    h('td', block.styleId ? typed('merchandiser', block.merchandiser, (e) => handlers.merchandiser(block, e.target.value.trim())) : ''),
    h('td'), ...TOTAL_COLS.slice(0, 3).map((c) => num(c, block.total[c])),
    // the style's "all OK" toggle for this week: when on, the whole style is shaded soft green
    h('td.style-ok-cell', { colSpan: 3 }, handlers.styleOk ? h('button.style-ok', { type: 'button', 'aria-pressed': String(!!block.allOk), title: block.allOk ? 'Marked all OK for this period: tap to undo' : 'Mark this style\'s shipment all OK for this period',
      onclick: () => handlers.styleOk(block, !block.allOk) }, h('span.sw'), block.allOk ? 'All OK' : 'Mark all OK') : ''), ...blanks(3),
    ...TOTAL_COLS.slice(3).map((c) => totalCell(c, block.total[c])), ...blanks(4));
  return h(`tbody${block.allOk ? '.all-ok' : ''}`, { 'data-style': blockKey(block) }, Array.from({ length: Math.max(block.lines.length, block.fabrics.length) }, (_, i) => sheetRow(block, i, handlers)), total);
}

/** Draws the whole sheet into `box` (a message when there is nothing to show). */
export function drawSheet(box, sheet, handlers, emptyText, f = {}) {
  clear(box);
  if (!sheet.blocks.length) { box.append(h('p.muted', emptyText)); return; }
  const shownBlocks = sheet.blocks.map((b) => filterBlock(b, f.filters)).filter(Boolean);
  const hidden = loadHidden();
  const groupOf = new Map(GROUPS.flatMap((g) => g.cols.map((c) => [c, g])));
  // Excel-like column groups: a band row over the headings, and [−]/[+] buttons that fold a group away (remembered in this browser)
  const cols = HEAD.map((_, i) => h('col', { className: `c${i}${groupOf.has(i) ? ` g-${groupOf.get(i).id}` : ''}`, style: groupOf.has(i) && hidden.has(groupOf.get(i).id) ? 'visibility:collapse' : '' }));
  const band = [];
  for (let i = 0; i < HEAD.length; i++) {
    const g = groupOf.get(i);
    if (!g) { band.push(h('th.band-blank')); continue; }
    if (g.cols[0] !== i) continue;
    band.push(h('th.band-group', { colSpan: g.cols.length, 'data-group': g.id }, g.label));
  }
  const toggles = h('div.col-groups', { id: 'col-groups' }, h('span.small.muted', 'Columns: '), GROUPS.map((g) => h('button.col-group', { type: 'button', 'data-group': g.id, className: `col-group${hidden.has(g.id) ? ' folded' : ''}`,
    title: hidden.has(g.id) ? `Show ${g.label}` : `Hide ${g.label}`, onclick: () => {
      hidden.has(g.id) ? hidden.delete(g.id) : hidden.add(g.id);
      try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden])); } catch { /* not remembered */ }
      for (const c of g.cols) cols[c].style.visibility = hidden.has(g.id) ? 'collapse' : '';
      const b = toggles.querySelector(`[data-group="${g.id}"]`);
      b.classList.toggle('folded', hidden.has(g.id)); b.firstChild.textContent = hidden.has(g.id) ? '+' : '−'; b.title = hidden.has(g.id) ? `Show ${g.label}` : `Hide ${g.label}`;
    } }, h('b', hidden.has(g.id) ? '+' : '−'), ` ${g.label}`)),
    h('button.col-group.show-all', { type: 'button', onclick: () => { hidden.clear(); try { localStorage.removeItem(HIDDEN_KEY); } catch { /* ignore */ } cols.forEach((c) => { c.style.visibility = ''; }); toggles.querySelectorAll('.col-group[data-group]').forEach((b) => { b.classList.remove('folded'); b.firstChild.textContent = '−'; }); } }, 'Show all'));
  // zoom: the planner shrinks the sheet to see more columns and rows at once (60–150 %, remembered in this browser)
  let zoom = 100;
  try { zoom = Math.min(150, Math.max(60, Number(localStorage.getItem('sheet-zoom')) || 100)); } catch { /* 100 % */ }
  const zoomOut = h('span.zoom-val', { id: 'sheet-zoom-val' }, `${zoom}%`);
  const setZoom = (z) => {
    zoom = Math.min(150, Math.max(60, z));
    table.style.zoom = String(zoom / 100); zoomOut.textContent = `${zoom}%`;
    try { localStorage.setItem('sheet-zoom', String(zoom)); } catch { /* not remembered */ }
  };
  toggles.append(h('span.zoom', h('span.small.muted', 'Zoom '),
    h('button.zoom-btn', { type: 'button', id: 'sheet-zoom-out', title: 'Zoom out (see more)', onclick: () => setZoom(zoom - 10) }, '−'), zoomOut,
    h('button.zoom-btn', { type: 'button', id: 'sheet-zoom-in', title: 'Zoom in', onclick: () => setZoom(zoom + 10) }, '+'),
    h('button.zoom-btn.zoom-reset', { type: 'button', title: 'Back to 100 %', onclick: () => setZoom(100) }, '100%')));
  const HEAD_TIPS = { Received: 'Fabric that covers this line: leftover in stock plus fabric received, given to the earliest shipments first (same rule as the Fabric screen).', 'Fabric QTY': 'Fabric this line needs: SAP consumption × qty ÷ 12 when the SAP BOM is uploaded, otherwise its share of required + excess.' };
  const heads = HEAD.map((t, col) => h('th', { title: HEAD_TIPS[t] ?? '' }, t, ' ', h('button.filter-btn', { type: 'button', 'data-col': col, title: 'Filter this column', className: `filter-btn${f.filters?.has(col) ? ' on' : ''}`,
    onclick: (e) => { e.stopPropagation(); f.onFilter?.(col, e.currentTarget); } }, '▾')));
  const foot = h('tr.sheet-total', h('td'), h('td', 'Total'), h('td'), h('td'), h('td'), ...TOTAL_COLS.slice(0, 3).map((c) => num(c, sheet.totals[c])), ...blanks(6), ...TOTAL_COLS.slice(3).map((c) => totalCell(c, sheet.totals[c])), ...blanks(4));
  const table = h('table.sheet.navgrid', { style: zoom !== 100 ? `zoom:${zoom / 100}` : '' }, h('colgroup', cols), h('thead', h('tr.band', band), h('tr.heads', heads)), ...shownBlocks.map((b) => drawBlock(b, handlers)), h('tfoot', foot));
  box.append(toggles, h('div.table-wrap', table),
    shownBlocks.length ? '' : h('p.muted', 'No rows match the filters.'));
}

/** Replaces one style's block (after a correction). */
export function replaceBlock(box, block, handlers, filters) {
  const old = [...box.querySelectorAll('tbody[data-style]')].find((t) => t.dataset.style === blockKey(block));
  const shown = filterBlock(block, filters);
  if (!old) return;
  if (!shown) { old.remove(); return; }
  const spot = focusSpot(old);
  const fresh = drawBlock(shown, handlers);
  old.replaceWith(fresh);
  if (spot) putFocusBack(fresh, spot);
}

/** Where the cursor is inside a style's rows (row, cell, box) and what has been typed there but not saved yet. */
function focusSpot(tbody) {
  const a = document.activeElement;
  if (!a || !tbody.contains(a)) return null;
  const td = a.closest('td'), tr = td?.parentElement;
  if (!td || !tr) return null;
  const boxes = [...td.querySelectorAll('input, select, button')];
  const isText = a.tagName === 'INPUT' && (a.type === 'text' || a.type === 'search');
  return { row: [...tbody.rows].indexOf(tr), cell: td.cellIndex, box: boxes.indexOf(a), value: a.value, typed: a.dataset.typed === '1',
    sel: isText ? [a.selectionStart, a.selectionEnd] : null };
}

/** After a style is redrawn (a cell was saved while the planner already moved on): the cursor goes back to the same cell of the new rows
 *  and what was typed there is kept, so the next keys land where the planner is (owner, 13 Dec 2026). */
function putFocusBack(tbody, spot) {
  const td = tbody.rows[spot.row]?.cells[spot.cell];
  if (!td) return;
  const target = spot.box >= 0 ? td.querySelectorAll('input, select, button')[spot.box] : td;
  if (!target) return;
  if (target === td && !td.hasAttribute('tabindex')) td.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (spot.typed && target.tagName === 'INPUT' && target.value !== spot.value) {
    target.value = spot.value; target.dataset.typed = '1';           // the typing goes on; leaving the box saves it (see markTyping)
  }
  if (spot.sel && target.tagName === 'INPUT' && target.type === 'text') target.setSelectionRange(...spot.sel);
}

/** Marks a box as typed-in (so a redraw keeps its text) and makes sure leaving a box whose text was put back still saves it. */
export function markTyping(root) {
  root.addEventListener('input', (e) => { if (e.target.matches?.('table.sheet input')) e.target.dataset.typed = '1'; });
  root.addEventListener('change', (e) => { if (e.target.matches?.('table.sheet input')) delete e.target.dataset.typed; }, true);
  root.addEventListener('focusout', (e) => {
    const t = e.target;
    if (!t.matches?.('table.sheet input') || t.dataset.typed !== '1' || !t.isConnected) return;
    // a box whose text was put back after a redraw: the browser does not count that as a change, so it is sent here
    queueMicrotask(() => { if (t.isConnected && t.dataset.typed === '1') t.dispatchEvent(new Event('change', { bubbles: true })); });
  });
}

/** Updates only the totals cells in place (typing in a box keeps its focus). */
export function patchTotals(box, sheet) {
  const put = (tr, totals) => { for (const c of TOTAL_COLS) { const td = tr?.querySelector(`td[data-col="${c}"]`); if (td) { td.textContent = fmt.dec(totals[c]); if (c === 'deliBal') td.className = balClass(totals[c]); } } };
  for (const b of sheet.blocks) put([...box.querySelectorAll('tbody[data-style]')].find((t) => t.dataset.style === blockKey(b))?.querySelector('tr.style-total'), b.total);
  put(box.querySelector('tfoot tr.sheet-total'), sheet.totals);
}
