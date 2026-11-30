// allocate.js — the fill order and the split of a color total over its shipment lines (spec §9):
// manual priority (1 first; lines with a priority before lines without) → earliest IHOD →
// buyer's last country goes last → PO no → item no. Extra beyond the total qty stays on the last line.
// Depends on: nothing. Used by: views (fabric weeks, shipment production).

/** @param {object[]} lines ShipLine[] @param {string|null} lastCountry @returns {object[]} new sorted array */
export function fillOrder(lines, lastCountry) {
  const pr = (l) => (l.priority === null || l.priority === undefined ? Infinity : Number(l.priority));
  const last = (l) => (lastCountry && l.country === lastCountry ? 1 : 0);
  return [...lines].sort((a, b) => pr(a) - pr(b)
    || String(a.ihod ?? '9999').localeCompare(String(b.ihod ?? '9999'))
    || last(a) - last(b)
    || String(a.poNo).localeCompare(String(b.poNo))
    || String(a.itemNo ?? '').localeCompare(String(b.itemNo ?? '')));
}

/** @param {number} total @param {object[]} lines already in fill order @returns {object[]} lines + {allocated, short} */
export function allocate(total, lines) {
  let left = Math.max(0, Number(total) || 0);
  const out = lines.map((l) => {
    const allocated = Math.min(l.qty, left);
    left -= allocated;
    return { ...l, allocated, short: l.qty - allocated };
  });
  if (left > 0 && out.length) out[out.length - 1].allocated += left;
  return out;
}
