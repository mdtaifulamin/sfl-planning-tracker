// viewOnly.js — makes the screen under a View-level tab read-only: typed boxes in tables, file boxes and the save / add / delete style buttons are switched off
// (and stay off when the screen redraws). Filters, week pickers, downloads and the like keep working. It is a convenience: the real locks are
// writeGuard.js (any save is refused with a clear message) and the database (supabase/updates/2026-12-23-tab-access.sql).
// Depends on: nothing. Used by: app.js.

/** write-style buttons, by their words */
const WRITE_WORDS = /^\s*(save|add|upload|import|delete|remove|correct|clear correction|assign|restore|undo|replace|mark|archive|new|\+)/i;
const KEEP = '.f-menu, .rep-strip, [data-view-ok]';   // the column filter pop-up and the report strip keep working

let observer = null, timer = 0;
const lockAll = (root) => {
  const off = (el) => { if (el.closest(KEEP) || el.dataset.viewLock) return; el.dataset.viewLock = '1'; el.disabled = true; el.title = el.title || 'View only: you do not have Edit access to this section.'; };
  root.querySelectorAll('input[type=file], td input, td select, td textarea, .drop input, button.correct, button.clear-correction').forEach(off);
  root.querySelectorAll('label.drop').forEach((z) => { z.dataset.viewLock = '1'; z.hidden = true; z.style.display = 'none'; });
  root.querySelectorAll('button').forEach((b) => { if (WRITE_WORDS.test(b.textContent ?? '')) off(b); });
};

/** stop locking (called on every route change) */
export function stopViewOnly() {
  observer?.disconnect(); observer = null; clearTimeout(timer);
  document.body.classList.remove('view-only');
}
/** lock `root` now and again after every redraw inside it */
export function startViewOnly(root) {
  stopViewOnly();
  document.body.classList.add('view-only');
  lockAll(root);
  observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => lockAll(root), 0); });
  observer.observe(root, { childList: true, subtree: true });
}
