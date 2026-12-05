// layout.js — the "New SO layout" switch (Settings). Off (default): every screen looks exactly as before.
// On: SO screens get the breadcrumb + Overview · Fabric · Production · Setup ▾ bar, an Overview page, and style names on the
// Shipments file and Today screens open the style inside its SO. Kept per browser (localStorage), so each planner chooses.
// Depends on: nothing. Used by: soNav, app.js, settings, orders, today, weekSheet.
const KEY = 'new-so-layout';

export function newSoLayout() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setNewSoLayout(on) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* cannot remember: stays off */ }
}

/** #/so/<so>/<page>?style=<name> — opens that SO page with the style already picked in the style filter. */
export const styleHref = (soNo, styleName, page = 'fabric') =>
  `#/so/${encodeURIComponent(soNo)}/${page}${styleName ? `?style=${encodeURIComponent(styleName)}` : ''}`;

/** The style asked for in the address (?style=…), or '' . */
export function styleFromHash() {
  const q = location.hash.split('?')[1] ?? '';
  return new URLSearchParams(q).get('style') ?? '';
}
