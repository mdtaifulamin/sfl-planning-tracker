// userRoles.js — the three kinds of user and the checks for adding one. Admin: everything, plus managing users. Read & write: the normal planner.
// Read only: may look at everything, cannot change anything (the database refuses, supabase/updates/2026-12-12-user-roles.sql).
// A user can also have per-group access (profiles.tab_access, lib/tabGroups.js), which decides tab by tab; the role is what they follow while that is empty.
// Depends on: nothing. Used by: pages/settings.js, dbDemo.js, supabase/functions/admin-users (same rules, copied there).

export const ROLES = [['admin', 'Admin (read, write, manage users)'], ['editor', 'Read & write'], ['viewer', 'Read only']];
export const MIN_PASSWORD = 8;

/** @param {{is_admin?:boolean, read_only?:boolean}} p @returns {'admin'|'editor'|'viewer'} */
export const roleOf = (p) => (p?.is_admin ? 'admin' : p?.read_only ? 'viewer' : 'editor');
/** @returns {{is_admin:boolean, read_only:boolean}} the profile columns for a role */
export const flagsOf = (role) => ({ is_admin: role === 'admin', read_only: role === 'viewer' });
export const roleLabel = (role) => ROLES.find(([k]) => k === role)?.[1] ?? role;
export const canWrite = (p) => !!p && (p.is_admin || !p.read_only);

/** @returns {string} '' when fine, else the problem in plain words */
export function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return `The password needs at least ${MIN_PASSWORD} characters.`;
  if (pw !== pw.trim()) return 'The password must not start or end with a space.';
  return '';
}
/** @param {{email?:string, password?:string, role?:string}} u @returns {string} '' when fine */
export function checkNewUser({ email, password, role }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email ?? '').trim())) return 'Type a valid email address.';
  if (!ROLES.some(([k]) => k === role)) return 'Choose a role.';
  return checkPassword(password);
}
/** A readable first password the admin can pass on (no look-alike letters). */
export function suggestPassword(random = Math.random) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => chars[Math.floor(random() * chars.length)]).join('');
}
