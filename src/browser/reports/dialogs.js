// reports/dialogs.js — the small pop-up windows of the report screens, in the app's usual pop-up look (blue title bar, movable): a window with
// any content, "type a name" (Rename), and "are you sure?" (Delete). Esc or ✕ closes; focus goes back to where it was.
// Depends on: ui. Used by: reports/strip.js, reports/drill.js, reports/builder.js.
import { h } from '../ui.js';

/**
 * Opens a modal window. @param {{title:string, body:Node|Node[], actions?:Node[], cls?:string, onClose?:()=>void}} o
 * @returns {{dlg:HTMLDialogElement, close:()=>void}}
 */
export function openDialog({ title, body, actions = [], cls = '', onClose }) {
  const back = document.activeElement;
  const close = () => { if (dlg.open) dlg.close(); };
  const titleId = `rep-dlg-${Math.random().toString(36).slice(2, 8)}`;
  const dlg = h(`dialog.risk-dialog.rep-dialog${cls ? `.${cls}` : ''}`, { 'aria-labelledby': titleId },
    h('div.risk-head', h('h2', { id: titleId }, title), h('button.rep-x', { type: 'button', 'aria-label': 'Close', onclick: close }, '✕')),
    h('div.risk-body', body, actions.length ? h('div.rep-dlg-actions', actions) : null));
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); back?.focus?.(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });   // click on the dark backdrop
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, close };
}

/** asks for a text (e.g. a new name); resolves with the trimmed text, or null when cancelled */
export function askText({ title, label, value = '', max = 40, okText = 'Save', check }) {
  return new Promise((resolve) => {
    let done = false;
    const err = h('div.rep-dlg-err', { role: 'alert' });
    const input = h('input.rep-dlg-input', { type: 'text', value, maxLength: max, 'aria-label': label });
    const ok = () => {
      const v = input.value.trim().replace(/\s+/g, ' ');
      const bad = !v ? 'Type a name.' : check?.(v);
      if (bad) { err.textContent = bad; input.focus(); return; }
      done = true; resolve(v); d.close();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    const d = openDialog({ title, cls: 'rep-ask', body: [h('label.rep-dlg-label', label, input), err],
      actions: [h('button.primary.rep-ok', { type: 'button', onclick: ok }, okText), h('button', { type: 'button', onclick: () => d.close() }, 'Cancel')],
      onClose: () => { if (!done) resolve(null); } });
    input.focus(); input.select();
  });
}

/** "are you sure?"; resolves true / false */
export function confirmBox({ title, text, okText = 'OK', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const d = openDialog({ title, cls: 'rep-ask', body: h('p', text),
      actions: [h(`button.rep-ok${danger ? '.danger' : '.primary'}`, { type: 'button', onclick: () => { done = true; resolve(true); d.close(); } }, okText),
        h('button.rep-cancel', { type: 'button', onclick: () => d.close() }, 'Cancel')],
      onClose: () => { if (!done) resolve(false); } });
    d.dlg.querySelector('.rep-cancel').focus();
  });
}
