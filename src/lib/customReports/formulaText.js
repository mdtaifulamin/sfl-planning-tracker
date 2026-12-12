// customReports/formulaText.js — a calculated column's formula is saved with column keys ("DIVIDE([k:cut],[k:qty])") so renaming a label never
// breaks it, and shown with labels ("DIVIDE([Cut],[Order qty])"). This file turns one into the other, finds a column by key or label, and words
// the "Unknown column [X] – did you mean [Order qty]?" error. Text inside "quotes" is never touched.
// Depends on: nothing. Used by: customReports/engine, customReports/recipe, report builder.

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** the column a formula name points at: "k:qty" by key, otherwise by label (then key), ignoring case, spaces and signs; null when none */
export function resolveColumn(name, columns) {
  const n = String(name ?? '').trim();
  if (n.startsWith('k:')) return columns.find((c) => c.key === n.slice(2)) ?? null;
  const x = norm(n);
  if (!x) return null;
  return columns.find((c) => norm(c.label) === x) ?? columns.find((c) => norm(c.key) === x) ?? null;
}

// typing distance: letters added, dropped, changed or swapped ("qyt" → "qty" is 1)
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** the label of the column whose label (or key) is closest to `name`; null when there are no columns */
export function closestLabel(name, columns) {
  const x = norm(String(name ?? '').replace(/^k:/, ''));
  let best = null, bestScore = Infinity;
  for (const c of columns) {
    const score = Math.min(editDistance(x, norm(c.label)), editDistance(x, norm(c.key)) + 0.5) - (norm(c.label).includes(x) && x ? 0.75 : 0);
    if (score < bestScore) { bestScore = score; best = c.label; }
  }
  return best;
}

/** Error "Unknown column [X] – did you mean [Order qty]?" */
export function unknownColumnError(name, columns) {
  const shown = String(name ?? '').trim().replace(/^k:/, '');
  const best = closestLabel(shown, columns);
  return new Error(best ? `Unknown column [${shown}] – did you mean [${best}]?` : `Unknown column [${shown}].`);
}

// calls fn(inside) for every [bracketed] part outside quotes and puts back what it returns
function mapBrackets(text, fn) {
  const s = String(text ?? '');
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '"') { const j = s.indexOf('"', i + 1); const end = j < 0 ? s.length : j + 1; out += s.slice(i, end); i = end; continue; }
    if (c === '[') { const j = s.indexOf(']', i); if (j < 0) { out += s.slice(i); break; } out += `[${fn(s.slice(i + 1, j).trim())}]`; i = j + 1; continue; }
    out += c; i++;
  }
  return out;
}

/** labels → keys: "[Order qty]" → "[k:qty]"; throws "Unknown column [X] – did you mean [Y]?" */
export function toKeys(text, columns) {
  return mapBrackets(text, (name) => {
    const col = resolveColumn(name, columns);
    if (!col) throw unknownColumnError(name, columns);
    return `k:${col.key}`;
  });
}

/** keys → labels: "[k:qty]" → "[Order qty]"; a key that no longer exists stays "[k:key]" (the recipe check reports it) */
export function toLabels(text, columns) {
  return mapBrackets(text, (name) => {
    if (!name.startsWith('k:')) return name;
    return columns.find((c) => c.key === name.slice(2))?.label ?? name;
  });
}

/** the keys a saved formula uses, in order of first use */
export function formulaKeys(text) {
  const keys = [];
  mapBrackets(text, (name) => { if (name.startsWith('k:') && !keys.includes(name.slice(2))) keys.push(name.slice(2)); return name; });
  return keys;
}
