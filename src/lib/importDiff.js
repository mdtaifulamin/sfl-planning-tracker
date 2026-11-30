// importDiff.js — compares what is saved with what a new file brings, so a re-import can be shown
// to the planner (added / removed / changed) before anything is overwritten.
// mergeCorrections (Task 10) keeps manual PO-cell corrections when the same PDF is uploaded again.
// Depends on: nothing. Used by: import wizard, PO review page.

/**
 * @param {object[]} existing @param {object[]} incoming
 * @param {(row:object)=>string} [key] @param {string[]} [fields] fields to compare (default: incoming's keys)
 */
export function diffImport(existing, incoming, key = (l) => l.sapItem, fields) {
  const before = new Map(existing.map((r) => [key(r), r]));
  const after = new Map(incoming.map((r) => [key(r), r]));
  const same = (a, b) => (fields ?? Object.keys(b)).every((f) => String(a[f] ?? '') === String(b[f] ?? ''));
  const added = [], removed = [], changed = [];
  for (const [k, r] of after) {
    if (!before.has(k)) added.push(r);
    else if (!same(before.get(k), r)) changed.push({ before: before.get(k), after: r });
  }
  for (const [k, r] of before) if (!after.has(k)) removed.push(r);
  return { added, removed, changed };
}
