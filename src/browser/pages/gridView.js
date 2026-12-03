// gridView.js — draws a forecast table (lib/forecastGrid.js) as an Excel-like grid: sticky header, the first columns and the total row stay in place
// while scrolling, click a cell to select it, arrows / Tab / Enter / Home / End / PageUp / PageDown move, Shift+arrows (or dragging) select a block,
// Ctrl+C copies the block as tab-separated text (pastes into Excel). Typed extra columns are edited in place (double-click, Enter or F2).
// options: onMonth(month) — a month header was clicked; onColumn(extra, 'edit'|'delete') — buttons on an extra column header; onCell(rowIndex, col, value) — a typed cell was changed.
// Depends on: ui.js, lib/gridNav. Used by: pages/forecast.js.
import { h } from '../ui.js';
import { moveSelection, rangeOf, rangeText } from '../../lib/gridNav.js';

const FROZEN_WIDTH = [54, 150];

/** @returns {HTMLElement} the scroll box; `.select(r, c)` selects a cell programmatically (tests) */
export function gridView(table, { onMonth, onColumn, onCell } = {}) {
  const rows = table.body.length + 1; // body rows + the total row
  const cols = table.cols.length;
  const cellAt = (r, c) => (r < table.body.length ? table.body[r].cells[c] : table.total[c]);
  let sel = null;
  let editing = false;
  const tds = [];

  const frozenCls = (c) => (c < table.frozen ? ` frozen f${c}` : '');
  const style = (c) => (c < table.frozen ? { left: `${FROZEN_WIDTH.slice(0, c).reduce((t, w) => t + w, 0)}px`, minWidth: `${FROZEN_WIDTH[c]}px`, maxWidth: `${FROZEN_WIDTH[c]}px` } : undefined);

  // month blocks get alternating tints and a stronger left edge (class mg0 / mg1, mstart on the first column of a block)
  const months = new Map();
  table.cols.forEach((c) => { if (c.group && !months.has(c.group)) months.set(c.group, months.size); });
  const groupClasses = (c) => { const col = table.cols[c]; if (!col?.group) return []; return [`mg${months.get(col.group) % 2}`, ...(table.cols[c - 1]?.group !== col.group ? ['mstart'] : [])]; };

  const headCell = (hc) => {
    const idx = table.cols.findIndex((c) => c.key === hc.key);
    const cls = `${hc.month ? 'month' : ''}${idx >= 0 && idx < table.frozen ? ` frozen f${idx}` : ''}`;
    const content = hc.month ? [hc.label, ' ', h('button.link', { type: 'button', title: hc.open ? 'Hide the days' : 'Show the days', 'data-month': hc.month, onclick: () => onMonth?.(hc.month) }, hc.open ? '[–]' : '[+]')]
      : hc.extra ? [hc.label, ' ', h('button.link', { type: 'button', title: 'Edit column', onclick: () => onColumn?.(table.cols[idx].extra, 'edit') }, '✎'), h('button.link', { type: 'button', title: 'Delete column', onclick: () => onColumn?.(table.cols[idx].extra, 'delete') }, '×')]
        : hc.label;
    const th = h(`th.${(cls.trim() || 'h').split(/\s+/).join('.')}`, { colSpan: hc.colspan, rowSpan: hc.rowspan, style: idx >= 0 ? style(idx) : undefined, 'data-key': hc.key }, content);
    if (hc.month) th.classList.add(...groupClasses(table.cols.findIndex((c) => c.group === hc.month)));
    return th;
  };
  const thead = h('thead', h('tr', table.head[0].map(headCell)), h('tr', table.head[1].map((hc) => {
    const th = h('th.sub', { 'data-key': hc.key }, hc.label);
    th.classList.add(...groupClasses(table.cols.findIndex((c) => c.key === hc.key)));
    return th;
  })));

  const tbody = h('tbody', ...Array.from({ length: rows }, (_, r) => {
    const isTotal = r === table.body.length;
    const rowTds = Array.from({ length: cols }, (_, c) => {
      const cell = cellAt(r, c);
      const col = table.cols[c];
      const td = h(`td.${col.align}${frozenCls(c).replace(/ /g, '.')}${cell.error ? '.err' : ''}${col.extra?.kind === 'text' ? '.typed' : ''}`, { 'data-r': r, 'data-c': c, 'data-col': col.key, title: cell.error ?? undefined, style: style(c) }, cell.text);
      td.classList.add(...groupClasses(c));
      return td;
    });
    tds.push(rowTds);
    return h(`tr${isTotal ? '.total' : ''}`, { 'data-row': isTotal ? 'total' : r }, rowTds);
  }));

  const wrap = h('div.xl-wrap', { tabIndex: 0 }, h('table.xl', thead, tbody));

  // ───────── selection
  function paint() {
    for (const row of tds) for (const td of row) td.classList.remove('sel', 'range');
    if (!sel) return;
    const { r0, r1, c0, c1 } = rangeOf(sel);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) tds[r][c].classList.add('range');
    tds[sel.r][sel.c].classList.add('sel');
  }
  function select(r, c, extend = false) {
    sel = extend && sel ? { ar: sel.ar, ac: sel.ac, r, c } : { ar: r, ac: c, r, c };
    paint();
    tds[sel.r][sel.c].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const textOf = (r, c) => { const v = cellAt(r, c).v; return typeof v === 'number' ? String(v) : cellAt(r, c).text; };

  let dragging = false;
  tbody.addEventListener('mousedown', (e) => {
    const td = e.target.closest('td'); if (!td || editing) return;
    dragging = true; select(Number(td.dataset.r), Number(td.dataset.c), e.shiftKey); wrap.focus({ preventScroll: true });
  });
  tbody.addEventListener('mouseover', (e) => {
    const td = e.target.closest('td'); if (!dragging || !td) return;
    sel = { ar: sel.ar, ac: sel.ac, r: Number(td.dataset.r), c: Number(td.dataset.c) }; paint();
  });
  window.addEventListener('mouseup', () => { dragging = false; });

  // ───────── editing typed extra columns
  function edit(r, c) {
    const col = table.cols[c];
    if (editing || r >= table.body.length || col.extra?.kind !== 'text') return;
    const td = tds[r][c];
    const old = cellAt(r, c).v ?? '';
    editing = true;
    const input = h('input.cell-edit', { type: 'text', value: old });
    td.replaceChildren(input);
    input.focus(); input.select();
    const done = (save) => {
      if (!editing) return;
      editing = false;
      const value = input.value.trim();
      td.textContent = save ? value : old;
      if (save && value !== old) { cellAt(r, c).v = value; cellAt(r, c).text = value; onCell?.(r, col, value); }
      wrap.focus({ preventScroll: true });
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); const next = moveSelection(sel, 'Enter', { shift: e.shiftKey }, { rows, cols }); select(next.r, next.c); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); done(true); const next = moveSelection(sel, 'Tab', { shift: e.shiftKey }, { rows, cols }); select(next.r, next.c); }
    });
    input.addEventListener('blur', () => done(true));
  }
  tbody.addEventListener('dblclick', (e) => { const td = e.target.closest('td'); if (td) edit(Number(td.dataset.r), Number(td.dataset.c)); });

  wrap.addEventListener('keydown', (e) => {
    if (editing) return;
    if (!sel) { if (rows && cols) select(0, 0); return; }
    if (e.key === 'F2') { e.preventDefault(); edit(sel.r, sel.c); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) return; // the copy event does the work
    if (e.key === 'Enter' && table.cols[sel.c].extra?.kind === 'text' && sel.r < table.body.length) { e.preventDefault(); edit(sel.r, sel.c); return; }
    const next = moveSelection(sel, e.key, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }, { rows, cols });
    if (!next) return;
    e.preventDefault();
    sel = next; paint(); tds[sel.r][sel.c].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  wrap.addEventListener('copy', (e) => {
    if (!sel || editing) return;
    const text = rangeText(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => textOf(r, c))), rangeOf(sel));
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
  });

  wrap.select = select;
  wrap.getSel = () => sel;
  return wrap;
}
