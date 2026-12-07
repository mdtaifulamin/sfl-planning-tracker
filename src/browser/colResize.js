// colResize.js — drag a column's right edge in the header to make it wider or narrower (like Excel); double-click the edge to go back
// to the default width. Widths are remembered per table in this browser (localStorage). The table needs table-layout: fixed and a
// <colgroup> with one <col> per column. Depends on: nothing. Used by: pages/preproduction.js.

const read = (key) => { try { return JSON.parse(localStorage.getItem(key) ?? '{}'); } catch { return {}; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* not remembered */ } };

/** saved widths for a table, as an array aligned with `defaults` */
export function savedWidths(key, defaults) {
  const s = read(key);
  return defaults.map((w, i) => (Number(s[i]) >= 30 ? Number(s[i]) : w));
}

/** @param {HTMLTableElement} table @param {{key: string, defaults: number[], min?: number}} o */
export function enableColResize(table, { key, defaults, min = 40 }) {
  const cols = [...table.querySelectorAll('colgroup col')];
  const heads = [...table.querySelectorAll('thead tr:last-child th')];
  const total = () => cols.reduce((t, c) => t + parseFloat(c.style.width || 0), 0);
  heads.forEach((th, i) => {
    if (!cols[i]) return;
    const grip = document.createElement('span');
    grip.className = 'col-grip';
    grip.title = 'Drag to resize · double-click for the default width';
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX, w0 = parseFloat(cols[i].style.width);
      grip.setPointerCapture(e.pointerId);
      document.body.classList.add('col-resizing');
      const move = (ev) => { cols[i].style.width = `${Math.max(min, Math.round(w0 + ev.clientX - x0))}px`; table.style.width = `${total()}px`; };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); document.body.classList.remove('col-resizing');
        const s = read(key); s[i] = parseFloat(cols[i].style.width); write(key, s);
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      cols[i].style.width = `${defaults[i]}px`; table.style.width = `${total()}px`;
      const s = read(key); delete s[i]; write(key, s);
    });
    th.append(grip);
  });
}
