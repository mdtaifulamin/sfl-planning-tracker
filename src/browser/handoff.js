// handoff.js — the Upload box leaves each group of files here; the screen that owns them takes them when it opens.
// Depends on: nothing. Used by: pages/upload.js and the five upload screens.
const waiting = new Map();   // destination key -> File[]
export const stash = (dest, files) => waiting.set(dest, files);
/** @returns {File[]|null} the files waiting for this destination (and forgets them) */
export function take(dest) { const f = waiting.get(dest) ?? null; waiting.delete(dest); return f; }
