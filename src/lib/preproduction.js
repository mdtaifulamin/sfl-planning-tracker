// preproduction.js — the Pre-production tab: every style in the app (SO, buyer, style, style no, season, item, qty, ship date from the
// app) with the fields the planner fills after the PP meeting (brand, M&M, sample approval, PP date, operations, remarks, pilot,
// pilot line, pilot start/end, remarks 2), and what is still open before the style ships.
// Depends on: nothing. Used by: pages/preproduction.js, dbSupabase / dbDemo.

export const SAMPLE_STATUS = ['', 'Approved', 'Wait for App', 'Carry Over', 'Rejected', 'Resubmitted'];
export const PP_FIELDS = [
  { key: 'brand', label: 'Brand', kind: 'text', w: 90 }, { key: 'mm', label: 'M&M', kind: 'text', w: 80 },
  { key: 'sample_approval', label: 'Sample Approval', kind: 'sample', w: 120 }, { key: 'pp_date', label: 'PP Date', kind: 'date', w: 128 },
  { key: 'operations', label: 'Operations', kind: 'text', w: 150 }, { key: 'remarks', label: 'Remarks', kind: 'text', w: 150 },
  { key: 'pilot', label: 'Pilot', kind: 'text', w: 90 }, { key: 'pilot_line', label: 'Pilot Line', kind: 'text', w: 90 },
  { key: 'pilot_start', label: 'Pilot Start date', kind: 'date', w: 128 }, { key: 'pilot_end', label: 'Pilot End date', kind: 'date', w: 128 },
  { key: 'remarks2', label: 'Remarks2', kind: 'text', w: 150 },
];
const KEYS = new Set(PP_FIELDS.map((f) => f.key));
const DATES = new Set(PP_FIELDS.filter((f) => f.kind === 'date').map((f) => f.key));
const EMPTY = Object.fromEntries(PP_FIELDS.map((f) => [f.key, f.kind === 'date' ? null : '']));

/** values to save: only pre-production fields; text trimmed (max 500), dates YYYY-MM-DD or null */
export function cleanPp(values) {
  const out = {};
  for (const [k, v] of Object.entries(values ?? {})) {
    if (!KEYS.has(k)) continue;
    out[k] = DATES.has(k) ? (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : null) : String(v ?? '').trim().slice(0, 500);
  }
  return out;
}

/** @param {object[]} list pp_style_list rows @param {object[]} pp preproduction rows */
export function ppRows(list, pp) {
  const by = new Map(pp.map((p) => [p.style_id, p]));
  return list.map((s) => ({
    styleId: s.style_id, soNo: s.so_no, buyer: s.buyer ?? '', styleName: s.sap_name, styleNo: s.boss_style_no ?? '', season: s.season ?? '',
    item: s.item_type ?? '', qty: Number(s.order_qty) || 0, firstShip: s.first_ship ?? null, lastShip: s.last_ship ?? null,
    pp: { ...EMPTY, ...Object.fromEntries(Object.entries(by.get(s.style_id) ?? {}).filter(([k]) => KEYS.has(k))) },
  })).sort((a, b) => a.soNo.localeCompare(b.soNo) || (a.firstShip ?? '9999').localeCompare(b.firstShip ?? '9999') || a.styleName.localeCompare(b.styleName));
}

/** what is still open for a style that has not shipped yet: 'pp' no PP date, 'sample' not approved, 'pilot' pilot not started */
export function ppFlags(row, today) {
  if (row.firstShip && row.firstShip < today) return [];
  const f = [];
  if (!row.pp.pp_date) f.push('pp');
  if (row.pp.sample_approval !== 'Approved') f.push('sample');
  if (!row.pp.pilot_start) f.push('pilot');
  return f;
}
