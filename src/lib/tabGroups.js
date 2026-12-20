// tabGroups.js — which GROUPS of tabs a user may see and change. Admin: everything. Otherwise profiles.tab_access (supabase/updates/2026-12-23-tab-access.sql)
// gives each group a level: none (tabs hidden) · view (read only) · edit (read & write). tab_access = null means "no custom access":
// every group follows the user's role (Read & write = edit, Read only = view), so users made before this feature are unchanged.
// Settings is not a group: admins only (for users with no custom access it stays as before: they may look, only an admin changes).
// Pure: no DOM, no database. Depends on: nothing. Used by: app.js, db.js (writeGuard.js), pages/settings.js, pages/store.js, preproduction.js, shipments.js,
// dbDemo.js, supabase/functions/admin-users (same group list and levels, copied there; the database has the same list in tab_groups()).

/** The fixed group list. `tabs` are the route names of the top-bar tabs (#/<tab>). Custom report sub-tabs follow their host tab. */
export const GROUPS = [
  { key: 'planning', label: 'Planning', tabs: ['today', 'routine', 'orders', 'archived'] },
  { key: 'preproduction', label: 'Pre-production', tabs: ['preproduction'] },
  { key: 'uploads', label: 'Uploads', tabs: ['upload', 'daily'] },
  { key: 'fabric_store', label: 'Fabric & Store', tabs: ['received', 'store'] },
  { key: 'shipping', label: 'Shipping', tabs: ['shipments', 'forecast', 'shipped'] },
];
export const GROUP_KEYS = GROUPS.map((g) => g.key);
export const LEVELS = [['none', 'None (tabs hidden)'], ['view', 'View (read only)'], ['edit', 'Edit (read & write)']];
export const LEVEL_KEYS = LEVELS.map(([k]) => k);
export const LEVEL_WORDS = { none: 'None', view: 'View', edit: 'Edit' };
export const groupLabel = (key) => GROUPS.find((g) => g.key === key)?.label ?? key;

/** Pages that have no tab of their own but belong to a group: an SO's screens and the Import SO screen open from Orders (owner, 7 Dec 2026). */
const EXTRA_ROUTES = { so: 'planning', import: 'planning' };
/** The order the first screen after sign-in is picked in: Orders first (the usual start page), then the top-bar order. */
export const LANDING_ORDER = ['orders', 'today', 'routine', 'preproduction', 'upload', 'daily', 'received', 'store', 'shipments', 'forecast', 'shipped', 'archived'];

/** @param {string} tab a route name ('orders', 'shipments', 'so', 'import', 'settings' …) @returns {string|null} group key, null for Settings / unknown pages */
export function groupOf(tab) {
  const g = GROUPS.find((x) => x.tabs.includes(tab));
  return g ? g.key : (EXTRA_ROUTES[tab] ?? null);
}
/** the route name of an address: '#/shipments?r=abc' → 'shipments', '#/so/123/fabric' → 'so' */
export const tabOfHash = (hash) => String(hash ?? '').split('?')[0].split('/')[1] ?? '';

const isLevel = (v) => LEVEL_KEYS.includes(v);
/** @param {object|null|undefined} p profile @returns {'none'|'view'|'edit'} what this person may do in a group */
export function levelOf(p, groupKey) {
  if (!p) return 'none';
  if (p.is_admin) return 'edit';
  if (!GROUP_KEYS.includes(groupKey)) return 'none';
  const ta = p.tab_access;
  if (ta === null || ta === undefined) return p.read_only ? 'view' : 'edit';   // no custom access: follow the role
  if (typeof ta !== 'object' || Array.isArray(ta)) return 'none';
  return isLevel(ta[groupKey]) ? ta[groupKey] : 'none';                         // a missing group = none once custom access is set
}
/** @returns {'none'|'view'|'edit'} the level for one tab (route name); Settings and unknown pages as described at the top */
export function tabLevel(p, tab) {
  if (!p) return 'none';
  if (p.is_admin) return 'edit';
  if (tab === 'settings') return p.tab_access == null ? 'view' : 'none';
  const g = groupOf(tab);
  return g ? levelOf(p, g) : 'none';
}
export const canSeeTab = (p, tab) => tabLevel(p, tab) !== 'none';
/** May this person change things on this tab? (edit level, or an admin) */
export const canWriteTab = (p, tab) => tabLevel(p, tab) === 'edit';
/** true when this person has own group levels (tab_access set) */
export const hasCustomAccess = (p) => !!p && !p.is_admin && p.tab_access !== null && p.tab_access !== undefined;
/** May this person write when ANY of these groups would do (a table or action shared by several groups)? */
export const canWriteAny = (p, groups) => !!p && (!!p.is_admin || groups.some((g) => levelOf(p, g) === 'edit'));

/** where to send someone after sign-in or when their address is not allowed: the first tab they may see */
export function landingHash(p) {
  const tab = LANDING_ORDER.find((t) => canSeeTab(p, t));
  return tab ? `#/${tab}` : (canSeeTab(p, 'settings') ? '#/settings' : '#/orders');
}
/** a person who can see no tab at all (every group None) */
export const hasNoTabs = (p) => !!p && !LANDING_ORDER.some((t) => canSeeTab(p, t));

