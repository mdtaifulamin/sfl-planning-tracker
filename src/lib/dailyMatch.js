// dailyMatch.js — ties daily report rows to the app's SOs, styles and fabrics.
// SO: exact number, or (cutting report) the one SO ending with the printed digits — ambiguous → ignored.
// Style: same name ignoring case/spaces/punctuation, else the planner's saved alias for that SO + report,
// else returned as "unknown" for the planner to choose once. Fabric receipts: SO + material (leading zeros ignored); when several styles of the SO use that material, the style named in the report decides.
// Depends on: normalize. Used by: daily uploads screen.
import { normalizeSo } from './normalize.js';

export const styleKey = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const cleanAlias = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function findOrder(ctx, so, isSuffix) {
  if (!isSuffix) return ctx.orders.find((o) => o.soNo === so) ?? null;
  const hits = ctx.orders.filter((o) => o.soNo.endsWith(so));
  return hits.length === 1 ? hits[0] : null;
}

/** @returns {{matched:object[], unknownStyles:{source,soNo,soId,alias,styleOptions}[], ignored:number}} */
export function matchProgress(records, ctx) {
  const matched = [], unknown = new Map();
  let ignored = 0;
  for (const r of records) {
    const o = findOrder(ctx, r.so, r.soIsSuffix);
    if (!o) { ignored++; continue; }
    const alias = cleanAlias(r.styleName);
    let style = o.styles.find((s) => styleKey(s.sapName) === styleKey(alias));
    if (!style) {
      const a = (o.aliases ?? []).find((x) => x.source === r.source && cleanAlias(x.alias) === alias);
      if (a) style = o.styles.find((s) => s.id === a.styleId);
    }
    if (!style) {
      const k = `${r.source}|${o.soNo}|${alias}`;
      if (!unknown.has(k)) unknown.set(k, { source: r.source, soNo: o.soNo, soId: o.soId, alias, styleOptions: o.styles });
      continue;
    }
    matched.push({ ...r, soNo: o.soNo, soId: o.soId, styleId: style.id });
  }
  return { matched, unknownStyles: [...unknown.values()], ignored };
}

/** @returns {{matched:object[], ignored:number, unmatchedMaterials:number, unmatched:object[]}} */
export function matchReceipts(receipts, ctx) {
  const matched = [], unmatched = [];
  let ignored = 0, unmatchedMaterials = 0;
  for (const r of receipts) {
    const o = findOrder(ctx, r.so, false);
    if (!o) { ignored++; continue; }
    const same = o.fabrics.filter((x) => normalizeSo(x.material) === normalizeSo(r.material));
    if (!same.length) { unmatchedMaterials++; unmatched.push({ ...r, soNo: o.soNo }); continue; }
    // several styles of one SO can use the same material: the style named in the report decides, else the first fabric
    const nameOf = (x) => o.styles?.find((s) => s.id === x.styleId)?.sapName;
    const f = same.find((x) => styleKey(nameOf(x)) === styleKey(r.styleName)) ?? same[0];
    matched.push({ ...r, soId: o.soId, fabricId: f.id, styleId: f.styleId, siblingIds: same.filter((x) => x !== f).map((x) => x.id) });
  }
  return { matched, ignored, unmatchedMaterials, unmatched };
}

/** receipts for our SOs whose material is not booked: one row per SO + style + material, with line count and net qty */
export function groupUnmatched(unmatched) {
  const g = new Map();
  for (const r of unmatched) {
    const k = `${r.soNo}|${r.styleName}|${r.material}`;
    const x = g.get(k) ?? { soNo: r.soNo, styleName: r.styleName, material: r.material, description: r.description, unit: r.unit, lines: 0, qty: 0 };
    x.lines++; x.qty += r.qty; g.set(k, x);
  }
  return [...g.values()].sort((a, b) => a.soNo.localeCompare(b.soNo) || a.styleName.localeCompare(b.styleName) || a.material.localeCompare(b.material));
}
