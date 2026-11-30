// progress.js — turns matched report rows into daily_progress rows: one per style + color + day holding the
// running totals of that day. Print/emb = the LOWEST part (garment not ready until every part is done);
// each part's figures are kept in parts.print / parts.emb. Only figures that changed vs the latest stored
// value are written, so uploading the same report twice stores nothing. Depends on: nothing. Used by: daily uploads.

const FIELDS = ['cut_total', 'sew_input_report', 'print_in', 'print_out', 'emb_in', 'emb_out', 'sew_input', 'sew_source'];
const key = (styleId, code) => `${styleId}|${code}`;

/** Latest value of each figure per style + color (each from its own most recent day). */
export function latestByColor(rows) {
  const out = new Map();
  for (const r of [...rows].sort((a, b) => String(a.day).localeCompare(String(b.day)))) {
    const k = key(r.style_id, r.color_code);
    const cur = out.get(k) ?? { style_id: r.style_id, color_code: r.color_code, parts: {} };
    for (const f of FIELDS) if (r[f] !== null && r[f] !== undefined) cur[f] = r[f];
    for (const [t, v] of Object.entries(r.parts ?? {})) cur.parts[t] = v;
    cur.day = r.day;
    out.set(k, cur);
  }
  return out;
}

/** @param {object[]} matched report rows with styleId @param {object[]} existing stored daily_progress rows */
export function buildProgressRows(matched, existing) {
  const latest = latestByColor(existing);
  const sameDay = new Map(existing.map((r) => [`${key(r.style_id, r.color_code)}|${r.day}`, r]));
  const rows = new Map();
  for (const m of matched) {
    const k = `${key(m.styleId, m.colorCode)}|${m.day}`;
    const row = rows.get(k) ?? { style_id: m.styleId, color_code: m.colorCode, day: m.day, _parts: {} };
    if (m.source === 'cutting') Object.assign(row, m.values);
    else {
      const t = m.source === 'printing' ? 'print' : 'emb';
      const [inK, outK] = t === 'print' ? ['print_in', 'print_out'] : ['emb_in', 'emb_out'];
      row._parts[t] ??= {};
      row._parts[t][m.part ?? '-'] = { in: m.values[inK], out: m.values[outK], name: m.partName ?? null };
      const parts = Object.values(row._parts[t]);
      row[inK] = Math.min(...parts.map((p) => p.in));
      row[outK] = Math.min(...parts.map((p) => p.out));
    }
    rows.set(k, row);
  }
  const out = [];
  for (const [k, row] of rows) {
    const prev = latest.get(key(row.style_id, row.color_code)) ?? {};
    const res = { style_id: row.style_id, color_code: row.color_code, day: row.day };
    let changed = false;
    for (const f of FIELDS) if (row[f] !== undefined && row[f] !== prev[f]) { res[f] = row[f]; changed = true; }
    if (!changed) continue;
    res.parts = { ...(sameDay.get(k)?.parts ?? {}), ...row._parts };
    out.push(res);
  }
  return out;
}
