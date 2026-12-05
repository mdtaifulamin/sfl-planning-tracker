// todaySummary.js — the phone-first "Today" screen: one shipment week at a glance. From the Shipments file's week sheet and its risk check:
// pieces shipping, styles marked All OK, lines at risk, and one card per style (what is short, per unit, and why it is at risk).
// Pure. Used by: pages/today.js.

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{blocks: object[]}} sheet buildWeekSheet output for the week
 * @param {{l: object, risk: {atRisk: boolean, details: string[]}}[]} risks shipmentRisk per plan line of the week
 */
export function todaySummary(sheet, risks = []) {
  const riskOf = new Map();
  for (const r of risks) {
    if (!r.risk?.atRisk) continue;
    const k = `${r.l.poNo}|${r.l.itemNo}`;
    riskOf.set(k, r.risk.details ?? []);
  }
  const styles = (sheet.blocks ?? []).map((b) => {
    const short = new Map();
    for (const f of b.fabrics ?? []) {
      const bal = Math.max(0, (f.fabricQty ?? 0) - (f.received ?? 0) - (f.adjust ?? 0));
      if (bal >= 0.5) { const u = (f.unit || '—').toUpperCase(); short.set(u, (short.get(u) ?? 0) + bal); }
    }
    const atRisk = (b.lines ?? []).filter((lb) => riskOf.has(`${lb.line.poNo}|${lb.line.itemNo}`));
    const why = [...new Set(atRisk.flatMap((lb) => riskOf.get(`${lb.line.poNo}|${lb.line.itemNo}`)))];
    const order = ['KG', 'YD', 'M', 'PC'];
    return { soNo: b.soNo, styleName: b.styleName, inApp: b.inApp ?? b.styleId != null,   // a style the app does not know (SO or PO missing)
      allOk: !!b.allOk, pcs: b.total?.orderQty ?? 0, riskLines: atRisk.length, why,
      short: [...short.entries()].sort((a, c) => (order.indexOf(a[0]) + 1 || 9) - (order.indexOf(c[0]) + 1 || 9)).map(([unit, qty]) => ({ unit, qty: r1(qty) })) };
  });
  const shortScore = (s) => s.short.reduce((t, x) => t + x.qty, 0);
  const attention = styles.filter((s) => !s.allOk).sort((a, b) => b.riskLines - a.riskLines || shortScore(b) - shortScore(a) || Number(b.inApp) - Number(a.inApp) || a.styleName.localeCompare(b.styleName));
  return {
    pcs: styles.reduce((t, s) => t + s.pcs, 0), styleCount: styles.length, okCount: styles.filter((s) => s.allOk).length,
    riskLines: riskOf.size, attention, ok: styles.filter((s) => s.allOk),
  };
}
