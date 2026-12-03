// columnFilter.js — Excel-style filter on every column heading of a table: a ▾ in the heading opens a box with a search field,
// (for number columns) from/to boxes and a tick-list of the values in that column. Rows that do not pass are hidden; a style block
// (<tbody>) whose rows are all hidden is hidden too. The rules are in lib/columnFilter.js.
// Usage: const cf = columnFilters({ onChange({shown, total, active}) }); cf.attach(table, 'tbody tr[data-frow]'); cf.apply() after a redraw of rows.
// Depends on: ui.js, lib/columnFilter. Used by: pages/shipments.js (week sheet + risk window).
import { h } from './ui.js';
import { BLANK, distinctValues, isEmptyFilter, isNumeric, rowVisible, toNumber } from '../lib/columnFilter.js';

const MAX_LISTED = 300;

// text of every column of a row, taking colSpan into account (a cell that spans columns repeats nothing: later columns are blank)
function rowTexts(tr) {
  const texts = []; let col = 0;
  for (const td of tr.cells) {
    const field = td.querySelector('input, select');
    const text = td.dataset.f ?? (field ? field.value : td.textContent.trim());
    texts[col] = text;
    col += td.colSpan || 1;
  }
  return texts;
}

let openMenuState = null;   // the one pop-up that is open (any table)
export function closeFilterMenu() { openMenuState?.close(); openMenuState = null; }

/**
 * openFilterMenu({ btn, title, texts, current, onApply }) — the pop-up (search, from/to for numbers, tick-list). `texts` are the values of the
 * column, `current` the filter now in force ({values,min,max}|undefined); onApply(filter|null) is called with the new filter (null = cleared).
 */
export function openFilterMenu({ btn, title, texts, current, onApply }) {
  closeFilterMenu();
  const values = distinctValues(texts);
  const numeric = isNumeric(texts);
  const ticked = new Set(current?.values ?? values.map((v) => v.key));
  const search = h('input.f-search', { type: 'search', placeholder: 'Search…', oninput: () => drawList() });
  const min = numeric ? h('input.f-min', { type: 'text', inputMode: 'decimal', placeholder: 'from', value: current?.min ?? '' }) : null;
  const max = numeric ? h('input.f-max', { type: 'text', inputMode: 'decimal', placeholder: 'to', value: current?.max ?? '' }) : null;
  const list = h('div.f-list');
  const listed = () => { const q = search.value.trim().toLowerCase(); return values.filter((v) => !q || v.key.toLowerCase().includes(q)); };
  function drawList() {
    const vis = listed();
    const allOn = vis.length > 0 && vis.every((v) => ticked.has(v.key));
    list.replaceChildren(
      h('label.f-all', h('input', { type: 'checkbox', checked: allOn, onchange: (e) => { for (const v of vis) (e.target.checked ? ticked.add(v.key) : ticked.delete(v.key)); drawList(); } }), ' (Select all)'),
      ...vis.slice(0, MAX_LISTED).map((v) => h('label', h('input', { type: 'checkbox', 'data-key': v.key, checked: ticked.has(v.key),
        onchange: (e) => { e.target.checked ? ticked.add(v.key) : ticked.delete(v.key); drawList(); } }), ` ${v.key} `, h('span.muted.small', `(${v.count})`))),
      vis.length > MAX_LISTED ? h('p.muted.small', `Showing the first ${MAX_LISTED} of ${vis.length} — use the search box.`) : '');
  }
  const num = (box) => (box && box.value.trim() !== '' ? toNumber(box.value) : null);
  const finish = (f) => { closeFilterMenu(); onApply(isEmptyFilter(f) ? null : f); };
  const menu = h('div.f-menu', { role: 'dialog' },
    h('div.f-title', title),
    search, numeric ? h('div.f-range', min, ' – ', max) : '', list,
    h('div.f-actions',
      h('button.primary.f-apply', { type: 'button', onclick: () => finish({ values: ticked.size === values.length ? null : new Set(ticked), min: num(min), max: num(max) }) }, 'Apply'),
      h('button.f-clear', { type: 'button', onclick: () => finish(null) }, 'Clear'),
      h('button.f-cancel', { type: 'button', onclick: closeFilterMenu }, 'Cancel')));
  const outside = (e) => { if (!menu.contains(e.target) && !e.target.closest?.('.filter-btn')) closeFilterMenu(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeFilterMenu(); } };
  openMenuState = { close: () => { menu.remove(); document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', onKey, true); } };
  drawList();
  (btn.closest('dialog') ?? document.body).append(menu);
  const r = btn.getBoundingClientRect(), w = Math.min(280, window.innerWidth - 16);
  menu.style.width = `${w}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
  menu.style.top = `${Math.min(r.bottom + 2, Math.max(8, window.innerHeight - 380))}px`;
  document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', onKey, true);
  search.focus();
}

export function columnFilters({ onChange } = {}) {
  const filters = new Map();          // column index → filter
  let table = null, selector = '';

  const rows = () => (table ? [...table.querySelectorAll(selector)] : []);

  function apply() {
    if (!table) return;
    const all = rows();
    let shown = 0;
    for (const tr of all) {
      const ok = rowVisible(rowTexts(tr), filters);
      tr.classList.toggle('f-hidden', !ok);
      const extra = tr.nextElementSibling;                                  // an open "Correct" form belongs to the row above it
      if (extra?.classList.contains('correct-form-row')) extra.classList.toggle('f-hidden', !ok);
      if (ok) shown++;
    }
    for (const tb of table.tBodies) {
      const own = all.filter((tr) => tr.parentElement === tb);
      tb.classList.toggle('f-hidden', own.length > 0 && own.every((tr) => tr.classList.contains('f-hidden')));
    }
    table.querySelectorAll('thead .filter-btn').forEach((b) => b.classList.toggle('on', !isEmptyFilter(filters.get(Number(b.dataset.col)))));
    onChange?.({ shown, total: all.length, active: [...filters.values()].some((f) => !isEmptyFilter(f)) });
  }

  function openMenu(btn, col) {
    openFilterMenu({ btn, title: btn.closest('th').firstChild?.textContent?.trim() ?? '', texts: rows().map((tr) => rowTexts(tr)[col]), current: filters.get(col),
      onApply: (f) => { if (!f) filters.delete(col); else filters.set(col, f); apply(); } });
  }

  return {
    // attach(table, rowSelector): puts a ▾ in each heading of the table's last header row and re-applies the saved filters to the (new) rows
    attach(t, rowSelector) {
      closeFilterMenu(); table = t; selector = rowSelector;
      if (!t) return;
      const head = t.tHead.rows[t.tHead.rows.length - 1];
      [...head.cells].forEach((th, col) => th.append(' ', h('button.filter-btn', { type: 'button', 'data-col': col, title: 'Filter this column', onclick: (e) => { e.stopPropagation(); openMenu(e.currentTarget, col); } }, '▾')));
      apply();
    },
    apply,
    clear() { filters.clear(); apply(); },
  };
}
