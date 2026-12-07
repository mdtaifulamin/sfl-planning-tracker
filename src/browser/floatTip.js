// floatTip.js — hover boxes that are never cut off by a table's scroll area: hovering (or focusing) a cell with a `.float-src` child
// shows a copy of that child in one box on top of the page, below the cell, or above it when there is no room. Started once in app.js.
// Used by: the Destination hover (Shipments sheet) and the colour hover (Production). Depends on: nothing.

export function startFloatTip() {
  const tip = document.createElement('div');
  tip.className = 'float-tip'; tip.hidden = true;
  document.body.append(tip);
  let owner = null;
  const show = (cell) => {
    const src = cell.querySelector(':scope > .float-src');
    if (!src) return;
    owner = cell;
    tip.replaceChildren(...[...src.childNodes].map((n) => n.cloneNode(true)));
    tip.hidden = false;
    const r = cell.getBoundingClientRect(), t = tip.getBoundingClientRect();
    const below = r.bottom + 4 + t.height <= window.innerHeight;
    tip.style.top = `${Math.max(4, below ? r.bottom + 4 : r.top - 4 - t.height)}px`;
    tip.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - t.width - 8))}px`;
  };
  const hide = () => { owner = null; tip.hidden = true; };
  const cellOf = (e) => e.target.closest?.('.float-cell');
  document.addEventListener('mouseover', (e) => { const c = cellOf(e); if (c && c !== owner) show(c); else if (!c && owner) hide(); });
  document.addEventListener('focusin', (e) => { const c = cellOf(e); if (c) show(c); });
  document.addEventListener('focusout', (e) => { if (cellOf(e) === owner) hide(); });
  // scrolling: follow the cell while it is still under the mouse (or focused), else close
  window.addEventListener('scroll', () => { if (!owner) return; if (owner.matches(':hover, :focus-within') && owner.isConnected) show(owner); else hide(); }, true);
}
