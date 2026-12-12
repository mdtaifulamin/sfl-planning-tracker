// storeRules.js — the rules for saving a custom report, shared by both data stores (dbSupabase.js and dbDemo.js) so they say the same thing:
// which tabs may hold reports, the title / sharing / recipe limits (same as supabase/updates/2026-12-22-custom-reports.sql), who may build,
// a database row → the report object the screens use, and the "changed by someone else" error of the two-editor check.
// Pure: no DOM, no database. Depends on: nothing. Used by: src/browser/dbSupabase.js, src/browser/dbDemo.js, src/browser/pages/settings.js.

/** the host tabs a report can sit under (same list as the database check) */
export const REPORT_TABS = ['today', 'orders', 'preproduction', 'received', 'store', 'shipments', 'forecast', 'shipped', 'daily'];
export const MAX_TITLE = 40;
export const MAX_SHARED = 50;
export const MAX_RECIPE_BYTES = 65536;

/** May this profile build reports? An admin always; otherwise ticked "Can build reports" and not read-only. */
export const canBuild = (p) => !!p && (!!p.is_admin || (!!p.can_build_reports && !p.read_only));

/**
 * Checks what the builder sends and returns the clean values to store (snake_case, like the table), or throws an Error in plain words.
 * @param {{tab:string, title:string, sort?:number, sharedWith?:string[], recipe:object}} r
 * @returns {{tab:string, title:string, sort?:number, shared_with:string[], recipe:object}}
 */
export function cleanReport(r) {
  if (!REPORT_TABS.includes(r?.tab)) throw new Error(`A report cannot be added to the "${r?.tab ?? ''}" tab.`);
  const title = String(r.title ?? '').trim().replace(/\s+/g, ' ');
  if (!title) throw new Error('Give the report a name.');
  if (title.length > MAX_TITLE) throw new Error(`Keep the report name to ${MAX_TITLE} letters or fewer.`);
  const shared = [...new Set((r.sharedWith ?? []).filter(Boolean).map(String))];
  if (shared.length > MAX_SHARED) throw new Error(`A report can be shared with at most ${MAX_SHARED} people.`);
  const recipe = r.recipe;
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe) || !(Number(recipe.v) >= 1)) throw new Error('The report layout is damaged (no version): start it again from a template.');
  if (new TextEncoder().encode(JSON.stringify(recipe)).length >= MAX_RECIPE_BYTES) throw new Error('The report is too big to save: remove some blocks or columns.');
  const out = { tab: r.tab, title, shared_with: shared, recipe };
  if (r.sort !== undefined && r.sort !== null) out.sort = Math.trunc(Number(r.sort)) || 0;
  return out;
}

/** a database row → the report object of the contract (names looked up in `names`: Map user id → display name) */
export function rowToReport(row, names = new Map()) {
  return { id: row.id, owner: row.owner ?? null, ownerName: names.get(row.owner) ?? '', tab: row.tab, title: row.title, sort: row.sort ?? 0,
    sharedWith: [...(row.shared_with ?? [])], recipe: row.recipe, version: row.version ?? 1,
    updatedBy: row.updated_by ?? null, updatedByName: names.get(row.updated_by) ?? '', updatedAt: row.updated_at ?? null };
}

/** reports in strip order: by tab, then the planner's order (sort), then oldest first */
export const byStripOrder = (a, b) => a.tab.localeCompare(b.tab) || (a.sort ?? 0) - (b.sort ?? 0) || String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''));

/** The two-editor error: someone else saved the report since it was opened. `.code = 'CHANGED'`, `.by` = their name. */
export function changedError(byName) {
  const e = new Error(`This report was changed by ${byName || 'someone else'} after you opened it. Reload it, or save yours as a copy.`);
  e.code = 'CHANGED';
  e.by = byName || '';
  return e;
}

export const duplicateTitleError = (title) => new Error(`There is already a report called "${title}" on this tab. Choose another name.`);
export const NOT_ALLOWED = 'You cannot change this report: only its owner (with "Can build reports") or an admin can.';
export const NOT_BUILDER = 'Ask an admin to tick "Can build reports" for you in Settings › Users.';
