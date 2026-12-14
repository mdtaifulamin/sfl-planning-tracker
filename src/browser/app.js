// app.js — starts the app: draws the top bar, sends each #/address to its page, and keeps
// signed-out users on the login page. Each page is a separate module with render(el, params).
// Host tabs (storeRules.REPORT_TABS) are drawn through reports/host.js, which adds the custom report strip and report addresses.
// Tab access (lib/tabGroups.js): the top bar shows only the tabs a person may see, an address of a hidden tab shows "You do not have access to this section",
// a View-level tab is locked read-only (viewOnly.js), and sign-in lands on the first tab they may see.
// Depends on: db.js, ui.js, pages/*, reports/host.js, lib/tabGroups, viewOnly.js. Used by: index.html.
import { db } from './db.js';
import { h, clear, loadingView } from './ui.js';
import { startDateFormat } from './dateFormat.js';
import { newSoLayout } from './layout.js';
import { startTableResize } from './tableResize.js';
import { startDialogDrag } from './dialogDrag.js';
import { startFloatTip } from './floatTip.js';
import { REPORT_TABS as HOST_TABS } from '../lib/customReports/storeRules.js';
import { tabLevel, tabOfHash, landingHash, hasCustomAccess, hasNoTabs, groupOf, groupLabel } from '../lib/tabGroups.js';
import { startViewOnly, stopViewOnly } from './viewOnly.js';

const routes = [
  ['#/login', () => import('./pages/login.js')],
  ['#/orders', () => import('./pages/orders.js')],
  ['#/upload', () => import('./pages/upload.js')],
  ['#/import', () => import('./pages/importWizard.js')],
  ['#/daily', () => import('./pages/dailyUploads.js')],
  ['#/shipments', () => import('./pages/shipments.js')],
  ['#/forecast', () => import('./pages/forecast.js')],
  ['#/shipped', () => import('./pages/shipped.js')],
  ['#/so/:soNo/overview', () => import('./pages/soOverview.js')],
  ['#/so/:soNo/po', () => import('./pages/poReview.js')],
  ['#/so/:soNo/edit', () => import('./pages/editData.js')],
  ['#/so/:soNo/colors', () => import('./pages/colorMatch.js')],
  ['#/so/:soNo/fabric', () => import('./pages/fabricView.js')],
  ['#/so/:soNo/shipment', () => import('./pages/shipmentView.js')],
  ['#/so/:soNo/update', () => import('./pages/updateSo.js')],
  ['#/so/:soNo/archive', () => import('./pages/archiveSo.js')],
  ['#/archived', () => import('./pages/archived.js')],
  ['#/today', () => import('./pages/today.js')],
  ['#/received', () => import('./pages/received.js')],
  ['#/store', () => import('./pages/store.js')],
  ['#/routine', () => import('./pages/routine.js')],
  ['#/preproduction', () => import('./pages/preproduction.js')],
  ['#/settings', () => import('./pages/settings.js')],
];

