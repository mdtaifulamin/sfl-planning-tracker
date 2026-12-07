// fabricLinks.js — the colour links of a style as the numbers should use them.
// A booking uploaded after the colours were first linked leaves its fabrics with no link at all, so the lines showed
// "No fabric for this colour". When a style has NO fabric links of its own, a fabric whose colour code equals one of the
// style's SAP colours counts as linked (the same exact-code rule as the first visit of the Colors page). A style the planner
// has linked by hand is never touched. Common items (hangtag loop) are never linked. (owner, 7 Dec 2026)
// Depends on: commonItems. Used by: views, colorMatch page.
import { isCommonItem } from './commonItems.js';

/** @param {object} style from db.getOrder @returns {Array<{target_kind:string, sap_color_code:string, target_ref:string, auto?:boolean}>} */
export function fabricLinksFor(style) {
  const links = style.color_links ?? [];
  if (links.some((l) => l.target_kind === 'fabric')) return links;
  const sapCodes = new Set((style.sap_lines ?? []).map((l) => l.color_code).filter(Boolean));
  const extra = (style.fabrics ?? [])
    .filter((f) => f.color_code && sapCodes.has(f.color_code) && !isCommonItem(f.description))
    .map((f) => ({ target_kind: 'fabric', sap_color_code: f.color_code, target_ref: f.id, auto: true }));
  return [...links, ...extra];
}
