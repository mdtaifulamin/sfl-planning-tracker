// columns.js — shared helpers for reading Excel row objects by header name.
// requireColumns throws "Missing column: <name>" so a wrong file is reported clearly.
// Depends on: nothing. Used by: the Excel parsers.

/** @param {object[]} rows @param {string[]} names */
export function requireColumns(rows, names) {
  const present = new Set(rows.flatMap((r) => Object.keys(r)).map((k) => k.trim()));
  for (const n of names) if (!present.has(n)) throw new Error(`Missing column: ${n}`);
}

/** Read a cell by header name, tolerating stray spaces around the header. */
export function cell(row, name) {
  if (name in row) return row[name];
  const key = Object.keys(row).find((k) => k.trim() === name);
  return key === undefined ? null : row[key];
}

/** Text value, trimmed; numbers become their integer text ("1" not "1.0"). */
export function text(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim();
}
