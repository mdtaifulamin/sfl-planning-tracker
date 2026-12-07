// dialogDrag.js — every pop-up window (Risks, Missing POs, New in buyer file, Changes, Routine task, Import…) can be moved with the mouse:
// drag its blue title bar. Double-click the title bar to put it back in the middle. It opens in the middle again next time.
// Kept inside the screen so the title bar can always be grabbed. Depends on: nothing. Used by: app.js (startDialogDrag once).

const BAR = 'dialog .risk-head';

export function startDialogDrag() {
  document.addEventListener('pointerdown', (e) => {
    const bar = e.target.closest?.(BAR);
    if (!bar || e.button !== 0 || e.target.closest('button, a, input, select, textarea, label')) return;
    const dlg = bar.closest('dialog');
    if (!dlg?.open) return;
    e.preventDefault();
    const [x0, y0] = (dlg.dataset.move ?? '0,0').split(',').map(Number);
    const sx = e.clientX, sy = e.clientY;
    const r = dlg.getBoundingClientRect();
    bar.setPointerCapture(e.pointerId);
    document.body.classList.add('dialog-moving');
    const move = (ev) => {
      // keep at least 120px of the window and the whole title bar on screen
      const dx = Math.min(Math.max(ev.clientX - sx, -r.left - r.width + 120), innerWidth - r.left - 120);
      const dy = Math.min(Math.max(ev.clientY - sy, -r.top), innerHeight - r.top - 48);
      const x = x0 + dx, y = y0 + dy;
      dlg.style.translate = `${x}px ${y}px`;
      dlg.dataset.move = `${x},${y}`;
    };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); document.body.classList.remove('dialog-moving'); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
  });
  document.addEventListener('dblclick', (e) => {
    const bar = e.target.closest?.(BAR);
    if (!bar || e.target.closest('button, a, input, select, textarea')) return;
    const dlg = bar.closest('dialog');
    dlg.style.translate = ''; delete dlg.dataset.move;
  });
  // opened again: back in the middle
  document.addEventListener('close', (e) => { if (e.target.tagName === 'DIALOG') { e.target.style.translate = ''; delete e.target.dataset.move; } }, true);
}
