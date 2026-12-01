// archiveSo.js — "Archive SO": shows whether the SO is ready, lets the admin mark it ready, downloads the Excel
// workbook and the restore file, and (admin only, after both downloads and typing the SO number) deletes it from Supabase.
// Depends on: db, ui, files, soNav, lib/readyToArchive, lib/archiveFile, lib/archiveSheets. Used by: app.js route #/so/:soNo/archive.
import { db } from '../db.js';
import { h } from '../ui.js';
import { workbookBlob, downloadBlob } from '../files.js';
import { soNav } from './soNav.js';
import { readyToArchive } from '../../lib/readyToArchive.js';
import { makeRestoreFile, archiveFileNames } from '../../lib/archiveFile.js';
import { archiveSheets } from '../../lib/archiveSheets.js';

const today = () => new Date().toLocaleDateString('en-CA');

export async function render(el, params, profile) {
  const { soNo } = params;
  const order = await db.getOrder(soNo);
  if (!order) { el.append(h('div.error', `SO ${soNo} not found`)); return; }
  const summary = (await db.listOrders()).find((o) => o.so_no === soNo);
  const status = readyToArchive({ lastIhod: summary.last_ihod, posWithoutPdf: summary.pos_without_pdf, readyManual: summary.ready_manual }, today());
  const admin = !!profile?.is_admin;
  const names = archiveFileNames(soNo, today());
  const done = { xlsx: false, restore: false };

  const rerender = async () => { el.replaceChildren(); await render(el, params, profile); };
  const del = h('button.danger', { id: 'delete-so', disabled: true }, 'Delete from Supabase');
  const confirmBox = h('input', { id: 'confirm-so', placeholder: `type ${soNo}`, autocomplete: 'off' });
  const unlock = () => { del.disabled = !(status.ready && done.xlsx && done.restore && confirmBox.value.trim() === soNo); };
  confirmBox.addEventListener('input', unlock);
  const mark = (name) => h('span.pill.ok', { id: `dl-${name}-done`, hidden: true }, '✓ downloaded');
  const xlsxDone = mark('xlsx'), restoreDone = mark('restore');

  el.append(soNav(soNo, 'archive'), h('h1', 'Archive SO'),
    h('div.card', { id: 'ready-status' },
      h('span', { className: `pill ${status.ready ? 'ok' : 'warn'}` }, status.ready ? 'Ready to archive' : 'Not ready'), ` ${status.reason}`,
      admin ? h('div', h('button', { id: 'mark-ready', onclick: async () => { await db.setReadyManual(soNo, !summary.ready_manual); await rerender(); } },
        summary.ready_manual ? 'Remove the manual "ready" mark' : 'Mark ready (admin)')) : ''),
    h('div.card', h('h3', '1. Download the backup files'),
      h('p.muted.small', 'The workbook is for reading (Excel). The restore file lets the app load this SO back later. Keep both safe on the PC.'),
      h('div.row',
        h('button.primary', { id: 'dl-xlsx', onclick: async () => {
          const sheets = archiveSheets(await db.getOrder(soNo), await db.getChangeLog(soNo));
          downloadBlob(names.xlsx, workbookBlob(sheets)); done.xlsx = true; xlsxDone.hidden = false; unlock();
        } }, `Download ${names.xlsx}`), xlsxDone),
      h('div.row',
        h('button.primary', { id: 'dl-restore', onclick: async () => {
          const text = makeRestoreFile(await db.exportOrderRaw(soNo), { archivedBy: profile?.name ?? '', archivedAt: new Date().toISOString() });
          downloadBlob(names.restore, new Blob([text], { type: 'application/json' })); done.restore = true; restoreDone.hidden = false; unlock();
        } }, `Download ${names.restore}`), restoreDone)),
    admin
      ? h('div.card', h('h3', '2. Delete from Supabase (cannot be undone, except by restoring from the restore file)'),
          h('p.muted.small', status.ready ? 'Unlocks after both files are downloaded and the SO number is typed.' : 'Locked until the SO is ready to archive.'),
          h('div.row', confirmBox, del))
      : h('div.card', h('p.muted', 'Only the admin can delete an SO. You can still download the backup files.')));

  del.addEventListener('click', async () => {
    await db.logArchive({ soNo, buyer: summary.buyer, styles: summary.styles, totalQty: summary.total_qty, fileName: names.xlsx });
    await db.deleteOrder(soNo);
    location.hash = '#/archived';
  });
}
