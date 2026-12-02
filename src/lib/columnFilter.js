// columnFilter.js — the rules behind the Excel-style column filters (pure; the pop-up itself is browser/columnFilter.js).
// A filter is { values: Set<string>|null, min: number|null, max: number|null }. An empty filter lets everything through.
// Used by: browser/columnFilter.js (week sheet, risk window).

export const BLANK = '(Blanks)';
export const keyOf = (text) => { const t = String(text ?? '').trim(); return t === '' ? BLANK : t; };
export const toNumber = (text) => {
  const t = String(text ?? '').replace(/,/g, '').trim();
  return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null;
};

// isNumeric(texts): at least 80% of the non-blank values are numbers (so a Qty column gets from/to boxes, a PO column does not).
export function isNumeric(texts) {
  const filled = texts.map((t) => String(t ?? '').trim()).filter((t) => t !== '');
  return filled.length > 0 && filled.filter((t) => toNumber(t) !== null).length / filled.length >= 0.8;
}

// distinctValues(texts) → [{ key, count }] — numbers in numeric order, text A→Z, (Blanks) last.
export function distinctValues(texts) {
  const counts = new Map();
  for (const t of texts) { const k = keyOf(t); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const numeric = isNumeric(texts);
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => {
    if (a.key === BLANK) return 1;
    if (b.key === BLANK) return -1;
    if (numeric) return (toNumber(a.key) ?? Infinity) - (toNumber(b.key) ?? Infinity);
    return a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export const isEmptyFilter = (f) => !f || (!f.values && f.min == null && f.max == null);

// passes(text, filter) → whether a cell with this text stays visible.
export function passes(text, f) {
  if (isEmptyFilter(f)) return true;
  if (f.values && !f.values.has(keyOf(text))) return false;
  if (f.min != null || f.max != null) {
    const n = toNumber(text);
    if (n === null) return false;
    if (f.min != null && n < f.min) return false;
    if (f.max != null && n > f.max) return false;
  }
  return true;
}

// rowVisible(texts, filters) → texts is the row's cell texts by column index, filters a Map column index → filter.
export function rowVisible(texts, filters) {
  for (const [col, f] of filters) if (!passes(texts[col], f)) return false;
  return true;
}