function match(hash) {
  const [path] = hash.split('?');
  for (const [pattern, load] of routes) {
    const names = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; })}$`);
    const m = re.exec(path);
    if (m) return { load, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

async function drawHeader(profile) {
  const top = clear(document.getElementById('top'));
  const setH = () => document.documentElement.style.setProperty('--top-h', `${top.offsetHeight}px`);
  if (!top.dataset.sized) { top.dataset.sized = '1'; window.addEventListener('resize', () => { setH(); top.centreNav?.(); }); }
  // new SO layout: inside an SO the Orders tab stays lit, so you can see where you are
  const here0 = (location.hash.split('?')[0].split('/')[1] ?? '');   // a report address (#/shipments?r=…) keeps its tab lit
  // Import SO has no tab of its own (owner, 7 Dec 2026): it opens from Orders (+ Import SO) and Upload, so Orders stays lit
  const here = (here0 === 'so' && newSoLayout()) || here0 === 'import' ? 'orders' : here0;
  const link = (href, text) => h('a', { href, className: here === href.split('/')[1] ? 'active' : '' }, text);
  top.append(h('span.brand', h('span.logo', 'SF'), h('span.brand-text', h('b', 'Planning Tracker'), h('small', 'Square Fashions'))));
  if (profile) {
    const tabs = [['today', 'Today'], ['routine', 'Routine'], ['orders', 'Orders'], ['preproduction', 'Pre-production'], ['upload', 'Upload'], ['daily', 'Daily uploads'], ['received', 'Fabric received'], ['store', 'Store stock'], ['shipments', 'Shipments file'], ['forecast', 'Forecast'], ['shipped', 'Daily shipped'], ['archived', 'Archived'], ['settings', 'Settings']];
    const nav = h('nav', ...tabs.filter(([t]) => tabLevel(profile, t) !== 'none').map(([t, text]) => link(`#/${t}`, text)));   // only the tabs this person may see
    top.append(nav);
    // keep the current tab in view when the tray has to scroll sideways (narrow screens)
    const centre = () => { const a = nav.querySelector('a.active'); if (!a || nav.scrollWidth <= nav.clientWidth) return; const n = nav.getBoundingClientRect(), r = a.getBoundingClientRect(); nav.scrollLeft += (r.left + r.width / 2) - (n.left + n.width / 2); };
    requestAnimationFrame(centre); setTimeout(centre, 150); top.centreNav = centre;
  }
  top.append(h('span.spacer'));
  if (db.mode === 'demo') top.append(h('span.badge', { title: 'Data stays in this browser only. Fill src/config.js to share.' }, 'DEMO MODE'));
  const hereLevel = profile ? tabLevel(profile, here0 === 'login' ? 'orders' : here0) : 'edit';
  if (hasCustomAccess(profile) && hereLevel === 'view') top.append(h('span.badge.ro', { title: 'You can look at this section but cannot save changes. Ask an admin for Edit access.' }, 'VIEW ONLY'));
  else if (profile && profile.read_only && !profile.is_admin && !hasCustomAccess(profile)) top.append(h('span.badge.ro', { title: 'You can look at everything but cannot save changes. Ask an admin for read/write access.' }, 'READ ONLY'));
  if (installPrompt) top.append(h('button.install', { title: 'Put Planning Tracker on your home screen / desktop as an app', onclick: async () => { const p = installPrompt; installPrompt = null; await p.prompt(); route(); } }, 'Install app'));
  if (profile) {
    const who = profile.name || 'planner';
    top.append(h('span.user', h('span.avatar', who.trim().charAt(0).toUpperCase()), h('span.user-name', who)),
      h('button.signout', { onclick: async () => { await db.signOut(); location.hash = '#/login'; } }, 'Sign out'));
  }
  setH();
}

let currentProfile = null;
export async function route() {
  const el = document.getElementById('app');
  const profile = await db.currentProfile().catch(() => null);
  if (!profile && location.hash !== '#/login') { location.hash = '#/login'; return; }
  if (profile && (location.hash === '' || location.hash === '#/' || location.hash === '#/login')) { location.hash = landingHash(profile); return; }
  stopViewOnly();
  const known = match(location.hash);
  const found = known ?? match('#/orders');
  const tab = known ? tabOfHash(location.hash) : 'orders';
  currentProfile = profile;
  await drawHeader(profile);
  if (profile && tab !== 'login' && tabLevel(profile, tab) === 'none') { noAccess(el, profile, tab); return; }
  clear(el).append(loadingView());
  try {
    const page = await found.load();
    clear(el);
    // host tabs carry custom reports: the sub-tab strip under the heading, #/<tab>?r=<id> shows a report (reports/host.js)
    if (profile && HOST_TABS.includes(tab)) await (await import('./reports/host.js')).renderHost(tab, page, el, found.params, profile);
    else await page.render(el, found.params, profile);
    if (profile && hasCustomAccess(profile) && tabLevel(profile, tab) === 'view') startViewOnly(el);   // View level: read-only screen
  } catch (err) {
    console.error(err);
    clear(el).append(h('div.error', `Something went wrong: ${err.message ?? err}`));
  }
}

/** "You do not have access to this section": shown instead of the data when the address belongs to a group the person has set to None */
function noAccess(el, profile, tab) {
  const g = groupOf(tab);
  const what = tab === 'settings' ? 'Settings (admins only)' : g ? groupLabel(g) : 'this page';
  clear(el).append(h('div.card.no-access', { id: 'no-access' }, h('h1', 'You do not have access to this section'),
    h('p', `${what} is not switched on for your account. Ask an admin to give you View or Edit access in Settings › Users.`),
    hasNoTabs(profile) ? h('p.muted', 'No sections are switched on for you yet.') : h('p', h('a.button', { href: landingHash(profile) }, 'Go to my first section'))));
}

// Installable app: the browser offers "Install app" once the service worker is running (Android Chrome, desktop Chrome/Edge).
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; drawHeader(currentProfile); });
window.addEventListener('appinstalled', () => { installPrompt = null; drawHeader(currentProfile); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch((err) => console.warn('App install not available:', err));

startDateFormat();   // date boxes read "05 Dec 2026"
startTableResize();   // drag column edges in every table (widths remembered per browser)
startDialogDrag();    // pop-up windows move by their title bar
startFloatTip();      // hover boxes (destination colours, colour fabrics) float above the page
window.addEventListener('hashchange', route);
route();
