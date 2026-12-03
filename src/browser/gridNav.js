// gridNav.js — Excel-like keyboard movement between the typed cells of a table (class "navgrid"):
// ↑ ↓ (and Enter / Shift+Enter) go to the cell above / below in the same column, ← → to the neighbour cell in the row (in a text box only when
// the whole text is selected or the cursor is at its edge). Arrow keys never change a number. A ✓ / ✗ mark button is moved onto with the arrows
// and tapped with Space or Enter. Leaving a cell saves it (the box's own change handler). Only inputs of type text / number and button.mark take part.
// Usage: enableGridNav(pageElement) once; add class "navgrid" to each table. Depends on: nothing. Used by: shipmentView, shipments (week sheet).

const FOCUSABLE = 'input[type=text]:not([disabled]), input[type=number]:not([disabled]), input:not([type]):not([disabled]), button.mark:not([disabled])';
const visible = (n) => n.offsetParent !== null;
const isBox = (n) => n.tagName === 'INPUT';

export function enableGridNav(root) {
  root.addEventListener('focusin', (e) => { if (e.target.matches?.(FOCUSABLE) && e.target.closest('table.navgrid') && isBox(e.target)) e.target.select?.(); });
  root.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.matches?.(FOCUSABLE) || !el.closest('table.navgrid') || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key, box = isBox(el);
    const vertical = key === 'ArrowUp' || key === 'ArrowDown' || (box && key === 'Enter');
    const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
    if (!vertical && !horizontal) return;
    let next = null;
    if (vertical) {
      const up = key === 'ArrowUp' || (key === 'Enter' && e.shiftKey);
      const table = el.closest('table'), tr = el.closest('tr'), col = el.closest('td').cellIndex;
      const rows = [...table.querySelectorAll('tr')].filter(visible);
      for (let i = rows.indexOf(tr) + (up ? -1 : 1); i >= 0 && i < rows.length && !next; i += up ? -1 : 1) {
        const c = rows[i].cells[col];
        next = c ? [...c.querySelectorAll(FOCUSABLE)].find(visible) ?? null : null;
      }
    } else {
      if (box && el.type === 'text') {                       // inside a text: move only when selected as a whole or at the edge
        const { selectionStart: s, selectionEnd: en, value } = el;
        const all = s === 0 && en === value.length;
        const edge = key === 'ArrowLeft' ? s === 0 && en === 0 : s === value.length && en === value.length;
        if (!all && !edge) return;
      }
      const cells = [...el.closest('tr').querySelectorAll(FOCUSABLE)].filter(visible);
      next = cells[cells.indexOf(el) + (key === 'ArrowLeft' ? -1 : 1)] ?? null;
    }
    if (box || vertical || horizontal) e.preventDefault();   // arrows must never step a number
    if (!next) { if (box) { el.dispatchEvent(new Event('change', { bubbles: true })); el.select?.(); } return; }   // edge of the table: save and stay
    next.focus();                                           // the cell being left saves itself (blur → change)
    next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  });
}
