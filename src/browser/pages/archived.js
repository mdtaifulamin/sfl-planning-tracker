// archived.js — the Archived log (which SOs were archived, when, by whom, to which file) and, for the admin,
// "Restore SO" from a restore file. Depends on: db, ui, lib/archiveFile. Used by: app.js route #/archived.
import { db } from '../db.js';
import { h, fmt, helpNote } from '../ui.js';
import { parseRestoreFile } from '../../lib/archiveFile.js';

export async function render(el, params, profile) {
  const result = h('div', { id: 'restore-result' });
  const logBox = h('div.table-wrap');
  const drawLog = async () => {
    const rows = await db.listArchived();
    logBox.replaceChildren(rows.length
      ? h('table', { id: 'archived-log' }, h('thead', h('tr', ['SO', 'Buyer', 'Styles', 'Total qty', 'File', 'Archived by', 'Archived on', 'Restored'].map((t) => h('th', t)))),
        h('tbody', rows.map((r) => h('tr', h('td', r.so_no), h('td', r.buyer ?? ''), h('td', r.styles ?? ''), h('td.num', fmt.qty(r.total_qty)), h('td', r.file_name ?? ''),
          h('td', r.archived_by_name ?? ''), h('td', fmt.date(String(r.archived_at).slice(0, 10))), h('td', r.restored_at ? `restored ${fmt.date(String(r.restored_at).slice(0, 10))}` : '')))))
      : h('p.muted', { id: 'archived-log' }, 'Nothing archived yet.'));
  };
  el.append(h('h1', 'Archived SOs'), helpNote('SOs that were saved to a PC and deleted from the shared database. The files are on the PC of whoever archived them.'), logBox);
  if (profile?.is_admin) {
    const file = h('input', { id: 'restore-file', type: 'file', accept: '.json,application/json', onchange: async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const parsed = parseRestoreFile(await f.text());
        await db.restoreOrderRaw(parsed);
        await db.markRestored(parsed.soNo);
        result.replaceChildren(h('div.notice.ok', `SO ${parsed.soNo} is back. `, h('a', { href: `#/so/${encodeURIComponent(parsed.soNo)}/fabric` }, 'Open it')));
        await drawLog();
      } catch (err) { result.replaceChildren(h('div.error', err.message ?? String(err))); }
      file.value = '';
    } });
    el.append(h('div.card', h('h3', 'Restore an SO (admin)'), h('p.muted.small', 'Choose a "…restore.json" file saved when the SO was archived.'), file, result));
  }
  await drawLog();
}
