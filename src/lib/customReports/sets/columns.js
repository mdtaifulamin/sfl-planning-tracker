// columns.js — small helpers that write the column meta of the report data sets ({key, label, type, unit, aggs, onceKey, onceLabel, allocated}).
// onceLabel names what a count-once key counts once per ("style/colour"), for the "groups overlap" note.
// Text columns can be counted, dates can be counted and min/max'd, numbers can do everything unless a set narrows it.
// A number's `unit` is a fixed unit ('pcs', '%') or null when the unit lives in the row's own `unit` column (fabric kg / m / pcs);
// the engine's mixed-unit guard reads the row's `unit` for those.
// Depends on: nothing. Used by: every file in customReports/sets.

export const TEXT_AGGS = ['count', 'countDistinct'];
export const DATE_AGGS = ['count', 'countDistinct', 'min', 'max'];
export const NUM_AGGS = ['sum', 'count', 'avg', 'min', 'max'];

/** @param {string} key @param {string} label @param {object} [more] */
export const text = (key, label, more = {}) => ({ key, label, type: 'T', unit: null, aggs: TEXT_AGGS, onceKey: null, allocated: false, ...more });
export const date = (key, label, more = {}) => ({ key, label, type: 'D', unit: null, aggs: DATE_AGGS, onceKey: null, allocated: false, ...more });
export const num = (key, label, more = {}) => ({ key, label, type: 'N', unit: null, aggs: NUM_AGGS, onceKey: null, allocated: false, ...more });
/** an allocated figure (split over lines by the app's own rule): the label says so, the screen adds an ⓘ */
export const allocatedNum = (key, label, more = {}) => num(key, `${label} (allocated)`, { allocated: true, ...more });

/** blank = null (also '' and undefined), as the engine expects */
export const blank = (v) => (v === undefined || v === '' ? null : v);

/** "001 BLACK" from a SAP colour label like "001-BLACK" (the label as the Fabric screen names a colour group) */
export function colourName(code, label) {
  if (!label) return code;
  return label.startsWith(code) ? label : `${code} ${label}`;
}

/** the style's SAP label for a colour code, or the code */
export const colourOf = (style, code) => colourName(code, (style?.sap_lines ?? []).find((l) => l.color_code === code)?.color_label);

/** the orders of `loads.orders` (a Map soNo → order, or an array) in SO order */
export function ordersOf(loads) {
  const o = loads.orders;
  const list = !o ? [] : o instanceof Map ? [...o.values()] : [...o];
  return list.filter(Boolean).sort((a, b) => String(a.so_no).localeCompare(String(b.so_no)));
}
