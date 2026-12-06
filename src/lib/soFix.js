// soFix.js — catches a wrong SO number in the buyer's shipment file: when a line's SO is not in the app but its PO number belongs to
// an SO that is (PO numbers are unique), the line is matched to that SO and keeps the file's number in fileSoNo, so the figures are
// right and the Missing POs window can say "Wrong SO in file". Example: file 30003522, PO 4901986248 is in SO 30003552 (6 Dec 2026).
// Depends on: nothing. Used by: dbSupabase / dbDemo getShipmentPlan, lib/missingPos.

/** PO numbers of lines whose SO is not in the app (to look up) */
export function unknownSoPos(lines, knownSos) {
  return [...new Set(lines.filter((l) => l.soNo && l.poNo && !knownSos.has(l.soNo)).map((l) => l.poNo))];
}

/**
 * @param {object[]} lines @param {Set<string>} knownSos SOs in the app @param {Map<string,string>} poToSo PO → SO it belongs to in the app
 * @returns {{lines: object[], fixes: {fileSoNo: string, soNo: string, poNos: string[]}[]}}
 */
export function fixSoNumbers(lines, knownSos, poToSo) {
  const fixes = new Map();
  const out = lines.map((l) => {
    if (!l.soNo || knownSos.has(l.soNo)) return l;
    const so = poToSo.get(l.poNo);
    if (!so || so === l.soNo) return l;
    const k = `${l.soNo}|${so}`;
    const f = fixes.get(k) ?? { fileSoNo: l.soNo, soNo: so, poNos: new Set() };
    f.poNos.add(l.poNo); fixes.set(k, f);
    return { ...l, soNo: so, fileSoNo: l.soNo };
  });
  return { lines: out, fixes: [...fixes.values()].map((f) => ({ ...f, poNos: [...f.poNos].sort() })) };
}
