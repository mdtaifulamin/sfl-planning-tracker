// writeGuard.js — wraps a data store so a person with View-only access to a group (profiles.tab_access, see lib/tabGroups.js) is refused at once,
// with a clear message, when a screen tries to save something in that group. Same wrapper for the demo and the Supabase store.
// This is the quick, friendly check; the real lock is in the database (supabase/updates/2026-12-23-tab-access.sql). People with no custom access are never touched.
// Depends on: lib/tabGroups. Used by: db.js.
import { writeRefusal, WRITE_GROUPS } from '../lib/tabGroups.js';

/** @param {object} store dbDemo or dbSupabase @returns {object} the same functions, checked */
export function guardWrites(store) {
  return new Proxy(store, {
    get(target, key) {
      const fn = Reflect.get(target, key, target);
      if (typeof fn !== 'function' || !Object.hasOwn(WRITE_GROUPS, key)) return typeof fn === 'function' ? fn.bind(target) : fn;
      return async (...args) => {
        const refusal = writeRefusal(await target.currentProfile().catch(() => null), key);
        if (refusal) throw new Error(refusal);
        return fn.apply(target, args);
      };
    },
  });
}
