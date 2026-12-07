// tableResize.js — every table in the app gets Excel-like column resizing: drag the right edge of a column heading; double-click it to go
// back to the width the page gave it. Widths are remembered in this browser per screen + table + column (localStorage), and put back
// whenever the table is drawn again. A table is switched to fixed column widths only when a width is set for it, so untouched tables
// look exactly as before. Columns with a fixed width in the stylesheet (e.g. the frozen SO / Style of the Shipments file) and tables
// with class "no-resize" are left alone. Depends on: lib/headerGrid. Used by: app.js (startTableResize once).
import { headerGrid } from '../lib/headerGrid.js';

const STORE = 'col-widths-v1';
const read = () => { try { return JSON.parse(localStorage.getItem(STORE) ?? '{}'); } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* not remembered */ } };
const route = () => (location.hash.split('?')[0] || '#/').replace(/\/\d{5,}(?=\/|$)/g, '/*');   // SO numbers do not matter

function keyOf(table, columns) {
  const name = table.id || [...table.classList].filter((c) => !['navgrid', 'navgrid-all', 'cols-fixed'].includes(c)).sort().join('.') || 'table';
  return `${route()}|${name}|${columns}`;
}

function headCells(table) {
  const rows = [...(table.tHead?.rows ?? [])];
  return { rows, grid: headerGrid(rows.map((r) => [...r.cells].map((c) => ({ colSpan: c.colSpan, rowSpan: c.rowSpan })))) };
}

function colsOf(table, columns) {
  let cg = table.querySelector(':scope > colgroup');
  if (!cg || cg.children.length !== columns || [...cg.children].some((c) => c.span > 1)) {
    cg?.remove();
    cg = document.createElement('colgroup');
    for (let i = 0; i < columns; i++) cg.append(document.createElement('col'));
    table.prepend(cg);
  }
  return [...cg.children];
}

/** fixed layout with every column at its current width (or a saved one) */
function freeze(table, owners, cols, saved = {}) {
  if (table.classList.contains('cols-fixed')) return;
  const widths = owners.map((cell, i) => saved[i] ?? (cell ? cell.offsetWidth : (cols[i].offsetWidth || 60)));
  table.dataset.defaultWidths = JSON.stringify(owners.map((cell, i) => (cell ? cell.offsetWidth : cols[i].offsetWidth || 60)));
  cols.forEach((c, i) => { c.style.width = `${widths[i]}px`; });
  table.style.tableLayout = 'fixed';
  table.style.width = `${widths.reduce((a, b) => a + b, 0)}px`;
  table.style.minWidth = '0';
  table.classList.add('cols-fixed');
}
const sumCols = (cols) => cols.reduce((t, c) => t + parseFloat(c.style.width || 0), 0);

function attach(table) {
  if (table.dataset.resize || table.classList.contains('no-resize') || !table.tHead || table.offsetParent === null) return;
  table.dataset.resize = '1';
  const { rows, grid } = headCells(table);
  if (grid.columns < 2) return;
  const owners = grid.owner.map((o) => (o ? rows[o[0]].cells[o[1]] : null));
  const key = keyOf(table, grid.columns);
  const cols = colsOf(table, grid.columns);
  const saved = read()[key];
  if (saved && Object.keys(saved).length) freeze(table, owners, cols, saved);
  owners.forEach((th, i) => {
    if (!th || th.querySelector(':scope > .col-grip')) return;
    const cs = getComputedStyle(th);
    if (cs.maxWidth !== 'none') return;                         // width fixed by the stylesheet (frozen columns)
    if (cs.position === 'static') th.style.position = 'relative';
    const grip = document.createElement('span');
    grip.className = 'col-grip';
    grip.title = 'Drag to resize · double-click for the default width';
    grip.addEventListener('click', (e) => e.stopPropagation());   // headers that sort or filter on click are not triggered
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      freeze(table, owners, cols);
      const zoom = parseFloat(getComputedStyle(table).zoom) || 1;
      const x0 = e.clientX, w0 = parseFloat(cols[i].style.width);
      grip.setPointerCapture(e.pointerId);
      document.body.classList.add('col-resizing');
      const move = (ev) => { cols[i].style.width = `${Math.max(36, Math.round(w0 + (ev.clientX - x0) / zoom))}px`; table.style.width = `${sumCols(cols)}px`; };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); document.body.classList.remove('col-resizing');
        const all = read(); all[key] = { ...(all[key] ?? {}), [i]: parseFloat(cols[i].style.width) }; write(all);
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('dblclick', (e) => {
      e.stopPropagation(); e.preventDefault();
      const all = read(); if (all[key]) { delete all[key][i]; if (!Object.keys(all[key]).length) delete all[key]; write(all); }
      const def = JSON.parse(table.dataset.defaultWidths ?? '[]')[i];
      if (def) { cols[i].style.width = `${def}px`; table.style.width = `${sumCols(cols)}px`; }
    });
    th.append(grip);
  });
}

let queued = false;
const scan = () => { queued = false; document.querySelectorAll('main table:not([data-resize]), dialog table:not([data-resize])').forEach(attach); };

/** once, at start: watch the page and give every table its grips (and remembered widths) as it appears */
export function startTableResize() {
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('toggle', () => requestAnimationFrame(scan), true);     // tables inside <details> that just opened
  scan();
}
