// reports/host.js — puts custom reports into the host tabs (Today, Orders, Pre-production, Fabric received, Store stock, Shipments file,
// Forecast, Daily shipped, Daily uploads). #/<tab> draws the tab's own page with the sub-tab strip under its heading; #/<tab>?r=<id> shows a
// report; #/<tab>?r=<id>&edit=1 and #/<tab>?r=new open the builder. A report that is not shared with this person (or was deleted) is refused.
// Depends on: db, ui, reports/{strip, viewer, builder}, lib/customReports/{screen, excel, storeRules}. Used by: app.js (route).
import { db } from '../db.js';
import { h } from '../ui.js';
import { drawStrip } from './strip.js';
import { renderReportView } from './viewer.js';
import { canEditReport } from '../../lib/customReports/screen.js';
import { TAB_LABELS } from '../../lib/customReports/excel.js';
import { REPORT_TABS } from '../../lib/customReports/storeRules.js';

export { REPORT_TABS };
export const REFUSED = 'You cannot open this report: it is not shared with you, or it was deleted.';

/** the report part of the address: { r, edit } from "#/shipments?r=abc&edit=1" */
export function reportParams(hash = location.hash) {
  const q = new URLSearchParams(hash.split('?')[1] ?? '');
  return { r: q.get('r'), edit: q.get('edit') === '1' };
}

/** draw the whole route again (same as following a link) */
const redraw = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

/**
 * @param {string} tab host tab key @param {{render:Function}} page the tab's own page module
 * @param {HTMLElement} el @param {object} params @param {object} me the profile
 */
export async function renderHost(tab, page, el, params, me) {
  const { r, edit } = reportParams();
  const slot = h('div.rep-strip-slot', { hidden: true });
  let listing = null, canBuild = false;
  const ready = Promise.all([
    db.listReports ? db.listReports().catch((error) => ({ error })) : Promise.resolve({ notReady: true }),
    db.canBuildReports ? db.canBuildReports().catch(() => false) : Promise.resolve(false),
  ]).then(([l, c]) => { listing = l; canBuild = !!c && !l?.notReady; });
  const paint = async (fresh = false) => {
    if (fresh) { listing = await db.listReports().catch((error) => ({ error })); }
    const strip = drawStrip({ tab, current: reportParams().r, me, db, listing, canBuild, reload: redraw });
    slot.replaceChildren(...(strip ? [strip] : []));
    slot.hidden = !strip;
  };

  if (!r) {
    // the tab's own page; the strip goes right under its heading
    const place = () => {
      let top = el.querySelector('h1');
      while (top && top.parentElement !== el) top = top.parentElement;
      if (top) { if (top.nextElementSibling !== slot) top.after(slot); } else if (!el.contains(slot)) el.prepend(slot);
    };
    ready.then(() => paint()).catch(() => {});
    const drawn = page.render(el, params, me);
    place();
    await drawn;
    place();
    return;
  }

  const body = h('div.rep-body');
  el.append(h('h1.rep-host-title', TAB_LABELS[tab] ?? tab), slot, body);
  await ready;
  await paint();
  if (listing?.notReady) {
    body.append(h('div.notice.warn', 'Custom reports need a database update before they can be used. Ask the admin to run supabase/updates/2026-12-22-custom-reports.sql.'));
    return;
  }
  if (listing?.error) { body.append(h('div.notice.bad', `Reports could not be read: ${listing.error.message}`)); return; }
  const back = h('a', { href: `#/${tab}` }, `Back to ${TAB_LABELS[tab] ?? tab}`);
  if (r === 'new') {
    if (!canBuild) { body.append(h('div.notice.bad.rep-refused', 'Ask an admin to tick "Can build reports" for you in Settings › Users.'), back); return; }
    const { renderBuilder } = await import('./builder.js');
    await renderBuilder(body, { tab, report: null, db, me, reports: listing.reports, onSaved: () => paint(true) });
    return;
  }
  const report = (listing.reports ?? []).find((x) => x.id === r);
  if (!report) { body.append(h('div.notice.bad.rep-refused', { role: 'alert' }, REFUSED), h('p', back)); return; }
  if (report.tab !== tab) { location.replace(`#/${report.tab}?r=${encodeURIComponent(report.id)}${edit ? '&edit=1' : ''}`); return; }
  const canEdit = canEditReport(report, me, canBuild);
  if (edit && canEdit) {
    const { renderBuilder } = await import('./builder.js');
    await renderBuilder(body, { tab, report, db, me, reports: listing.reports, onSaved: () => paint(true) });
    return;
  }
  await renderReportView(body, { report, db, me, canEdit, onEdit: () => { location.hash = `#/${tab}?r=${encodeURIComponent(report.id)}&edit=1`; } });
}
