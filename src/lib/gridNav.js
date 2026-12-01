// gridNav.js — Excel-like keyboard movement for a grid: the selection is an anchor (ar, ac) and a focus (r, c); arrows, Tab, Enter, Home/End,
// PageUp/PageDown move the focus, Shift+arrow keeps the anchor (a block), copy gives the block as tab-separated text. Pure functions, no DOM.
// Depends on: nothing. Used by: Forecast tab (pages/gridView.js).

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const PAGE = 10;

/**
 * @param {{ar:number,ac:number,r:number,c:number}} sel @param {string} key KeyboardEvent.key
 * @param {{shift?:boolean, ctrl?:boolean}} mods @param {{rows:number, cols:number}} size
 * @returns {{ar:number,ac:number,r:number,c:number}|null} the new selection, or null when the key does nothing here
 */
export function moveSelection(sel, key, { shift = false, ctrl = false } = {}, { rows, cols }) {
  let { r, c } = sel;
  let extend = false;
  switch (key) {
    case 'ArrowUp': r -= 1; extend = shift; break;
    case 'ArrowDown': r += 1; extend = shift; break;
    case 'ArrowLeft': c -= 1; extend = shift; break;
    case 'ArrowRight': c += 1; extend = shift; break;
    case 'PageUp': r -= PAGE; extend = shift; break;
    case 'PageDown': r += PAGE; extend = shift; break;
    case 'Home': c = 0; if (ctrl) r = 0; extend = shift; break;
    case 'End': c = cols - 1; if (ctrl) r = rows - 1; extend = shift; break;
    case 'Enter': r += shift ? -1 : 1; break;
    case 'Tab':
      if (shift) { c -= 1; if (c < 0) { c = cols - 1; r -= 1; } } else { c += 1; if (c >= cols) { c = 0; r += 1; } }
      if (r < 0 || r >= rows) return { ...sel, ar: sel.r, ac: sel.c };
      break;
    default: return null;
  }
  r = clamp(r, 0, rows - 1); c = clamp(c, 0, cols - 1);
  return extend ? { ar: sel.ar, ac: sel.ac, r, c } : { ar: r, ac: c, r, c };
}

/** @returns {{r0:number,r1:number,c0:number,c1:number}} the selected block */
export const rangeOf = (s) => ({ r0: Math.min(s.ar, s.r), r1: Math.max(s.ar, s.r), c0: Math.min(s.ac, s.c), c1: Math.max(s.ac, s.c) });

/** @param {string[][]} cells @param {{r0:number,r1:number,c0:number,c1:number}} range @returns {string} rows joined by newlines, cells by tabs */
export const rangeText = (cells, { r0, r1, c0, c1 }) => cells.slice(r0, r1 + 1).map((row) => row.slice(c0, c1 + 1).join('\t')).join('\n');