/** the levels a role gives (the default of the access boxes): admin → null (everything, nothing to set) */
export function accessForRole(role) {
  if (role === 'admin') return null;
  return Object.fromEntries(GROUP_KEYS.map((k) => [k, role === 'viewer' ? 'view' : 'edit']));
}
/** the full access object of a profile as the boxes show it (custom, else what the role gives) */
export function accessOfProfile(p) {
  if (p?.tab_access && typeof p.tab_access === 'object') return Object.fromEntries(GROUP_KEYS.map((k) => [k, levelOf(p, k)]));
  return Object.fromEntries(GROUP_KEYS.map((k) => [k, p?.read_only ? 'view' : 'edit']));
}
/** do two access objects give the same levels? */
export const sameAccess = (a, b) => GROUP_KEYS.every((k) => (a?.[k] ?? 'none') === (b?.[k] ?? 'none'));

/**
 * Checks what the screen / function sends. null (or undefined) = "same as role". Otherwise an object of known groups with known levels;
 * a missing group means None. Returns the clean full object (all five groups), or throws an Error in plain words.
 * @returns {null|Record<string,'none'|'view'|'edit'>}
 */
export function cleanTabAccess(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Access must be a list of groups with None, View or Edit.');
  for (const [k, lvl] of Object.entries(v)) {
    if (!GROUP_KEYS.includes(k)) throw new Error(`Unknown group "${k}". The groups are: ${GROUPS.map((g) => g.label).join(', ')}.`);
    if (!isLevel(lvl)) throw new Error(`"${lvl}" is not a level for ${groupLabel(k)}: choose None, View or Edit.`);
  }
  return Object.fromEntries(GROUP_KEYS.map((k) => [k, v[k] ?? 'none']));
}

/** one line for the Users list: "Planning Edit · Shipping View" (groups with None left out), or the role words when there is no custom access */
export function accessSummary(p) {
  if (p?.is_admin) return 'Everything';
  if (!hasCustomAccess(p)) return 'Same as role';
  const parts = GROUPS.map((g) => [g.label, levelOf(p, g.key)]).filter(([, l]) => l !== 'none').map(([n, l]) => `${n}: ${LEVEL_WORDS[l]}`);
  return parts.length ? parts.join(' · ') : 'No tabs';
}

/**
 * The data-store functions that change data, and which groups they write for (any one group at Edit is enough). Used by writeGuard.js to
 * refuse a View-level user at once with a clear message in both stores; the database (supabase/updates/2026-12-23-tab-access.sql) then
 * enforces the same per table. Functions that only touch the person's own things (routine) or are admin-only are not listed.
 */
export const WRITE_GROUPS = {
  saveImport: ['planning'], savePo: ['planning'], saveColorLinks: ['planning'], setPriority: ['planning'], updateFabric: ['planning'],
  saveFlags: ['planning'], setFlagsChecked: ['planning'], setFlagChecked: ['planning'], saveStyleAllowances: ['planning'], saveConsumption: ['planning'],
  restoreOrderRaw: ['planning'], logArchive: ['planning'], markRestored: ['planning'], setReadyManual: ['planning'], deleteOrder: ['planning'],
  removeFabric: ['planning'], restoreFabric: ['planning'], saveSewingNote: ['planning'], saveSewingLines: ['planning'], saveSewingLineInputs: ['planning'],
  clearSewingLineInputs: ['planning'], saveLineEdit: ['planning'], clearLineEdit: ['planning'],
  cancelPo: ['planning'], restoreCancelledPo: ['planning'],
  saveAlias: ['planning', 'uploads'], setSewInput: ['planning', 'uploads'],
  setStyleItemType: ['planning', 'shipping'], setMerchandiser: ['planning', 'shipping'],
  setFabricExpectedRange: ['planning', 'shipping'], setFabricExpectedDelivery: ['planning', 'shipping'],
  saveProgress: ['uploads'], saveReceipts: ['uploads', 'fabric_store'],
  saveStoreStock: ['fabric_store'], setStoreRemark: ['fabric_store'],
  savePreproductionMany: ['preproduction'], savePreproduction: ['preproduction'],
  saveBuyerPlan: ['shipping'], removePlanPos: ['shipping'], restorePlanPos: ['shipping'], saveLineNote: ['shipping'], saveFabricNote: ['shipping'],
  saveShippedFile: ['shipping'], saveShippedMap: ['shipping'], saveShippedAlias: ['shipping'],
  saveForecastCorrection: ['shipping'], clearForecastCorrection: ['shipping'], saveForecastColumn: ['shipping'], deleteForecastColumn: ['shipping'], saveForecastCell: ['shipping'],
};

/** @returns {string} '' when this person may call the function, else the refusal in plain words (only people with custom access are ever refused here) */
export function writeRefusal(p, method) {
  const groups = WRITE_GROUPS[method];
  if (!groups || !hasCustomAccess(p) || canWriteAny(p, groups)) return '';
  const names = groups.map(groupLabel).join(' or ');
  return `You have view-only access to ${names}: ask an admin to give you Edit access there.`;
}
