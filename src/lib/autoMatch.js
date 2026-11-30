// autoMatch.js — first-pass color links: connects fabrics and PO colors to SAP colors with the same 3-digit code.
// Anything without a code, or with a code no SAP color has, is returned as unmatched for the planner.
// Never guesses beyond an exact code match. Saved links are never recomputed by this module.
// Depends on: nothing. Used by: color matching page (first visit only).

/** @typedef {{sapColorCode:string, targetKind:'fabric'|'po', targetId:string, auto:boolean}} Link */

/**
 * @param {{sapColors:{code:string,label:string}[], fabrics:{id:string,colorCode:string|null}[], poColors:{id:string,code:string|null}[]}} p
 * @returns {{links:Link[], unmatched:{sap:string[], fabrics:string[], po:string[]}}}
 */
export function autoLink({ sapColors, fabrics, poColors }) {
  const sapCodes = new Set(sapColors.map((c) => c.code).filter(Boolean));
  const links = [];
  const unmatched = { sap: [], fabrics: [], po: [] };

  for (const f of fabrics) {
    if (f.colorCode && sapCodes.has(f.colorCode)) links.push({ sapColorCode: f.colorCode, targetKind: 'fabric', targetId: f.id, auto: true });
    else unmatched.fabrics.push(f.id);
  }
  for (const p of poColors) {
    if (p.code && sapCodes.has(p.code)) links.push({ sapColorCode: p.code, targetKind: 'po', targetId: p.id, auto: true });
    else unmatched.po.push(p.id);
  }
  const linked = new Set(links.map((l) => l.sapColorCode));
  unmatched.sap = [...sapCodes].filter((c) => !linked.has(c));
  return { links, unmatched };
}
