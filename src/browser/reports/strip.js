// reports/strip.js — the sub-tab strip under a tab's heading: the built-in view first, then the custom reports this person may see, then
// "+ New report" (only for people who can build reports). Each report has a ⋯ menu: Edit, Duplicate, Share, Rename, Move ←/→, Delete, and
// who owns it and who changed it last. Before the database update is run it shows one grey pill "Reports – waiting for database update"
// and nothing else. Scrolls sideways on phones; ←/→ keys move between the tabs (role=tablist).
// Depends on: ui, reports/dialogs, reports/share, lib/customReports/{screen, excel}. Used by: reports/host.js.
import { h } from '../ui.js';
import { askText, confirmBox } from './dialogs.js';
import { openShareDialog } from './share.js';
import { reportsOnTab, canEditReport, canDeleteReport, copyTitle, moveChanges } from '../../lib/customReports/screen.js';
import { TAB_LABELS } from '../../lib/customReports/excel.js';

export const WAITING = 'Reports – waiting for database update';
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/** the save call that keeps everything but the given changes */
export const saveWith = (db, r, changes = {}) => db.saveReport({ id: r.id, tab: r.tab, title: r.title, sort: r.sort, sharedWith: r.sharedWith, recipe: r.recipe, version: r.version, ...changes });

let openMenu = null;
const closeMenu = (focusBack = false) => { if (!openMenu) return; const { el, btn, off } = openMenu; openMenu = null; off(); el.remove(); btn.setAttribute('aria-expanded', 'false'); if (focusBack) btn.focus(); };

/**
 * @param {{tab:string, current:string|null, me:object, db:object, listing:{notReady?:boolean, reports?:object[], error?:Error}, canBuild:boolean, reload:()=>void}} o
 * @returns {HTMLElement|null} the strip, or null when there is nothing to show (no reports and cannot build)
 */
export function drawStrip({ tab, current, me, db, listing, canBuild, reload }) {
  if (listing?.notReady) return h('div.rep-strip.waiting', h('span.rep-wait-pill', { role: 'note' }, WAITING));
  if (listing?.error) return h('div.rep-strip', h('span.rep-wait-pill', { title: listing.error.message }, 'Reports could not be read'));
  const all = listing?.reports ?? [];
  const mine = reportsOnTab(all, tab);
  if (!mine.length && !canBuild) return null;
  const tabs = [];
  const tabLink = (href, text, selected, extra = {}) => {
    const a = h(`a.rep-tab${selected ? '.on' : ''}`, { href, role: 'tab', 'aria-selected': String(!!selected), tabIndex: selected ? 0 : -1, ...extra }, text);
    tabs.push(a);
    return a;
  };
  const nav = h('div.rep-strip', { role: 'tablist', 'aria-label': `${TAB_LABELS[tab] ?? tab} views` });
  nav.append(tabLink(`#/${tab}`, TAB_LABELS[tab] ?? 'Main view', !current, { 'data-builtin': '1' }));
  for (const r of mine) {
    const more = h('button.rep-more', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': `More for ${r.title}`, title: 'More…' }, '⋯');
    more.addEventListener('click', (e) => { e.stopPropagation(); if (openMenu?.btn === more) closeMenu(); else showMenu(more, r); });
    nav.append(h(`span.rep-tabwrap${current === r.id ? '.on' : ''}`, { 'data-id': r.id }, tabLink(`#/${tab}?r=${encodeURIComponent(r.id)}`, r.title, current === r.id, { 'data-id': r.id }), more));
  }
  if (canBuild) nav.append(tabLink(`#/${tab}?r=new`, '+ New report', current === 'new', { 'data-new': '1', className: `rep-tab rep-new${current === 'new' ? ' on' : ''}` }));
  nav.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[j].focus();
  });
  requestAnimationFrame(() => nav.querySelector('.rep-tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));

  function showMenu(btn, r) {
    closeMenu();
    const editable = canEditReport(r, me, canBuild);
    const idx = mine.indexOf(r);
    const item = (cls, text, fn, enabled = true) => (enabled ? h(`button.rep-mi.${cls}`, { type: 'button', role: 'menuitem', tabIndex: -1, onclick: async () => { closeMenu(); await fn(); } }, text) : null);
    const items = [
      item('mi-edit', 'Edit', () => { location.hash = `#/${tab}?r=${encodeURIComponent(r.id)}&edit=1`; }, editable),
      item('mi-dup', 'Duplicate', () => duplicate(r), canBuild),
      item('mi-share', 'Share…', async () => { if (await openShareDialog({ report: r, db })) reload(); }, editable),
      item('mi-rename', 'Rename…', () => rename(r), editable),
      item('mi-left', 'Move ←', () => move(r, -1), editable && idx > 0),
      item('mi-right', 'Move →', () => move(r, 1), editable && idx < mine.length - 1),
      item('mi-delete', 'Delete…', () => remove(r), canDeleteReport(r, me)),
    ].filter(Boolean);
    const el = h('div.rep-menu', { role: 'menu', 'aria-label': r.title }, ...items,
      h('div.rep-menu-info', { role: 'presentation' },
        h('div', `Owner: ${r.ownerName || 'unknown'}`),
        h('div', `Last edit: ${when(r.updatedAt)}${r.updatedByName ? ` by ${r.updatedByName}` : ''}`)));
    document.body.append(el);
    const b = btn.getBoundingClientRect();
    el.style.top = `${b.bottom + 4}px`;
    el.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - el.offsetWidth - 8))}px`;
    btn.setAttribute('aria-expanded', 'true');
    const outside = (e) => { if (!el.contains(e.target) && e.target !== btn) closeMenu(); };
    const keys = (e) => {
      const list = [...el.querySelectorAll('[role=menuitem]')], i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
      else if (e.key === 'Tab') closeMenu();
    };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', keys, true);
    openMenu = { el, btn, off: () => { document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', keys, true); } };
    el.querySelector('[role=menuitem]')?.focus();
  }

  const fail = (e) => confirmBox({ title: 'Could not do that', text: e.message, okText: 'OK' });
  async function duplicate(r) {
    try {
      const copy = await db.saveReport({ tab, title: copyTitle(r.title, mine.map((x) => x.title)), sharedWith: [], recipe: r.recipe, sort: (mine.at(-1)?.sort ?? 0) + 1 });
      location.hash = `#/${tab}?r=${encodeURIComponent(copy.id)}`;
    } catch (e) { await fail(e); }
  }
  async function rename(r) {
    const title = await askText({ title: 'Rename report', label: 'Name', value: r.title,
      check: (v) => (mine.some((x) => x.id !== r.id && x.owner === r.owner && x.title.toLowerCase() === v.toLowerCase()) ? 'There is already a report with this name on this tab.' : null) });
    if (!title || title === r.title) return;
    try { await saveWith(db, r, { title }); reload(); } catch (e) { await fail(e); }
  }
  async function move(r, dir) {
    try {
      for (const c of moveChanges(mine, r.id, dir, (x) => canEditReport(x, me, canBuild))) await saveWith(db, mine.find((x) => x.id === c.id), { sort: c.sort });
      reload();
    } catch (e) { await fail(e); reload(); }
  }
  async function remove(r) {
    if (!await confirmBox({ title: 'Delete report', text: `Delete "${r.title}"? It is gone for everyone it is shared with. The data itself is not touched.`, okText: 'Delete', danger: true })) return;
    try {
      await db.deleteReport(r.id);
      if (current === r.id) location.hash = `#/${tab}`; else reload();
    } catch (e) { await fail(e); }
  }
  return nav;
}
