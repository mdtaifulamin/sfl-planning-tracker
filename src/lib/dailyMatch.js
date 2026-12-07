// dailyMatch.js — ties daily report rows to the app's SOs, styles and fabrics.
// SO: exact number, or (cutting report) the one SO ending with the printed digits — ambiguous → ignored.
// Style: same name ignoring case/spaces/punctuation, else the planner's saved alias for that SO + report,
// else returned as "unknown" for the planner to choose once. Fabric receipts: SO + material (leading zeros ignored); when several styles of
// the SO use that material, the style named in the report decides; a name that matches none of them is asked once (source 'fabric') and
// remembered — each style's receipt is kept for that style (owner, 7 Dec 2026), so the app never guesses.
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

/** @returns {{matched:object[], ignored:number, unmatchedMaterials:number, unmatched:object[], unknownStyles:object[], waiting:number}} */
export function matchReceipts(receipts, ctx) {
  const matched = [], unmatched = [], unknown = new Map();
  let ignored = 0, unmatchedMaterials = 0, waiting = 0;
  for (const r of receipts) {
    const o = findOrder(ctx, r.so, false);
    if (!o) { ignored++; continue; }
    const same = o.fabrics.filter((x) => normalizeSo(x.material) === normalizeSo(r.material));
    if (!same.length) { unmatchedMaterials++; unmatched.push({ ...r, soNo: o.soNo }); continue; }
    let f = same[0];
    if (same.length > 1) {
      // several styles of one SO book this material: the style named in the report, else the planner's saved answer, else ask
      const nameOf = (x) => o.styles?.find((st) => st.id === x.styleId)?.sapName;
      const alias = cleanAlias(r.styleName);
      const saved = (o.aliases ?? []).find((a) => a.source === 'fabric' && cleanAlias(a.alias) === alias);
      f = same.find((x) => styleKey(nameOf(x)) === styleKey(alias)) ?? (saved ? same.find((x) => x.styleId === saved.styleId) : null);
      if (!f) {
        if (saved) { unmatchedMaterials++; unmatched.push({ ...r, soNo: o.soNo }); continue; }   // the chosen style does not book this material
        const k = `fabric|${o.soNo}|${alias}`;
        const u = unknown.get(k) ?? { source: 'fabric', soNo: o.soNo, soId: o.soId, alias, styleOptions: [] };
        for (const x of same) { const st = o.styles.find((y) => y.id === x.styleId); if (st && !u.styleOptions.includes(st)) u.styleOptions.push(st); }
        unknown.set(k, u); waiting++;
        continue;
      }
    }
    matched.push({ ...r, soId: o.soId, fabricId: f.id, styleId: f.styleId, siblingIds: same.filter((x) => x !== f).map((x) => x.id) });
  }
  return { matched, ignored, unmatchedMaterials, unmatched, unknownStyles: [...unknown.values()], waiting };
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
