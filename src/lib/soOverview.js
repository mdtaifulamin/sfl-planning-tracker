// soOverview.js — the numbers behind the SO Overview page (new SO layout): pieces and styles, the next shipment week,
// pieces per coming week, cutting %, sewing input still to go, fabric still short per unit (trims apart), the biggest shortages,
// open checks and POs still without a PDF. Built from the same rows as the Fabric and Production screens, so the figures agree.
// Depends on: shipmentWeeks, units, flagGroups. Used by: pages/soOverview.js.
import { weekOf } from './shipmentWeeks.js';
import { isTrim } from './units.js';
import { groupFlags } from './flagGroups.js';

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{shipRows: object[], fabricRows: object[], flags: object[], today: string}} input
 *   shipRows from buildShipmentRows, fabricRows from buildFabricRows(order).rows, flags as stored on the order, today 'YYYY-MM-DD'
 */
export function soOverview({ shipRows, fabricRows, flags, today }) {
  const thisWeek = weekOf(today);
  const coming = shipRows.filter((r) => r.ihod && weekOf(r.ihod) >= thisWeek);
  const perWeek = new Map();
  for (const r of coming) {
    const w = weekOf(r.ihod);
    const x = perWeek.get(w) ?? { week: w, pcs: 0, styles: new Set() };
    x.pcs += Number(r.qty) || 0; x.styles.add(r.styleName);
    perWeek.set(w, x);
  }
  const weeks = [...perWeek.values()].sort((a, b) => a.week.localeCompare(b.week));
  const next = weeks.length ? { week: weeks[0].week, pcs: weeks[0].pcs, styles: weeks[0].styles.size } : null;

  const pcs = shipRows.reduce((t, r) => t + (Number(r.qty) || 0), 0);
  const cut = shipRows.reduce((t, r) => t + (Number(r.cut) || 0), 0);
  const sewBalance = Math.round(shipRows.reduce((t, r) => t + Math.max(0, Number(r.sewBalance) || 0), 0));

  // fabric still short: what the Fabric screen's week cells are short, all weeks, kg / yd / m only (trims apart)
  const shortages = [];
  for (const f of fabricRows) {
    if (isTrim(f.unit)) continue;
    const ws = Object.keys(f.weeks ?? {}).filter((w) => (f.weeks[w].short ?? 0) > 0).sort();
    // a fabric not linked to any colour has no week cells: its whole balance (required − received) is still to get
    const noWeeks = !Object.keys(f.weeks ?? {}).length;
    const qty = noWeeks ? Number(f.balance) || 0 : ws.reduce((t, w) => t + f.weeks[w].short, 0);
    if (qty > 0.05) shortages.push({ style: f.styleName, color: f.groupLabel, description: f.description, unit: f.unit, qty: r1(qty), firstWeek: ws[0] ?? null });
  }
  shortages.sort((a, b) => b.qty - a.qty);
  const byUnit = new Map();
  for (const s of shortages) {
    const u = byUnit.get(s.unit) ?? { unit: s.unit, qty: 0, styles: new Set() };
    u.qty += s.qty; u.styles.add(s.style); byUnit.set(s.unit, u);
  }
  const fabricShort = [...byUnit.values()].map((u) => ({ unit: u.unit, qty: r1(u.qty), styles: u.styles.size })).sort((a, b) => b.qty - a.qty);

  const names = [...new Set([...shipRows.map((r) => r.styleName), ...fabricRows.map((f) => f.styleName)])].filter(Boolean);
  const styles = names.map((name) => {
    const mine = shipRows.filter((r) => r.styleName === name);
    const nextDate = coming.filter((r) => r.styleName === name).map((r) => r.ihod).sort()[0] ?? null;
    const short = new Map();
    for (const s of shortages.filter((x) => x.style === name)) short.set(s.unit, r1((short.get(s.unit) ?? 0) + s.qty));
    const q = mine.reduce((t, r) => t + (Number(r.qty) || 0), 0), c = mine.reduce((t, r) => t + (Number(r.cut) || 0), 0);
    return { name, next: nextDate, pcs: q, cutPct: q ? Math.round((c / q) * 100) : 0, short: [...short].map(([unit, qty]) => ({ unit, qty })) };
  }).sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999') || a.name.localeCompare(b.name));

  const groups = groupFlags(flags ?? []);
  const noPdfPos = [...new Set(shipRows.filter((r) => r.fromSap).map((r) => r.poNo))].sort();
  return { pcs, styleCount: names.length, next, weeks: weeks.map((w) => ({ week: w.week, pcs: w.pcs })), cut, cutPct: pcs ? Math.round((cut / pcs) * 100) : 0,
    sewBalance, fabricShort, shortages, styles, openChecks: groups.filter((g) => !g.checked).length, flagCount: groups.length, noPdfPos };
}
