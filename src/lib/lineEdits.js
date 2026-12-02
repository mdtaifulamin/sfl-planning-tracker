// lineEdits.js — the planner's own corrections to SAP lines: colour code, ship date, price.
// An edit covers every size of one PO + colour of a style, carries a reason, and is applied when an
// order is read, so a re-import of the SAP files never overwrites it (the raw value is kept in `_raw`).
// Depends on: colorCode.js. Used by: both db stores (getOrder), pages/editData.js, importWizard.

export const EDIT_FIELDS = ['color_code', 'delivery_date', 'net_price'];
export const FIELD_LABEL = { color_code: 'Colour code', delivery_date: 'Ship date', net_price: 'Price' };

/** @returns {string|null} error text, or null when the value is acceptable */
export function validateEdit(field, value) {
  const v = String(value ?? '').trim();
  if (!EDIT_FIELDS.includes(field)) return `${field} cannot be edited`;
  if (field === 'color_code') return /^\d{1,3}$/.test(v) ? null : 'Colour code is 1 to 3 digits';
  if (field === 'delivery_date') return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'Ship date must be a date';
  return v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? null : 'Price must be a number, 0 or more';
}

function coerce(field, value) {
  const v = String(value).trim();
  if (field === 'color_code') return v.padStart(3, '0');
  if (field === 'net_price') return Number(v);
  return v;
}

const hits = (e, l) => e.po_no === (l.po_no ?? '') && e.color_label === (l.color_label ?? '');

/** Rows with the edits applied (copies). Changed rows get `_raw` = the file's values of the edited fields. */
export function applyLineEdits(lines, edits) {
  const good = (edits ?? []).filter((e) => validateEdit(e.field, e.value) === null);
  return lines.map((l) => {
    const mine = good.filter((e) => hits(e, l));
    if (!mine.length) return l;
    const out = { ...l, _raw: {} };
    for (const e of mine) { out._raw[e.field] = l[e.field] ?? null; out[e.field] = coerce(e.field, e.value); }
    return out;
  });
}

/** One row per PO + colour for the edit screen. `date`/`price` are null when the sizes differ (mixed flags). */
export function groupLines(lines, edits) {
  const map = new Map();
  for (const l of lines) {
    const k = `${l.po_no ?? ''}|${l.color_label ?? ''}`;
    if (!map.has(k)) map.set(k, { poNo: l.po_no ?? '', colorLabel: l.color_label ?? '', qty: 0, codes: new Set(), dates: new Set(), prices: new Set(), raw: { color_code: new Set(), delivery_date: new Set(), net_price: new Set() }, edits: [] });
    const g = map.get(k);
    g.qty += Number(l.qty);
    g.codes.add(l.color_code ?? ''); g.dates.add(l.delivery_date ?? ''); g.prices.add(l.net_price ?? '');
    for (const f of EDIT_FIELDS) g.raw[f].add((l._raw && f in l._raw ? l._raw[f] : l[f]) ?? '');
  }
  return [...map.values()].map((g) => {
    const one = (s) => (s.size === 1 ? [...s][0] : null);
    return {
      poNo: g.poNo, colorLabel: g.colorLabel, qty: g.qty,
      code: one(g.codes) || null, date: one(g.dates) || null, price: one(g.prices) === '' ? null : one(g.prices),
      mixedDate: g.dates.size > 1, mixedPrice: g.prices.size > 1,
      original: { color_code: one(g.raw.color_code) || null, delivery_date: one(g.raw.delivery_date) || null, net_price: one(g.raw.net_price) === '' ? null : one(g.raw.net_price) },
      edits: (edits ?? []).filter((e) => (e.po_no ?? '') === g.poNo && (e.color_label ?? '') === g.colorLabel),
    };
  });
}
