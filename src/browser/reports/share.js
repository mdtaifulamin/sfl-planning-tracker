// reports/share.js — who else may open a report: a name picker with chips. The owner and the admins always see it (locked chips); type a
// name, pick it from the list (or press Enter), remove a person with ✕. At most 50 people. Also the "Share" window of the strip's ⋯ menu.
// Depends on: ui, reports/dialogs. Used by: reports/builder.js (Share section), reports/strip.js (⋯ › Share).
import { h } from '../ui.js';
import { openDialog } from './dialogs.js';

export const MAX_SHARED = 50;

/**
 * @param {{users:{id,name}[], ownerId:string|null, ownerName?:string, picked:string[], onChange:(ids:string[])=>void, disabled?:boolean}} o
 * @returns {HTMLElement} the picker (call .value() for the picked ids)
 */
export function sharePicker({ users, ownerId, ownerName, picked, onChange, disabled = false }) {
  let ids = [...new Set(picked ?? [])].filter((id) => id !== ownerId);
  const name = (id) => users.find((u) => u.id === id)?.name ?? 'someone who left';
  const chips = h('ul.rep-share-chips', { 'aria-label': 'Shared with' });
  const listId = `rep-share-list-${Math.random().toString(36).slice(2, 7)}`;
  const input = h('input.rep-share-input', { type: 'text', placeholder: 'Type a name…', disabled, role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': listId, 'aria-expanded': 'false', 'aria-label': 'Add a person' });
  const list = h('ul.rep-share-list', { id: listId, role: 'listbox', hidden: true });
  const say = h('div.rep-share-note.muted.small', { 'aria-live': 'polite' });
  const add = (id) => {
    if (!id || ids.includes(id) || id === ownerId) return;
    if (ids.length >= MAX_SHARED) { say.textContent = `A report can be shared with at most ${MAX_SHARED} people.`; return; }
    ids.push(id); input.value = ''; drawList(); drawChips(); onChange?.([...ids]); input.focus();
  };
  const remove = (id) => { ids = ids.filter((x) => x !== id); drawChips(); onChange?.([...ids]); input.focus(); };
  const matches = () => {
    const q = input.value.trim().toLowerCase();
    return users.filter((u) => u.id !== ownerId && !ids.includes(u.id) && (!q || String(u.name).toLowerCase().includes(q))).slice(0, 8);
  };
  function drawList() {
    const m = input.value.trim() || document.activeElement === input ? matches() : [];
    list.replaceChildren(...m.map((u) => h('li', { role: 'option', tabIndex: -1, 'data-id': u.id, onmousedown: (e) => { e.preventDefault(); add(u.id); } }, u.name)));
    list.hidden = !m.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
  }
  function drawChips() {
    chips.replaceChildren(
      h('li.rep-chip.locked', { title: 'The owner always sees the report' }, `🔒 ${ownerName || name(ownerId) || 'Owner'} (owner)`),
      h('li.rep-chip.locked', { title: 'Admins always see every report' }, '🔒 Admins'),
      ...ids.map((id) => h('li.rep-chip', { 'data-id': id }, name(id),
        disabled ? '' : h('button.rep-chip-x', { type: 'button', 'aria-label': `Stop sharing with ${name(id)}`, onclick: () => remove(id) }, '✕'))));
    say.textContent = ids.length ? `Shared with ${ids.length} ${ids.length === 1 ? 'person' : 'people'}.` : 'Only you and the admins see it.';
  }
  input.addEventListener('input', drawList);
  input.addEventListener('focus', drawList);
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 120));
  input.addEventListener('keydown', (e) => {
    const opts = [...list.querySelectorAll('li')];
    if (e.key === 'Enter') { e.preventDefault(); const m = matches(); if (m.length) add(m[0].id); }
    else if (e.key === 'ArrowDown' && opts.length) { e.preventDefault(); opts[0].focus(); }
    else if (e.key === 'Backspace' && !input.value && ids.length) remove(ids[ids.length - 1]);
  });
  list.addEventListener('keydown', (e) => {
    const opts = [...list.querySelectorAll('li')], i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(opts.length - 1, i + 1)]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) input.focus(); else opts[i - 1].focus(); }
    if (e.key === 'Enter') { e.preventDefault(); add(document.activeElement?.dataset.id); }
  });
  drawChips();
  const el = h('div.rep-share', chips, h('div.rep-share-add', input, list), say);
  el.value = () => [...ids];
  return el;
}

/** the ⋯ › Share window: pick people and save; resolves with the saved report or null */
export async function openShareDialog({ report, db, onSaved }) {
  const users = await db.listUsersForSharing().catch(() => []);
  let ids = [...(report.sharedWith ?? [])];
  const err = h('div.rep-dlg-err', { role: 'alert' });
  const picker = sharePicker({ users, ownerId: report.owner, ownerName: report.ownerName, picked: ids, onChange: (x) => { ids = x; } });
  return new Promise((resolve) => {
    let done = false;
    const save = async () => {
      try {
        const saved = await db.saveReport({ id: report.id, tab: report.tab, title: report.title, sort: report.sort, sharedWith: ids, recipe: report.recipe, version: report.version });
        done = true; resolve(saved); d.close(); onSaved?.(saved);
      } catch (e) { err.textContent = e.message; }
    };
    const d = openDialog({ title: `Share "${report.title}"`, cls: 'rep-share-dlg', body: [picker, err],
      actions: [h('button.primary.rep-ok', { type: 'button', onclick: save }, 'Save sharing'), h('button', { type: 'button', onclick: () => d.close() }, 'Cancel')],
      onClose: () => { if (!done) resolve(null); } });
    picker.querySelector('input')?.focus();
  });
}
