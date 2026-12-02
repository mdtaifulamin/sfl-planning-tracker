// shippedMatch.js — ties each row of a shipped file to a style of the app: by PO number first, then SO + a similar style name,
// then a style name the planner assigned before (alias), then an exact style name. Rows of an SO the app does not hold are 'foreign' (ignored). Rows that match nothing stay unmatched so the
// planner can assign a style. A different style name in the file on a PO that matched only raises a note (styleDiffers).
// Depends on: nothing. Used by: Shipped tab, forecast.

/** lower case letters and digits only */
export const normStyle = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** two normalized style names are the same style when equal or one holds the other (at least 4 characters) */
const similar = (a, b) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a))));

/** @param {object[]} orders from db.getOrder @returns {{poMap: Map<string,{styleId:string,styleName:string,soNo:string}>, styles: {styleId:string,styleName:string,soNo:string,n:string}[]}} */
export function buildIndex(orders) {
  const poMap = new Map();
  const styles = [];
  for (const o of orders) {
    for (const s of o.styles) {
      const info = { styleId: s.id, styleName: s.sap_name, soNo: o.so_no };
      styles.push({ ...info, n: normStyle(s.sap_name) });
      for (const po of new Set([...(s.sap_lines ?? []).map((l) => l.po_no), ...(s.pos ?? []).map((p) => p.po_no)])) if (po && !poMap.has(po)) poMap.set(po, info);
    }
  }
  return { poMap, styles, soSet: new Set(orders.map((o) => o.so_no)) };
}

/**
 * @param {object[]} rows from parseShippedRows @param {ReturnType<typeof buildIndex>} index @param {Record<string,string>} [aliases] normalized file style -> app style name
 * @returns {object[]} rows + {match: {styleId,styleName,soNo}|null, by: 'po'|'so+style'|'alias'|'style'|null, styleDiffers: boolean}
 */
export function matchShipped(rows, index, aliases = {}) {
  const pick = (list, soNo) => list.find((s) => s.soNo === soNo) ?? list[0];
  return rows.map((r) => {
    const n = normStyle(r.fileStyle);
    const out = (info, by, styleDiffers = false) => ({ ...r, match: info ? { styleId: info.styleId, styleName: info.styleName, soNo: info.soNo } : null, by, styleDiffers, foreign: false });
    const byPo = r.poNo ? index.poMap.get(r.poNo) : null;
    if (byPo) {
      const aliased = aliases[n] === byPo.styleName;
      return out(byPo, 'po', !!n && !aliased && !similar(n, normStyle(byPo.styleName)));
    }
    // an SO that is not in the app is another buyer's / an unsaved order: nothing to match or to assign
    if (r.soNo && index.soSet && !index.soSet.has(r.soNo)) return { ...out(null, 'other'), foreign: true };
    if (r.soNo && n) {
      const hit = index.styles.filter((s) => s.soNo === r.soNo && similar(n, s.n));
      if (hit.length) return out(hit[0], 'so+style');
    }
    if (n && aliases[n]) {
      const hit = index.styles.filter((s) => s.styleName === aliases[n]);
      if (hit.length) return out(pick(hit, r.soNo), 'alias');
    }
    if (n) {
      const hit = index.styles.filter((s) => s.n === n);
      if (hit.length === 1) return out(hit[0], 'style');
    }
    return out(null, null);
  });
}
