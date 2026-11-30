// flagGroups.js — groups stored checks for the panel: all size checks of one PO + color become one group
// (one "Mark checked", one note). Recognises the common SAP mistake where every size is one step off.
// Depends on: normalize (compareSizes). Used by: flagsPanel.js.
import { compareSizes } from './normalize.js';

/** @typedef {{key:string, kind:string, poNo:string|null, colorCode:string|null, ids:string[], flags:object[], sap:number|null, pdf:number|null, shifted:boolean, checked:boolean, note:string|null, message:string}} FlagGroup */

function isShifted(sizes) {
  if (sizes.length < 2) return false;
  const sap = sizes.map((s) => s.sap), pdf = sizes.map((s) => s.po);
  const total = (a) => a.reduce((t, n) => t + n, 0);
  if (total(sap) !== total(pdf)) return false;
  const down = sap.slice(0, -1).every((n, i) => n === pdf[i + 1]);
  const up = pdf.slice(0, -1).every((n, i) => n === sap[i + 1]);
  return down || up;
}

/** @param {object[]} flags rows as stored (id, kind, checked, note, detail) @returns {FlagGroup[]} */
export function groupFlags(flags) {
  const groups = new Map();
  for (const f of flags) {
    const d = f.detail ?? {};
    const sized = f.kind === 'qty_differs' || f.kind === 'date_differs';
    const key = sized ? `${f.kind}|${d.poNo}|${d.colorCode}` : (f.flag_key ?? f.id);
    if (!groups.has(key)) groups.set(key, { key, kind: f.kind, poNo: d.poNo ?? null, colorCode: d.colorCode ?? null, flags: [] });
    groups.get(key).flags.push(f);
  }
  return [...groups.values()].map((g) => {
    const flagsSorted = [...g.flags].sort((a, b) => compareSizes(a.detail?.size, b.detail?.size));
    const ids = flagsSorted.map((f) => f.id);
    const checked = flagsSorted.every((f) => f.checked);
    const note = flagsSorted.find((f) => f.note)?.note ?? null;
    let sap = null, pdf = null, shifted = false, message = flagsSorted[0].detail?.message ?? g.kind;
    if (g.kind === 'qty_differs') {
      const sizes = flagsSorted.map((f) => ({ size: f.detail.size, sap: Number(f.detail.sap), po: Number(f.detail.po) }));
      sap = sizes.reduce((t, s) => t + s.sap, 0);
      pdf = sizes.reduce((t, s) => t + s.po, 0);
      shifted = isShifted(sizes);
      message = `PO ${g.poNo} · color ${g.colorCode}: ${sizes.length} size${sizes.length > 1 ? 's' : ''} differ (SAP ${sap} pcs, PO PDF ${pdf} pcs)` +
        (shifted ? ' — SAP sizes look shifted by one' : '');
    } else if (g.kind === 'date_differs') {
      message = `PO ${g.poNo} · color ${g.colorCode}: delivery dates differ for ${flagsSorted.length} size${flagsSorted.length > 1 ? 's' : ''}`;
    }
    return { key: g.key, kind: g.kind, poNo: g.poNo, colorCode: g.colorCode, ids, flags: flagsSorted, sap, pdf, shifted, checked, note, message };
  });
}
